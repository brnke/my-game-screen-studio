"use strict";



const TIMEOUT_MS = 8000;
const ZH_TIMEOUT_MS = 6000;
const CACHE_TTL = 24 * 60 * 60 * 1000;
const CACHE_MAX = 500;
const MAX_MEANINGS = 6;
const MAX_MORE = 3;


const POS_RULES = [
  [/ichidan/i, "一段动词"],
  [/godan/i, "五段动词"],
  [/suru/i, "サ变动词"],
  [/kuru/i, "カ变动词"],
  [/transitive/i, "他动词"],
  [/intransitive/i, "自动词"],
  [/na-adjective|keiyodoushi/i, "な形容词"],
  [/i-adjective|keiyoushi/i, "い形容词"],
  [/adjective/i, "形容词"],
  [/adverb|fukushi/i, "副词"],
  [/adnominal|prenominal/i, "连体词"],
  [/particle/i, "助词"],
  [/auxiliary/i, "助动词"],
  [/conjunction/i, "接续词"],
  [/interjection/i, "感叹词"],
  [/pronoun/i, "代词"],
  [/counter/i, "量词"],
  [/prefix/i, "前缀"],
  [/suffix/i, "后缀"],
  [/expression|idiom/i, "惯用表达"],
  [/numeric|number/i, "数词"],
  [/noun/i, "名词"],
  [/verb/i, "动词"],
];

function posToZh(list) {
  const out = [];
  for (const raw of list || []) {
    const text = String(raw);
    const hit = POS_RULES.find(([re]) => re.test(text));
    const zh = hit ? hit[1] : text;
    if (!out.includes(zh)) out.push(zh);
  }
  return out;
}

function isCjk(text) {
  return /[\u3040-\u30ff\u3400-\u9fff]/.test(text);
}

function isKana(text) {
  return /^[\u3040-\u30ff\u30fc]+$/.test(String(text || ""));
}

function scoreEntry(entry, word) {
  const forms = (entry && entry.japanese) || [];
  let best = { score: 99, form: forms[0] || {} };

  for (const form of forms) {
    const w = String((form && form.word) || "");
    const r = String((form && form.reading) || "");
    let score = 99;

    if (w && w === word) score = 0;
    else if (r && r === word) score = 10;
    else if (w && r && w + r === word) score = 12;
    else if (w && w.startsWith(word)) score = 20 + Math.min(9, w.length - word.length);
    else if (w && word.startsWith(w) && w.length >= 2) score = 30 + Math.min(9, word.length - w.length);
    else if (r && word.startsWith(r) && r.length >= 2) score = 32;
    else if (w && w.includes(word)) score = 50 + Math.min(9, w.length - word.length);

    if (score < 99 && entry.is_common) score -= 12;
    if (score < 99 && isKana(word)) {
      if (w === word) score -= 4;
      else if (!w && r === word) score -= 8;
    }
    if (score < best.score) best = { score, form: form || {} };
  }

  return best;
}

function matchTypeOf(score) {
  if (score <= 4) return "word";
  if (score <= 14) return "reading";
  if (score <= 35) return "prefix";
  return "related";
}

function normalizeDef(text) {
  let out = String(text || "").trim();
  out = out.replace(/^to\s+/i, "");
  out = out.replace(/\s*\([^()]*\)\s*$/, "");
  return out.trim();
}

function sanitizeZh(text) {
  let out = String(text || "").trim();
  if (!out || !/\[[^\]]+\]/.test(out)) return out;
  out = out.replace(/\[[^\]]+\]/g, " ");
  const parts = out.split(/[\s;；,，/、]+/).filter(Boolean);
  const uniq = [];
  for (const p of parts) if (!uniq.includes(p)) uniq.push(p);
  return uniq.slice(0, 2).join("、");
}

function definitionsOf(entry) {
  const raw = [];
  for (const sense of (entry && entry.senses) || []) {
    const tags = (sense && sense.tags) || [];
    const pos = (sense && sense.parts_of_speech) || [];
    if (
      tags.includes("Wikipedia definition") ||
      tags.includes("Wikipedia") ||
      pos.includes("Wikipedia definition") ||
      pos.includes("Wikipedia") ||
      sense.source === "wikipedia"
    ) {
      continue;
    }
    for (const def of (sense.english_definitions || [])) {
      const text = normalizeDef(def);
      if (!text) continue;
      if (!raw.includes(text)) raw.push(text);
    }
    if (raw.length >= MAX_MEANINGS + 2) break;
  }

  const hasLower = raw.some((d) => /^[a-z]/.test(d));
  const out = raw.filter((d) => !(hasLower && /^[A-Z][a-z]+$/.test(d)));
  return out.slice(0, MAX_MEANINGS);
}

