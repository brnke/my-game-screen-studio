
// 状态机：ok / black / minimized / exclusive-fullscreen / sub-window-detected
const { WINDOW_STATUS } = require("../source-types.js");

class WindowSession {
  constructor(handle) {
    this.handle = handle;
    this.state = WINDOW_STATUS.OK;
  }

  async open() { this.state = WINDOW_STATUS.OK; }
  close() { this.state = "closed"; }

  inspect(frame) {
    // TODO: 根据像素与窗口属性判定各状态
    if (!frame) this.state = WINDOW_STATUS.BLACK;
    return this.state;
  }
}

module.exports = { WindowSession };
