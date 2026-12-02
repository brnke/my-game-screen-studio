
// 云 AI 辅助（可选，未启用不加载）
class AssistantBridge {
  constructor() { this.enabled = false; this.client = null; }

  enable(config) { this.enabled = true; /* TODO: 初始化云客户端 */ }
  disable() { this.enabled = false; this.client = null; }

  async ask(/* text */) {
    if (!this.enabled) return null;
    return null;
  }
}

module.exports = { AssistantBridge };
