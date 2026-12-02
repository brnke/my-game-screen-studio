
// 次要功能：小段 CG/台词片段录制
class Recorder {
  constructor() { this.recording = false; }

  start() { this.recording = true; }
  stop() { this.recording = false; return null; /* TODO: 返回片段文件路径 */ }
}

module.exports = { Recorder };
