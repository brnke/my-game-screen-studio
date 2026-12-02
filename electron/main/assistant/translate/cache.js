
const { TRANSLATION_CACHE } = require("../../../../shared/constants.js");

function normalize(text) {
  return (text || "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[！!？?。．.,、，:：；;「」『』【】“”]/g, "")
    .trim();
}

class TranslationCache {
  constructor() {
    this.map = new Map();
  }

  get(text) {
    const entry = this.map.get(normalize(text));
    if (!entry) return null;
    if (Date.now() - entry.at > TRANSLATION_CACHE.ttlMs) { this.map.delete(normalize(text)); return null; }
    return entry.translation;
  }


  clear() {
    this.map.clear();
  }

  set(text, translation) {
    const key = normalize(text);
    this.map.set(key, { translation, at: Date.now() });
    if (this.map.size > TRANSLATION_CACHE.maxEntries) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
  }
}

module.exports = { TranslationCache, normalize };
