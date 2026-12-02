
// 采集卡流打开、协商、HDCP/带宽异常告警
class UvcSession {
  constructor(deviceId) {
    this.deviceId = deviceId;
    this.state = "idle";
    this.alerts = [];
  }

  async open() {
    this.state = "opening";
    // TODO: 打开设备、协商分辨率/格式；探测 HDCP 与带宽
    this.state = "ok";
  }

  close() { this.state = "closed"; }

  alert(code, message) {
    this.alerts.push({ code, message, at: Date.now() });
  }
}

module.exports = { UvcSession };
