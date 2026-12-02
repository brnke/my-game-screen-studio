"use strict";



const { DEDUP, SOURCE_TYPE } = require("../../../shared/constants.js");

function normalizeText(text) {
  return String(text || "")
    .replace(/[\uff01-\uff5e]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .toLowerCase()
    .replace(/[\s!-/:-@[-`{-~]/g, "");
}

function similarity(a, b) {
  const x = normalizeText(a);
  const y = normalizeText(b);
  if (!x || !y) return 0;
  if (x === y) return 1;

  const grams = (s) => {
    const set = new Set();
    if (s.length === 1) set.add(s);
    for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
    return set;
  };

  const ga = grams(x);
  const gb = grams(y);
  let hit = 0;
  for (const g of ga) if (gb.has(g)) hit += 1;
  return (2 * hit) / (ga.size + gb.size);
}

class DedupFilter {
  constructor(sourceType) {
    const cfg = DEDUP[sourceType] || DEDUP[SOURCE_TYPE.WINDOW];
    this.threshold = cfg.similarity;
    this.lastText = null;
  }

  isDuplicate(text) {
    const current = String(text || "").trim();
    if (!current) return false;

    const dup = this.lastText !== null && similarity(this.lastText, current) >= this.threshold;
    if (!dup) this.lastText = current;
    return dup;
  }

  reset() {
    this.lastText = null;
  }
}

module.exports = { DedupFilter, similarity, normalizeText };
