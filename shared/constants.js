
const SOURCE_TYPE = {
  WINDOW: "window",
  UVC: "uvc",
};

const OCR_TRIGGER = {
  [SOURCE_TYPE.WINDOW]: {
    frameDiffThreshold: 0.01,
    noiseBand: 0.002,
    staticFrames: 3,
    fallbackPollMs: 320,
  },
  [SOURCE_TYPE.UVC]: {
    frameDiffThreshold: 0.025,
    noiseBand: 0.008,
    staticFrames: 4,
    fallbackPollMs: 500,
  },
};

const DEDUP = {
  [SOURCE_TYPE.WINDOW]: { similarity: 0.92 },
  [SOURCE_TYPE.UVC]: { similarity: 0.85 },
};

const OCR_QUALITY = {
  minScoreForHistory: 0.55,
  minScoreForTranslate: 0.45,
};

const OCR_LIMITS = {
  maxTriggersPerSecond: 9,
  maxFramePixels: 1920 * 1080,
  cpuProtection: { maxOcrConcurrent: 1, pauseOnCpuPercent: 80 },
};

const TRANSLATION_CACHE = {
  maxEntries: 5000,
  ttlMs: 30 * 24 * 60 * 60 * 1000,
};

const HOTKEY_DEFAULTS = {
  screenshotCg: "Ctrl+Alt+S",
  ocrSnapshot: "Ctrl+Alt+O",
  historyToggle: "Ctrl+Alt+H",
  overlayToggle: "Ctrl+Alt+T",
  openHistory: "Ctrl+Alt+L",
  forceTranslate: "Ctrl+Alt+F",
  overlayDict: "Ctrl+Alt+D",
  openGlossary: "Ctrl+Alt+G",
  translatorToggle: "Ctrl+Alt+R",
  translatorPassThrough: "Ctrl+Alt+U",
};

module.exports = {
  SOURCE_TYPE,
  OCR_TRIGGER,
  DEDUP,
  OCR_QUALITY,
  OCR_LIMITS,
  TRANSLATION_CACHE,
  HOTKEY_DEFAULTS,
};
