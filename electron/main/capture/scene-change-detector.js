
// 帧差检测：支持选区内部计算，区分 uvc/window 噪声阈值，过滤主机画面噪点误触发
const { OCR_TRIGGER, SOURCE_TYPE } = require("../../../shared/constants.js");

class SceneChangeDetector {
  constructor(sourceType, region) {
    this.cfg = OCR_TRIGGER[sourceType] || OCR_TRIGGER[SOURCE_TYPE.WINDOW];
    this.region = region;
    this.prev = null;
    this.stableCount = 0;
  }

  _diff(a, b) {
    // 占位：真实实现取选区内部灰度差分归一化占比
    if (!a || !b) return 1;
    return Math.abs(a.hash - b.hash) / 1000;
  }

  push(frame) {
    const d = this._diff(this.prev, frame);
    this.prev = frame;
    if (d < this.cfg.noiseBand) {
      this.stableCount += 1;
      return { changed: false, diff: d, stable: this.stableCount >= this.cfg.staticFrames };
    }
    this.stableCount = 0;
    return { changed: d >= this.cfg.frameDiffThreshold, diff: d, stable: false };
  }
}

module.exports = { SceneChangeDetector };
