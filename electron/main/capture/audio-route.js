
// VN 语音+BGM 内录；主机采集音频附加能力
class AudioRouter {
  async listDevices() { return []; }

  start({ inputId, mixLoopback }) { /* TODO: 打开音频通道 */ }
  stop() { /* TODO: 释放音频通道 */ }
}

module.exports = { AudioRouter };
