
export const OCR_THRESHOLD = {
  window: { frameDiff: 0.01, noiseBand: 0.002, staticFrames: 3, fallbackPollMs: 320, minGapMs: 110 },
  uvc: { frameDiff: 0.022, noiseBand: 0.008, staticFrames: 4, fallbackPollMs: 420, minGapMs: 150 },
};

export function thresholdOf(sourceType) {
  return OCR_THRESHOLD[sourceType] || OCR_THRESHOLD.window;
}
