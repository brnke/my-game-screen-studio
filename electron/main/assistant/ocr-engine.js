"use strict";



const { assessQuality } = require("./ocr-quality.js");
const { DedupFilter } = require("./ocr-dedup.js");
const { OcrLimits } = require("./ocr-limits.js");
const { WindowsOcr } = require("./windows-ocr.js");
const { SOURCE_TYPE } = require("../../../shared/constants.js");

class OcrEngine {
  constructor(options = {}) {
    this.sourceType = options.sourceType || SOURCE_TYPE.WINDOW;
    this.logger = options.logger || null;
    this.onResult = options.onResult || null;
    this.perf = options.perf || null;
    this.store = options.store || null;

    this.ocr = options.ocr || new WindowsOcr({ logger: this.logger });
    this.dedup = new DedupFilter(this.sourceType);
    this.limits = new OcrLimits();
    this.busy = false;
  }

  setSourceType(type) {
    if (!type || type === this.sourceType) return;
    this.sourceType = type;
    this.dedup = new DedupFilter(type);
  }

  language() {
    try {
      return (this.store && this.store.get("default").ocr && this.store.get("default").ocr.lang) || "ja";
    } catch {
      return "ja";
    }
  }


  async run(params = {}) {
    const { reason = "manual", png, lang, format = "", pixelCount = 0 } = params;

    if (this.busy) return { ok: false, reason: "busy" };
    if (!this.limits.canTrigger(pixelCount)) return { ok: false, reason: "rate-limited" };

    const started = Date.now();
    this.busy = true;
    this.limits.markTrigger();

    try {
      const recognized = await this.ocr.recognize(png, { lang: lang || this.language(), format });

      if (!recognized.ok) {
        this.perf?.recordOcr(reason, Date.now() - started);
        return {
          ok: false,
          reason: recognized.error || "ocr-failed",
          requested: recognized.requested || lang || this.language(),
        };
      }

      const quality = assessQuality({ text: recognized.text });
      const duplicated = this.dedup.isDuplicate(recognized.text);

      const result = {
        originalText: recognized.text,
        lines: recognized.lines,
        lang: recognized.lang,
        quality,
        duplicated,
        sourceType: this.sourceType,
        reason,
        timestamp: Date.now(),
        durationMs: Date.now() - started,
      };

      this.perf?.recordOcr(reason, result.durationMs);
      this.onResult?.(result);
      return { ok: true, result };
    } catch (err) {
      this.logger?.error?.(`[ocr] 识别失败：${err && err.stack ? err.stack : err}`);
      return { ok: false, reason: err.message || "ocr-error" };
    } finally {
      this.busy = false;
      this.limits.release();
    }
  }

  stop() {
    this.busy = false;
    try {
      this.limits.reset?.();
    } catch {
    }
    try {
      this.ocr.dispose?.();
    } catch {
    }
  }
}

module.exports = { OcrEngine };
