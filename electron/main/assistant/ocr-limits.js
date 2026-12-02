"use strict";



const { OCR_LIMITS } = require("../../../shared/constants.js");

class OcrLimits {
  constructor(limits = OCR_LIMITS) {
    this.limits = limits;
    this.triggers = [];
    this.concurrent = 0;
  }

  canTrigger(pixels = 0, cpuPercent = 0) {
    const now = Date.now();
    this.triggers = this.triggers.filter((t) => now - t < 1000);

    if (this.triggers.length >= this.limits.maxTriggersPerSecond) return false;
    if (pixels > this.limits.maxFramePixels) return false;
    if (cpuPercent >= this.limits.cpuProtection.pauseOnCpuPercent) return false;
    if (this.concurrent >= this.limits.cpuProtection.maxOcrConcurrent) return false;
    return true;
  }

  markTrigger() {
    this.triggers.push(Date.now());
    this.concurrent += 1;
  }

  release() {
    this.concurrent = Math.max(0, this.concurrent - 1);
  }

  reset() {
    this.triggers = [];
    this.concurrent = 0;
  }

  snapshot() {
    return {
      perSecond: this.triggers.length,
      concurrent: this.concurrent,
      maxPerSecond: this.limits.maxTriggersPerSecond,
    };
  }
}

module.exports = { OcrLimits };
