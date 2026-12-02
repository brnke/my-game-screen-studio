"use strict";



const fs = require("fs");
const path = require("path");

const SAVE_DEBOUNCE_MS = 500;

const SAME_TEXT_RATIO = 0.85;
function looksUntranslated(source, target) {
  if (source.trim() === target.trim()) return true;
  return similarity(source, target) >= SAME_TEXT_RATIO;
}

function normalize(text) {
  return String(text || "")
    .replace(/[\s\u3000]+/g, "")
    .replace(/[「」『』（）()【】\[\]《》〈〉“”"'‘’、。，．,.!?！？…‥・~〜\-—－_:;；：]/g, "")
    .toLowerCase();
}

function similarity(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return x === y ? 1 : 0;

  const grams = (s) => {
    const out = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      out.set(g, (out.get(g) || 0) + 1);
    }
    return out;
  };
  const ga = grams(x);
  const gb = grams(y);
  let hit = 0;
  let total = 0;
  for (const [g, n] of ga) {
    total += n;
    const m = gb.get(g);
    if (m) hit += Math.min(n, m);
  }
  for (const [, n] of gb) total += n;
  return total ? (2 * hit) / total : 0;
}

function pickTarget(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) {
      if (typeof v === "string" && v.trim()) return v;
    }
  }
  return "";
}


function metaPathOf(file) {
  return String(file || "").replace(/\.json$/i, "") + ".meta.json";
}

class PreTranslationStore {
  constructor({ logger, file, threshold = 100 } = {}) {
    this.logger = logger || null;
    this.file = file || null;
    this.metaFile = file ? metaPathOf(file) : null;
    this.threshold = threshold;
    this.entries = new Map();
    this._meta = new Map();
    this._timer = null;
    this._dirty = false;
    this._metaDirty = false;
    this._normIndex = null;
  }

  setThreshold(value) {
    const n = Number(value);
    if (Number.isFinite(n)) this.threshold = Math.max(0, Math.min(100, Math.round(n)));
    return this.threshold;
  }


  load() {
    if (!this.file) return { ok: false, reason: "no-file" };
    this._meta = this._readMeta(this.metaFile);
    try {
      if (!fs.existsSync(this.file)) return { ok: true, total: 0 };
      const raw = fs.readFileSync(this.file, "utf8");
      const data = raw ? JSON.parse(raw) : {};
      this.entries.clear();
      for (const [source, value] of Object.entries(data || {})) {
        const key = String(source || "").trim();
        const target = pickTarget(value);
        if (!key || !target) continue;
        this.entries.set(key, { target, norm: normalize(key), lang: this._meta.get(key) || "" });
      }
      this._normIndex = null;
      return { ok: true, total: this.entries.size };
    } catch (err) {
      try {
        if (fs.existsSync(this.file)) fs.copyFileSync(this.file, `${this.file}.corrupt-${Date.now()}`);
      } catch {
      }
      this.logger?.warn?.(`[pretrans] 读取失败，已备份损坏文件：${err.message}`);
      this.entries.clear();
      this._normIndex = null;
      return { ok: false, reason: "read-failed", error: err.message };
    }
  }

  _readMeta(file) {
    const out = new Map();
    if (!file) return out;
    try {
      if (!fs.existsSync(file)) return out;
      const data = JSON.parse(fs.readFileSync(file, "utf8") || "{}");
      for (const [k, v] of Object.entries(data || {})) {
        if (k && typeof v === "string" && v) out.set(k, v);
      }
    } catch (err) {
      this.logger?.warn?.(`[pretrans] 语言标记读取失败：${err.message}`);
    }
    return out;
  }


  relocate(newFile) {
    const target = String(newFile || "");
    if (!target || target === this.file) return { ok: true, total: this.entries.size, file: this.file };

    const prevFile = this.file;
    this.file = target;
    this.metaFile = metaPathOf(target);

    try {
      if (fs.existsSync(target)) {
        const raw = fs.readFileSync(target, "utf8");
        const data = raw ? JSON.parse(raw) : {};
        let merged = 0;
        for (const [source, value] of Object.entries(data || {})) {
          const key = String(source || "").trim();
          const t = pickTarget(value);
          if (!key || !t || this.entries.has(key)) continue;
          this.entries.set(key, { target: t, norm: normalize(key) });
          merged += 1;
        }
        if (merged) this._normIndex = null;
      }
    } catch (err) {
      this.logger?.warn?.(`[pretrans] 合并目标文件失败：${err.message}`);
    }

    this._dirty = this.entries.size > 0;
    const res = this.flush();
    if (!res.ok && this.entries.size > 0) {
      this.file = prevFile;
      this._dirty = true;
      return { ok: false, reason: res.reason || "write-failed", total: this.entries.size, file: prevFile };
    }
    this.logger?.info?.(`[pretrans] 数据目录已切换：${target}（${this.entries.size} 条）`);
    return { ok: true, total: this.entries.size, file: target };
  }

