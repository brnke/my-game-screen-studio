"use strict";



const MAX_CATEGORY_LEN = 24;

class GlossaryManager {
  constructor(store) {
    this.store = store;
  }

  _cfg(groupKey) {
    return this.store.get(groupKey || "default");
  }

  list(groupKey) {
    const cfg = this._cfg(groupKey);
    return Array.isArray(cfg.glossary) ? cfg.glossary : [];
  }

  categories(groupKey) {
    const cfg = this._cfg(groupKey);
    const list = Array.isArray(cfg.glossaryCategories) ? cfg.glossaryCategories : [];
    return list.filter((c) => typeof c === "string" && c.trim());
  }

  _save(groupKey, patch) {
    this.store.set(groupKey || "default", patch);
  }

  upsert(groupKey, entry) {
    if (!entry || !entry.source) return { ok: false, reason: "empty-source" };
    const clean = {
      source: String(entry.source).trim(),
      target: String(entry.target || "").trim(),
      note: String(entry.note || "").trim(),
      category: String(entry.category || "").trim(),
    };
    if (!clean.source) return { ok: false, reason: "empty-source" };

    const list = this.list(groupKey).slice();
    const idx = list.findIndex((e) => e && e.source === clean.source);
    if (idx >= 0) {
      const prev = list[idx];
      const merged = {
        ...prev,
        target: clean.target || prev.target || clean.source,
        note: clean.note || prev.note || "",
        category: clean.category || prev.category || "",
      };
      list[idx] = merged;
    } else {
      if (!clean.target) clean.target = clean.source;
      list.push(clean);
    }

    this._save(groupKey, { glossary: list });
    return { ok: true, entry: clean };
  }

  remove(groupKey, source) {
    const list = this.list(groupKey).filter((e) => e && e.source !== source);
    this._save(groupKey, { glossary: list });
    return { ok: true };
  }

  setCategory(groupKey, source, category) {
    const list = this.list(groupKey).map((e) =>
      e && e.source === source ? { ...e, category: String(category || "").trim() } : e
    );
    this._save(groupKey, { glossary: list });
    return { ok: true };
  }

  addCategory(groupKey, name) {
    const clean = String(name || "").trim().slice(0, MAX_CATEGORY_LEN);
    if (!clean) return { ok: false, reason: "empty-name" };
    const list = this.categories(groupKey);
    if (list.includes(clean)) return { ok: false, reason: "duplicate" };
    list.push(clean);
    this._save(groupKey, { glossaryCategories: list });
    return { ok: true, categories: list };
  }

  renameCategory(groupKey, from, to) {
    const next = String(to || "").trim().slice(0, MAX_CATEGORY_LEN);
    if (!next) return { ok: false, reason: "empty-name" };
    const list = this.categories(groupKey).map((c) => (c === from ? next : c));
    const entries = this.list(groupKey).map((e) =>
      e && e.category === from ? { ...e, category: next } : e
    );
    this._save(groupKey, { glossaryCategories: list, glossary: entries });
    return { ok: true, categories: list };
  }

  removeCategory(groupKey, name) {
    const list = this.categories(groupKey).filter((c) => c !== name);
    const entries = this.list(groupKey).map((e) =>
      e && e.category === name ? { ...e, category: "" } : e
    );
    this._save(groupKey, { glossaryCategories: list, glossary: entries });
    return { ok: true, categories: list };
  }


  apply(text, groupKey) {
    const out = String(text || "");
    const map = new Map();
    for (const e of this.list(groupKey)) {
      if (!e || !e.source) continue;
      const target = e.target == null ? "" : String(e.target);
      if (!target) continue;
      map.set(String(e.source), target);
    }
    if (!map.size) return out;
    const keys = [...map.keys()].sort((a, b) => b.length - a.length);
    const escaped = keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    try {
      return out.replace(new RegExp(escaped.join("|"), "g"), (m) => (map.has(m) ? map.get(m) : m));
    } catch {
      let fallback = out;
      for (const k of keys) fallback = fallback.split(k).join(map.get(k));
      return fallback;
    }
  }
}

module.exports = { GlossaryManager };
