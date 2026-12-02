
// 默认 system-clock；UVC 源可选采集卡时钟；主机场景默认关闭漂移补偿
class ClockManager {
  constructor(sourceType) {
    this.sourceType = sourceType;
    this.mode = "system-clock";
    this.captureClockOffsetMs = 0;
  }

  useCaptureCardClock(enabled) {
    if (this.sourceType === "uvc" && enabled) this.mode = "capture-clock";
  }

  now() { return Date.now() + this.captureClockOffsetMs; }
}

module.exports = { ClockManager };
