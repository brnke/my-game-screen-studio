
// 动态 ppm 补偿，默认关闭，仅录制场景使用；主机投屏场景默认关闭
class DriftCompensator {
  constructor() {
    this.enabled = false;
    this.ppm = 0;
    this.baseline = null;
  }

  enable(on) { this.enabled = on; }

  update(pts) {
    if (!this.enabled) return 0;
    if (this.baseline === null) this.baseline = pts;
    // TODO: 基于两次采样估算 ppm 偏差
    return this.ppm;
  }

  offsetMs(pts) { return this.enabled ? (pts - this.baseline) * this.ppm / 1e6 : 0; }
}

module.exports = { DriftCompensator };
