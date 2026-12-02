"use strict";



const WINDOW_MS = 60_000;
const MAX_SAMPLES = 500;

function avgOf(list, key) {
  if (list.length === 0) return 0;
  let sum = 0;
  for (const item of list) sum += Number(item[key]) || 0;
  return sum / list.length;
}

class PerfRecorder {
  constructor(options = {}) {
    this.windowMs = Number.isFinite(options.windowMs) ? options.windowMs : WINDOW_MS;
    this.maxSamples = Number.isFinite(options.maxSamples) ? options.maxSamples : MAX_SAMPLES;
    this.sourceType = null;
    this.startedAt = Date.now();
    this.ocrTriggers = [];
    this.translateCalls = [];
  }

  markSourceType(type) {
    this.sourceType = type || null;
  }

  recordOcr(reason, durationMs) {
    this.ocrTriggers.push({
      reason: reason || "unknown",
      durationMs: Number.isFinite(durationMs) ? durationMs : 0,
      at: Date.now(),
    });
    this._trim(this.ocrTriggers);
  }

  recordTranslate(durationMs, cacheHit) {
    this.translateCalls.push({
      durationMs: Number.isFinite(durationMs) ? durationMs : 0,
      cacheHit: Boolean(cacheHit),
      at: Date.now(),
    });
    this._trim(this.translateCalls);
  }

  lastReason() {
    const last = this.ocrTriggers[this.ocrTriggers.length - 1];
    return last ? last.reason : null;
  }

  summary() {
    const since = Date.now() - this.windowMs;
    const recentOcr = this.ocrTriggers.filter((x) => x.at >= since);
    const recentTranslate = this.translateCalls.filter((x) => x.at >= since);

    const reasons = {};
    for (const item of recentOcr) reasons[item.reason] = (reasons[item.reason] || 0) + 1;

    return {
      sourceType: this.sourceType,
      uptimeSec: Math.round((Date.now() - this.startedAt) / 1000),
      windowMs: this.windowMs,
      ocrPerMinute: recentOcr.length,
      avgOcrMs: avgOf(recentOcr, "durationMs"),
      avgTranslateMs: avgOf(recentTranslate, "durationMs"),
      cacheHitRate: recentTranslate.length
        ? recentTranslate.filter((x) => x.cacheHit).length / recentTranslate.length
        : 0,
      ocrTotal: this.ocrTriggers.length,
      translateTotal: this.translateCalls.length,
      lastReason: this.lastReason(),
      reasons,
    };
  }

  snapshot() {
    return this.summary();
  }

  reset() {
    this.ocrTriggers.length = 0;
    this.translateCalls.length = 0;
    this.startedAt = Date.now();
  }

  _trim(arr) {
    if (arr.length > this.maxSamples) arr.splice(0, arr.length - this.maxSamples);
  }
}

module.exports = { PerfRecorder, WINDOW_MS, MAX_SAMPLES };