function partsOf(entry) {
  const out = [];
  for (const sense of (entry && entry.senses) || []) {
    const tags = (sense && sense.tags) || [];
    const pos = (sense && sense.parts_of_speech) || [];
    if (
      tags.includes("Wikipedia definition") ||
      tags.includes("Wikipedia") ||
      pos.includes("Wikipedia definition") ||
      sense.source === "wikipedia"
    ) {
      continue;
    }
    for (const item of pos) {
      if (!out.includes(item)) out.push(item);
    }
  }
  return out;
}

class DictionaryService {
  constructor({ store, translate, logger } = {}) {
    this.store = store;
    this.translate = translate;
    this.logger = logger || null;
    this.cache = new Map();
    this.zhCache = new Map();
  }

  _cached(key) {
    const hit = this.cache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > CACHE_TTL) {
      this.cache.delete(key);
      return null;
    }
    return hit.value;
  }

  _remember(key, value) {
    this.cache.set(key, { value, at: Date.now() });
    if (this.cache.size > CACHE_MAX) {
      const oldest = this.cache.keys().next().value;
      this.cache.delete(oldest);
    }
  }

  async _fetchJson(url, timeoutMs = TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { "user-agent": "Mozilla/5.0 MyGameScreenStudio" },
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      return { ok: true, data: await res.json() };
    } catch (err) {
      return { ok: false, error: err.name === "AbortError" ? "timeout" : err.message };
    } finally {
      clearTimeout(timer);
    }
  }

  async _toZh(text) {
    const clean = String(text || "").trim();
    if (!clean) return "";
    if (isCjk(clean)) return clean;

    const hit = this.zhCache.get(clean);
    if (hit && Date.now() - hit.at < CACHE_TTL) return hit.value;

    let out = "";
    try {
      out = await this._youdao(clean);
      if (!out) out = await this._mymemory(clean);
    } catch {
    }

    this.zhCache.set(clean, { value: out, at: Date.now() });
    if (this.zhCache.size > CACHE_MAX) this.zhCache.delete(this.zhCache.keys().next().value);
    return out;
  }

  async _youdao(en) {
    const url =
      "https://dict.youdao.com/suggest?num=3&ver=3.0&doctype=json&cache=false&le=en&q=" +
      encodeURIComponent(en);
    const res = await this._fetchJson(url, ZH_TIMEOUT_MS);
    if (!res.ok) return "";

    const entries = ((res.data && res.data.data && res.data.data.entries) || []).filter(
      (e) => e && typeof e.explain === "string" && e.explain.trim()
    );
    if (!entries.length) return "";

    const key = en.toLowerCase();
    const entry =
      entries.find((e) => String(e.entry || "").trim().toLowerCase() === key) ||
      (/^[a-z][a-z-]{1,20}$/i.test(en) ? entries.find((e) => !/\s/.test(String(e.entry || "").trim())) : null);
    if (!entry) return "";

    let zh = entry.explain.trim();
    zh = zh.replace(/^(?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|int|aux|abbr)\.\s*/i, "");
    zh = zh.split(/[；;]/)[0].split(/[，,]/)[0].trim();
    zh = zh.replace(/^[（(][^）)]*[）)]\s*/, "").replace(/[（(][^）)]*[）)]$/, "").trim();
    return zh;
  }

  async _mymemory(en) {
    try {
      const url =
        "https://api.mymemory.translated.net/get?langpair=en|zh-CN&q=" + encodeURIComponent(en);
      const res = await this._fetchJson(url, ZH_TIMEOUT_MS);
      if (!res.ok) return "";
      const text2 = String(
        (res.data && res.data.responseData && res.data.responseData.translatedText) || ""
      ).trim();
      if (!text2 || /MYMEMORY WARNING|NO QUERY SPECIFIED|QUERY LENGTH LIMIT/i.test(text2)) return "";
      return sanitizeZh(text2);
    } catch {
      return "";
    }
  }

  async _toZhList(list) {
    const texts = list || [];
    const zh = await Promise.all(texts.map((t) => this._toZh(t).catch(() => "")));
    return zh;
  }

  async _jisho(word) {
    const res = await this._fetchJson(`https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(word)}`);
    if (!res.ok) return res;

    const entries = (res.data && res.data.data) || [];
    if (!entries.length) return { ok: false, error: "not-found" };

    const ranked = entries
      .map((entry) => ({ entry, ...scoreEntry(entry, word) }))
      .sort((a, b) => a.score - b.score);

    const best = ranked[0];
    const jp = best.form || {};
    const defs = definitionsOf(best.entry);
    const en = defs.length ? defs : ["（这个词条没有给出英文释义）"];
    const zh = await this._toZhList(en);

    const more = ranked
      .slice(1)
      .filter((x) => {
        const w = (x.form && x.form.word) || "";
        return w && w !== (jp.word || "");
      })
      .slice(0, MAX_MORE)
      .map((x) => {
        const d = definitionsOf(x.entry)[0] || "";
        return { word: (x.form && x.form.word) || "", reading: (x.form && x.form.reading) || "", meaning: d };
      });
    const moreZh = await this._toZhList(more.map((m) => m.meaning));

    const pairs = en.map((e, i) => ({ en: e, zh: String(zh[i] || "").trim() }));
    const seen = new Set();
    const picked = [];
    for (const p of pairs) {
      const key = (p.zh || p.en).toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      picked.push(p);
      if (picked.length >= 4) break;
    }

    const matchType = matchTypeOf(best.score);

    return {
      ok: true,
      word: jp.word || jp.reading || word,
      reading: jp.reading && jp.reading !== jp.word ? jp.reading : "",
      pos: posToZh(partsOf(best.entry)),
      posEn: partsOf(best.entry),
      meanings: picked.map((p) => p.zh || p.en),
      meaningsEn: picked.map((p) => p.en),
      machine: picked.some((p) => p.zh),
      jlpt: (best.entry.jlpt && best.entry.jlpt[0]) || null,
      isCommon: Boolean(best.entry.is_common),
      exact: matchType === "word" || matchType === "reading",
      matchType,
      more: more.map((m, i) => ({ ...m, meaning: moreZh[i] || m.meaning })),
      source: "jisho",
    };
  }


  async lookup(raw, options = {}) {
    const word = String(raw || "")
      .replace(/^[\s「」『』（）()、。,.!?！？…・~〜\-—]+|[\s「」『』（）()、。,.!?！？…・~〜\-—]+$/g, "")
      .trim();

    if (!word) return { ok: false, reason: "empty-word" };
    if (word.length > 24) return { ok: false, reason: "too-long" };

    try {
      const glossary = (this.store && this.store.get(options.groupKey || "default").glossary) || [];
      let hit = glossary.find((e) => e && e.source === word);
      if (!hit) {
        // 原文包含匹配：优先命中「查询词包含术语表原文」（如「食べたい」命中「食べ」），
        // 其次命中「术语表原文包含查询词」，均取原文更长（更具体）的那条。
        let best = null;
        for (const e of glossary) {
          const src = e && String(e.source || "").trim();
          if (!src) continue;
          if (word.includes(src) || src.includes(word)) {
            if (!best || src.length > String(best.source || "").length) best = e;
          }
        }
        hit = best || null;
      }
      if (hit) {
        return {
          ok: true,
          word,
          reading: "",
          meanings: [hit.target],
          pos: ["术语表"],
          posEn: [],
          category: hit.category || "",
          note: hit.note || "",
          exact: true,
          matchType: "glossary",
          source: "glossary",
          query: word,
        };
      }
    } catch {
    }

    const key = `ja:${word}`;
    const cached = this._cached(key);
    if (cached) return cached;

    const jisho = await this._jisho(word);
    if (jisho.ok) {
      const value = { ...jisho, query: word };
      this._remember(key, value);
      return value;
    }

    if (this.translate) {
      try {
        const tr = await this.translate.translate({
          text: word,
          groupKey: options.groupKey || "default",
          force: true,
        });
        if (tr && tr.ok && tr.translatedText) {
          const value = {
            ok: true,
            word,
            reading: "",
            meanings: [tr.translatedText],
            pos: [],
            posEn: [],
            machine: false,
            exact: true,
            matchType: "translate",
            source: `translate:${tr.provider || "unknown"}`,
            query: word,
          };
          this._remember(key, value);
          return value;
        }
      } catch (err) {
        this.logger?.warn?.(`[dict] 兜底翻译失败：${err.message}`);
      }
    }

    return { ok: false, reason: jisho.error || "not-found", word, query: word };
  }
}

module.exports = { DictionaryService };
