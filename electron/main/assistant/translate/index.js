"use strict";



const { TranslationCache } = require("./cache.js");
const { GlossaryManager } = require("./glossary.js");
const { createProvider } = require("./providers.js");

const FREE_FALLBACK = { youdao: "mymemory", mymemory: "youdao" };

class TranslationService {
  constructor({ store, perf, logger, pretrans } = {}) {
    this.store = store;
    this.perf = perf;
    this.logger = logger || null;
    this.pretrans = pretrans || null;
    this.cache = new TranslationCache();
    this.glossary = new GlossaryManager(store);
  }

  config() {
    try {
      return this.store.get("default").translate || {};
    } catch {
      return {};
    }
  }


  async translate({ text, groupKey = "default", force = false, quality, useCache = true, cfgOverride = null } = {}) {
    const source = String(text || "").trim();
    if (!source) return { ok: false, reason: "empty-text" };

    if (!force && quality && quality.shouldTranslate === false) {
      return { ok: false, skipped: true, reason: "low-quality" };
    }

    const cfg = cfgOverride ? { ...this.config(), ...cfgOverride } : this.config();

    const askText =
      cfg.filterNewlines === false
        ? source
        : source.replace(/[\r\n]+/g, " ").replace(/[ \t\u3000]{2,}/g, " ").trim() || source;

    const langKey = String(cfg.targetLang || "zh").toLowerCase();
    if (!force && this.pretrans) {
      const opt = { threshold: cfg.pretrans?.threshold ?? 100, lang: langKey };
      const hit = this.pretrans.lookup(askText, opt) || (askText !== source ? this.pretrans.lookup(source, opt) : null);
      if (hit) {
        return {
          ok: true,
          translatedText: hit.text,
          cacheHit: false,
          provider: "pretrans",
          match: hit.match,
          score: hit.score,
        };
      }
    }

    const cacheKey = `${langKey}|${groupKey}|${askText}`;
    if (useCache && !force) {
      const cached = this.cache.get(cacheKey);
      if (cached && cached.text) {
        this.perf?.recordTranslate(0, true);
        return {
          ok: true,
          translatedText: cached.text,
          cacheHit: true,
          provider: cached.provider || cfg.provider || "youdao",
          fallbackFrom: cached.fallbackFrom || null,
        };
      }
    }

    const provider = createProvider(cfg);
    if (!provider.available) {
      return {
        ok: false,
        skipped: true,
        reason: "provider-unavailable",
        provider: provider.name,
        hint: provider.reason,
      };
    }

    const prepared = this.glossary.apply(askText, groupKey);
    const started = Date.now();
    let result = await provider.translate(prepared);
    let usedProvider = provider.name;
    let fallbackFrom = null;

    if (!result.ok) {
      const alt = FREE_FALLBACK[provider.name];
      if (alt) {
        const backup = createProvider({ ...cfg, provider: alt });
        this.logger?.warn?.(`[translate] ${provider.name} 失败（${result.error}），改试 ${alt}`);
        const second = await backup.translate(prepared);
        if (second.ok) {
          result = second;
          fallbackFrom = provider.name;
          usedProvider = alt;
        } else {
          result = {
            ...second,
            error: `${second.error || "unknown"} (fallback from ${provider.name})`,
            hint: second.hint || result.hint,
          };
          fallbackFrom = provider.name;
          usedProvider = alt;
        }
      }
    }

    if (result.ok && result.channel) usedProvider = `pool:${result.channel}`;

    this.perf?.recordTranslate(Date.now() - started, false);

    if (!result.ok) {
      this.logger?.warn?.(`[translate] ${usedProvider} 失败：${result.error}`);
      return {
        ok: false,
        reason: "provider-error",
        provider: usedProvider,
        error: result.error,
        hint: result.hint,
      };
    }

    if (useCache) this.cache.set(cacheKey, { text: result.text, provider: usedProvider, fallbackFrom });
    if (this.pretrans && cfg.pretrans?.autoRecord !== false) {
      this.pretrans.set(askText, result.text, langKey);
    }
    return {
      ok: true,
      translatedText: String(result.text).trim(),
      cacheHit: false,
      glossaryHit: prepared !== askText,
      provider: usedProvider,
      fallbackFrom,
    };
  }

  async translateFresh(payload = {}) {
    return this.translate({ ...payload, force: true, useCache: false });
  }
}

module.exports = { TranslationService };
