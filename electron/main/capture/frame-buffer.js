
// 降级：可选；默认关闭，仅回放/录制启用
class FrameBuffer {
  constructor(capacity = 120) {
    this.enabled = false;
    this.capacity = capacity;
    this.frames = [];
  }

  enable(on) { this.enabled = on; if (!on) this.frames = []; }

  push(frame) {
    if (!this.enabled) return;
    this.frames.push(frame);
    if (this.frames.length > this.capacity) this.frames.shift();
  }

  drain() { const f = this.frames; this.frames = []; return f; }
}

module.exports = { FrameBuffer };
