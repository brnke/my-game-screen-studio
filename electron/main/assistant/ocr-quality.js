
const { OCR_QUALITY } = require("../../../shared/constants.js");

function assessQuality({ text, flags = [] }) {
  let score = 1;
  if (!text || !text.trim()) score -= 0.8;
  if (flags.includes("low-contrast")) score -= 0.25;
  if (flags.includes("noisy")) score -= 0.2;
  if (flags.includes("vertical-text")) score -= 0.05;
  score = Math.max(0, Math.min(1, score));
  return {
    score,
    flags,
    shouldEnterHistory: score >= OCR_QUALITY.minScoreForHistory,
    shouldTranslate: score >= OCR_QUALITY.minScoreForTranslate,
  };
}

module.exports = { assessQuality };
