
// 稳定优先，不激进丢帧
const { SceneChangeDetector } = require("./scene-change-detector.js");
const { FrameBuffer } = require("./frame-buffer.js");

class CapturePipeline {
  constructor({ sourceType, region, onFrame, onSceneChange }) {
    this.detector = new SceneChangeDetector(sourceType, region);
    this.buffer = new FrameBuffer();
    this.onFrame = onFrame;
    this.onSceneChange = onSceneChange;
    this.queue = [];
    this.running = false;
  }

  start() { this.running = true; }
  stop() { this.running = false; this.queue = []; }

  ingest(frame) {
    if (!this.running) return;
    this.buffer.push(frame);
    this.onFrame?.(frame);
    const result = this.detector.push(frame);
    if (result.changed) this.onSceneChange?.(result, frame);
  }
}

module.exports = { CapturePipeline };
