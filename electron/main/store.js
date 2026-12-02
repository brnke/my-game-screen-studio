"use strict";



const fs = require("fs");
const path = require("path");
const { HOTKEY_DEFAULTS } = require("../../shared/constants.js");

const DEFAULTS = {
  ocrRegion: null,
  glossaryRef: null,
  glossary: [],
  glossaryCategories: [],
  avOffsetMs: 0,
  hotkeys: { ...HOTKEY_DEFAULTS },
  ocr: {
    lang: "ja",
    autoFullFrame: false,
    retryVariants: true,
    vertical: "auto",
    showRegion: true,
  },
  capture: { mode: "window", audio: true, volume: 1 },
  translate: {
    provider: "pool",
    // 默认轮换几个免费通道：单通道有限流，轮换后既快又不容易卡
    pool: ["youdao", "transmart", "caiyun", "mymemory", "bilibili"],
    targetLang: "zh",
    sourceLang: "ja",
    mymemoryEmail: "",
    baiduAppId: "",
    baiduKey: "",
    youdaoAppKey: "",
    youdaoAppSecret: "",
    deeplApiKey: "",
    googleApiKey: "",
    openaiApiKey: "",
    openaiModel: "gpt-4o-mini",
    openaiBaseUrl: "https://api.openai.com/v1",
    deepseekApiKey: "",
    deepseekModel: "deepseek-chat",
    deepseekBaseUrl: "",
    doubaoApiKey: "",
    doubaoModel: "doubao-seed-translation",
    doubaoBaseUrl: "",
    localBaseUrl: "http://127.0.0.1:11434/v1",
    localModel: "qwen2.5:7b",
    libreUrl: "https://libretranslate.com",
    libreApiKey: "",
    filterNewlines: true,
    auto: true,
    pretrans: { threshold: 100, autoRecord: true },
  },
  clipboard: { auto: true, autoTranslate: true },
  preprocess: { window: {}, uvc: {} },
  overlay: {
    passThrough: true,
    bounds: null,
    fontSize: 20,
    bgColor: "#000000",
    opacity: 0.6,
    showSource: true,
  },
  projector: { mode: "window" },
  translator: {
    alwaysOnTop: true,
    passThrough: false,
    bounds: null,
    fontSize: 20,
    opacity: 0.92,
    textColor: "#ffffff",
    layout: "bar",
  },
  glossaryWindow: { bounds: null },
  storage: { screenshotDir: "", recordDir: "", dataDir: "" },
  ui: { theme: "dark", customTheme: "" },
};

const DEEP_MERGE_KEYS = new Set([
  "hotkeys",
  "clipboard",
  "preprocess",
  "overlay",
  "ocr",
  "translate",
  "capture",
  "projector",
  "translator",
  "glossaryWindow",
  "storage",
  "ui",
  "pretrans",
]);

function isPlainObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function clone(v) {
  if (typeof structuredClone === "function") {
    try {
      return structuredClone(v);
    } catch {
    }
  }
  return JSON.parse(JSON.stringify(v));
}

function mergeDeep(base, patch) {
  const out = isPlainObject(base) ? { ...base } : {};
  for (const [key, value] of Object.entries(patch || {})) {
    if (isPlainObject(value) && isPlainObject(out[key]) && DEEP_MERGE_KEYS.has(key)) {
      out[key] = mergeDeep(out[key], value);
    } else {
      out[key] = clone(value);
    }
  }
  return out;
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => deepEqual(a[k], b[k]));
  }
  return false;
}


function pruneEqualToDefaults(stored, defaults) {
  if (!isPlainObject(stored) || !isPlainObject(defaults)) return stored;
  const out = {};
  for (const [key, value] of Object.entries(stored)) {
    if (!(key in defaults)) {
      out[key] = value;
      continue;
    }
    if (isPlainObject(value) && isPlainObject(defaults[key])) {
      const pruned = pruneEqualToDefaults(value, defaults[key]);
      if (Object.keys(pruned).length) out[key] = pruned;
      continue;
    }
    if (deepEqual(value, defaults[key])) continue;
    out[key] = value;
  }
  return out;
}

class Store {
  constructor(filePath, options = {}) {
    this.filePath = filePath;
    this.writeDelayMs = Number.isFinite(options.writeDelayMs) ? options.writeDelayMs : 300;
    this.logger = options.logger || null;
    this.data = {};
    this._timer = null;
    this._listeners = new Set();

    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    this._load();
  }

  _load() {
    if (!fs.existsSync(this.filePath)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      if (!isPlainObject(parsed)) throw new Error("配置根节点不是对象");
      const pruned = {};
      for (const [key, group] of Object.entries(parsed)) {
        pruned[key] = isPlainObject(group) && isPlainObject(DEFAULTS[key]) ? pruneEqualToDefaults(group, DEFAULTS[key]) : group;
      }
      this.data = pruned;
    } catch (err) {
      this.data = {};
      const backup = `${this.filePath}.corrupt-${Date.now()}`;
      try {
        fs.copyFileSync(this.filePath, backup);
      } catch {
      }
      this.logger?.warn?.(`[store] 配置解析失败，已备份到 ${backup}：${err.message}`);
    }
  }

  _group(groupKey) {
    const key = typeof groupKey === "string" && groupKey.trim() ? groupKey.trim() : "default";
    const stored = isPlainObject(this.data[key]) ? this.data[key] : {};
    return { key, value: mergeDeep(DEFAULTS, stored) };
  }

  get(groupKey) {
    return clone(this._group(groupKey).value);
  }

  set(groupKey, patch) {
    if (!isPlainObject(patch)) return this.get(groupKey);

    const key = typeof groupKey === "string" && groupKey.trim() ? groupKey.trim() : "default";
    const stored = isPlainObject(this.data[key]) ? this.data[key] : {};
    this.data[key] = mergeDeep(stored, patch);
    this._scheduleWrite();
    const next = mergeDeep(DEFAULTS, this.data[key]);
    this._emit({ groupKey: key, patch, next: clone(next) });
    return clone(next);
  }

  delete(groupKey) {
    const key = typeof groupKey === "string" && groupKey.trim() ? groupKey.trim() : "default";
    if (!(key in this.data)) return false;
    delete this.data[key];
    this._scheduleWrite();
    this._emit({ groupKey: key, deleted: true });
    return true;
  }

  listGroups() {
    return Object.keys(this.data);
  }

  subscribe(fn) {
    if (typeof fn !== "function") return () => {};
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  flush() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    const tmp = `${this.filePath}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), "utf8");
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      this.logger?.error?.(`[store] 写入失败：${err.message}`);
    }
  }

  _scheduleWrite() {
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, this.writeDelayMs);
    if (typeof this._timer.unref === "function") this._timer.unref();
  }

  _emit(event) {
    for (const fn of this._listeners) {
      try {
        fn(event);
      } catch (err) {
        this.logger?.error?.(`[store] 订阅回调抛出：${err.message}`);
      }
    }
  }
}

module.exports = { Store, DEFAULTS };