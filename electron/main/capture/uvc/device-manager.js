
// 采集卡枚举、热插拔、查询格式；优先协商适合文字识别的 YUV 格式
class UvcDeviceManager {
  async enumerate() {
    // TODO: 接入 navigator.mediaDevices / 原生枚举 UVC 设备
    return [];
  }

  async onHotplug(cb) { /* TODO: 监听设备热插拔 */ }

  preferredFormats() {
    // YUY2/NV12 未压缩优先；MJPEG 作为带宽受限时的兜底
    return ["YUY2", "NV12", "MJPEG"];
  }
}

module.exports = { UvcDeviceManager };
