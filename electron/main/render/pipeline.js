
// GPU 缩放、对比度锐化、OCR 字幕叠加层合成
class RenderPipeline {
  constructor() { this.overlaySettings = null; }

  setOverlay(settings) { this.overlaySettings = settings; }

  scale(frame, width, height) { /* TODO: GPU 缩放 */ return frame; }
  enhance(frame) { /* TODO: 对比度 / 锐化，服务于 OCR 与增强截图 */ return frame; }
  composite(baseFrame, translation) { /* TODO: 按 overlaySettings 合成字幕层 */ return baseFrame; }
}

module.exports = { RenderPipeline };
