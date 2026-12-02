"use strict";



const fs = require("fs");
const path = require("path");
const { normalize } = require("./translate/cache.js");

const MAX_RECORDS = 20_000;
const WRITE_DELAY_MS = 400;

class LineHistory {
  constructor(storageFile, options = {}) {
    this.file = storageFile;
    this.logger = options.logger || null;
    this.records = [];
    this._timer = null;
    this._seq = 0;

    try {
      fs.mkdirSync(path.dirname(storageFile), { recursive: true });
    } catch {
    }
    this._load();
  }

  _load() {
    if (!fs.existsSync(this.file)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, "utf8"));
      if (!Array.isArray(parsed)) throw new Error("台词历史根节点不是数组");
      this.records = parsed.filter((r) => r && typeof r === "object");
      if (this.records.length > MAX_RECORDS) this.records = this.records.slice(-MAX_RECORDS);
      this._seq = this.records.length;
    } catch (err) {
      this.records = [];
      const backup = `${this.file}.corrupt-${Date.now()}`;
      try {
        fs.copyFileSync(this.file, backup);
      } catch {
      }
      this.logger?.warn?.(`[history] 读取失败，已备份到 ${backup}：${err.message}`);
    }
  }

  add(record = {}) {
    const entry = {
      id: `ln-${Date.now().toString(36)}-${(this._seq++).toString(36)}`,
      groupKey: record.groupKey || "default",
      sourceType: record.sourceType || null,
      originalText: String(record.originalText || ""),
      translatedText: record.translatedText || null,
      qualityScore: Number.isFinite(record.qualityScore) ? record.qualityScore : null,
      reason: record.reason || null,
      timestamp: record.timestamp || Date.now(),
    };

    this.records.push(entry);
    if (this.records.length > MAX_RECORDS) this.records.splice(0, this.records.length - MAX_RECORDS);

    this._schedulePersist();
    return entry;
  }

  query({ groupKey, keyword = "", limit = 200 } = {}) {
    const max = Math.max(1, Math.min(Number(limit) || 200, 5000));
    let list = this.records;

    if (groupKey) list = list.filter((r) => r.groupKey === groupKey);

    const kw = normalize(keyword);
    if (kw) {
      list = list.filter(
        (r) => normalize(r.originalText).includes(kw) || normalize(r.translatedText || "").includes(kw)
      );
    }
    return list.slice(-max).reverse();
  }

  updateTranslation(id, translatedText) {
    const rec = this.records.find((r) => r.id === id);
    if (!rec) return false;
    rec.translatedText = translatedText;
    this._schedulePersist();
    return true;
  }

  remove(id) {
    const before = this.records.length;
    this.records = this.records.filter((r) => r.id !== id);
    const removed = before - this.records.length;
    if (removed) this.flush();
    return { ok: removed > 0, removed, total: this.records.length };
  }

  export(groupKey, format = "json") {
    const list = this.records.filter((r) => !groupKey || r.groupKey === groupKey).slice(-MAX_RECORDS);

    if (format === "txt") {
      return list.map((r) => `${r.originalText}\n${r.translatedText || ""}\n`).join("\n");
    }
    if (format === "csv") {
      const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const rows = list.map((r) => [r.timestamp, r.originalText, r.translatedText || ""].map(esc).join(","));
      return `"timestamp","originalText","translatedText"\n${rows.join("\n")}`;
    }
    return JSON.stringify(list, null, 2);
  }

  stats() {
    const groups = {};
    for (const r of this.records) groups[r.groupKey] = (groups[r.groupKey] || 0) + 1;
    return { total: this.records.length, groups };
  }

  clear(groupKey) {
    const before = this.records.length;
    this.records = groupKey ? this.records.filter((r) => r.groupKey !== groupKey) : [];
    this.flush();
    return { ok: true, removed: before - this.records.length, total: this.records.length };
  }


  relocate(newFile) {
    if (!newFile || newFile === this.file) return { ok: true, path: this.file };
    this.flush();
    try {
      fs.mkdirSync(path.dirname(newFile), { recursive: true });

      const current = this.records.slice();
      let merged = current;
      if (fs.existsSync(newFile)) {
        try {
          const raw = JSON.parse(fs.readFileSync(newFile, "utf8"));
          const existing = Array.isArray(raw) ? raw : [];
          const seen = new Set(existing.map((r) => r && r.id).filter(Boolean));
          merged = existing.concat(current.filter((r) => !r || !seen.has(r.id)));
        } catch (err) {
          try {
            fs.copyFileSync(newFile, `${newFile}.corrupt-${Date.now()}`);
          } catch {
          }
          this.logger?.warn?.(`[history] 目标文件无法解析，已备份后改用当前记录：${err.message}`);
        }
      }

      this.file = newFile;
      this.records = merged.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      if (this.records.length > MAX_RECORDS) this.records = this.records.slice(-MAX_RECORDS);
      this.flush();
      return { ok: true, path: newFile, records: this.records.length };
    } catch (err) {
      return { ok: false, reason: err.message };
    }
  }

  flush() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    try {
      const tmp = `${this.file}.tmp`;
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(this.records), "utf8");
      fs.renameSync(tmp, this.file);
      return { ok: true, total: this.records.length };
    } catch (err) {
      this.logger?.error?.(`[history] 写入失败：${err.message}`);
      try {
        fs.unlinkSync(`${this.file}.tmp`);
      } catch {
      }
      return { ok: false, reason: err.message };
    }
  }

  _schedulePersist() {
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, WRITE_DELAY_MS);
    if (typeof this._timer.unref === "function") this._timer.unref();
  }
}

module.exports = { LineHistory };