  _scheduleSave() {    this._dirty = true;
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, SAVE_DEBOUNCE_MS);
    this._timer.unref?.();
  }

  flush() {
    const metaDirty = this._metaDirty;
    if ((!this._dirty && !metaDirty) || !this.file) return { ok: false, reason: "nothing-to-save" };
    const wasDirty = this._dirty;
    this._dirty = false;
    this._metaDirty = false;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      if (wasDirty) {
        const tmp = `${this.file}.tmp-${process.pid}`;
        fs.writeFileSync(tmp, JSON.stringify(this.toObject(), null, 4), "utf8");
        fs.renameSync(tmp, this.file);
      }
      if (metaDirty && this.metaFile) {
        const meta = {};
        for (const key of [...this._meta.keys()].sort()) meta[key] = this._meta.get(key);
        const tmpMeta = `${this.metaFile}.tmp-${process.pid}`;
        fs.writeFileSync(tmpMeta, JSON.stringify(meta, null, 2), "utf8");
        fs.renameSync(tmpMeta, this.metaFile);
      }
      return { ok: true, total: this.entries.size };
    } catch (err) {
      this._dirty = this._dirty || wasDirty;
      this._metaDirty = this._metaDirty || metaDirty;
      this.logger?.warn?.(`[pretrans] 写入失败：${err.message}`);
      return { ok: false, reason: "write-failed", error: err.message };
    }
  }

  toObject() {
    const out = {};
    for (const key of [...this.entries.keys()].sort()) {
      out[key] = this.entries.get(key).target;
    }
    return out;
  }


  size() {
    return this.entries.size;
  }

  exact(text) {
    const raw = String(text || "").trim();
    if (!raw) return null;

    const candidates = [
      raw,
      raw.replace(/[\r\n]+/g, " ").replace(/\s{2,}/g, " ").trim(),
      raw.replace(/[\s\u3000]+/g, ""),
    ];
    for (const key of candidates) {
      const hit = this.entries.get(key);
      if (hit) return { target: hit.target, source: key, match: "exact", score: 1 };
    }
    return null;
  }

  fuzzy(text, threshold) {
    const limit = Math.max(0, Math.min(100, threshold === undefined ? this.threshold : threshold)) / 100;
    if (limit >= 1) return null;
    if (!this.entries.size) return null;

    if (!this._normIndex) this._normIndex = [...this.entries.entries()];
    const target = normalize(text);
    if (!target) return null;

    let best = null;
    let bestScore = 0;
    for (const [source, item] of this._normIndex) {
      const ratio = item.norm.length / target.length;
      if (ratio < 0.4 || ratio > 2.5) continue;
      const score = similarity(target, item.norm);
      if (score > bestScore) {
        bestScore = score;
        best = { target: item.target, source, match: "fuzzy", score };
        if (bestScore === 1) break;
      }
    }
    return bestScore >= limit ? best : null;
  }

  lookup(text, { threshold, lang } = {}) {
    const wantLang = lang ? String(lang).toLowerCase() : "";
    const usable = (hit) => {
      if (!hit) return null;
      const entry = this.entries.get(hit.source);
      const entryLang = String((entry && entry.lang) || this._meta.get(hit.source) || "").toLowerCase();
      if (wantLang && entryLang && entryLang !== wantLang) return null;
      return hit;
    };
    const exact = usable(this.exact(text));
    if (exact) return { text: exact.target, source: exact.source, match: exact.match, score: exact.score };
    const fuzzy = usable(this.fuzzy(text, threshold));
    if (fuzzy) return { text: fuzzy.target, source: fuzzy.source, match: fuzzy.match, score: fuzzy.score };
    return null;
  }


  set(source, target, lang = "") {
    const key = String(source || "").trim();
    const value = String(target || "").trim();
    if (!key || !value) return false;
    if (looksUntranslated(key, value)) return false;

    const wantLang = String(lang || "").toLowerCase();
    const prev = this.entries.get(key);
    if (prev && prev.target === value && (!wantLang || prev.lang === wantLang)) return false;
    this.entries.set(key, { target: value, norm: normalize(key), lang: wantLang });
    if (wantLang) {
      if (this._meta.get(key) !== wantLang) {
        this._meta.set(key, wantLang);
        this._metaDirty = true;
      }
    }
    this._normIndex = null;
    this._scheduleSave();
    return true;
  }

  remove(source) {
    const key = String(source || "").trim();
    if (!this.entries.delete(key)) return false;
    this._normIndex = null;
    this._scheduleSave();
    return true;
  }

  clear() {
    const n = this.entries.size;
    this.entries.clear();
    this._normIndex = null;
    this._scheduleSave();
    return { ok: true, removed: n };
  }



  importFile(jsonPath) {
    let data;
    try {
      const raw = fs.readFileSync(jsonPath, "utf8").replace(/^\uFEFF/, "");
      data = JSON.parse(raw);
    } catch (err) {
      return { ok: false, reason: "parse-failed", error: err.message };
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { ok: false, reason: "not-a-dict", error: "预翻译文件应该是一个 { 原文: 译文 } 的字典" };
    }

    let added = 0;
    let updated = 0;
    let skipped = 0;
    for (const [source, value] of Object.entries(data)) {
      const key = String(source || "").trim();
      const target = pickTarget(value).trim();
      if (!key || !target) {
        skipped++;
        continue;
      }
      if (looksUntranslated(key, target)) {
        skipped++;
        continue;
      }
      const prev = this.entries.get(key);
      if (!prev) added++;
      else if (prev.target !== target) updated++;
      else {
        skipped++;
        continue;
      }
      this.entries.set(key, { target, norm: normalize(key) });
    }
    this._normIndex = null;
    this._scheduleSave();
    this.flush();
    return { ok: true, added, updated, skipped, total: this.entries.size };
  }

  exportFile(jsonPath) {
    const data = this.toObject();
    try {
      fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
      fs.writeFileSync(jsonPath, JSON.stringify(data, null, 4), "utf8");
      return { ok: true, total: Object.keys(data).length, file: jsonPath };
    } catch (err) {
      return { ok: false, reason: "write-failed", error: err.message };
    }
  }

  stats() {
    return {
      total: this.entries.size,
      file: this.file,
      threshold: this.threshold,
    };
  }
}

module.exports = { PreTranslationStore, similarity, normalize, pickTarget };
