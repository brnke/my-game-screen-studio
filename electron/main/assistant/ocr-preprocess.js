
// 二值化、锐化、放大、降噪、竖排检测旋转（主机采集字幕重点优化）
function preprocess(frame, sourceType) {
  // TODO: 真实图像处理
  // 1. 按源类型加载预处理参数（store.preprocess[sourceType]）
  // 2. 放大 → 降噪 → 对比度/锐化 → 二值化
  // 3. 竖排检测：旋转 / 切列，返回 orientation 标记
  return {
    image: frame,
    orientation: "horizontal", // horizontal | vertical
    sourceType,
  };
}

module.exports = { preprocess };
