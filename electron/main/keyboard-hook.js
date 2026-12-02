"use strict";



const { EventEmitter } = require("node:events");

const NATIVE_MODULE = "uiohook-napi";
const DEFAULT_COOLDOWN_MS = 250;
const DEFAULT_BUSY_TIMEOUT_MS = 30 * 1000;
const MAX_PRESSED_KEYS = 32;
const PRESSED_STALE_MS = 2500;

const FailureCode = Object.freeze({
  MODULE_MISSING: "MODULE_MISSING",
  NATIVE_LOAD_FAILED: "NATIVE_LOAD_FAILED",
  MODULE_SHAPE_INVALID: "MODULE_SHAPE_INVALID",
  START_FAILED: "START_FAILED",
  NO_VALID_ACTION: "NO_VALID_ACTION",
  INSTANCE_CONFLICT: "INSTANCE_CONFLICT",
  DISPOSED: "DISPOSED",
});

class HotkeyError extends Error {
  constructor(code, message, hint) {
    super(message);
    this.name = "HotkeyError";
    this.code = code;
    this.hint = hint || null;
  }
}



let nativeCache;
let nativeFailure = null;
let modifierKeycodes = null;

function loadNative() {
  if (nativeCache !== undefined) return nativeCache;

  try {
    const mod = require(NATIVE_MODULE);
    const uIOhook = (mod && mod.uIOhook) || (mod.default && mod.default.uIOhook);
    const UiohookKey = (mod && mod.UiohookKey) || (mod.default && mod.default.UiohookKey);

    if (!uIOhook || typeof uIOhook.on !== "function" || typeof uIOhook.start !== "function" || typeof uIOhook.stop !== "function") {
      throw new HotkeyError(
        FailureCode.MODULE_SHAPE_INVALID,
        "uiohook-napi 导出结构异常（缺少 uIOhook.start/stop/on）",
        "依赖版本不兼容，锁定 uiohook-napi@1.5.x"
      );
    }
    if (!UiohookKey || typeof UiohookKey.A !== "number" || typeof UiohookKey.Space !== "number") {
      throw new HotkeyError(FailureCode.MODULE_SHAPE_INVALID, "uiohook-napi 缺少 UiohookKey 键码表");
    }

    nativeCache = { uIOhook, UiohookKey };
  } catch (err) {
    nativeCache = null;
    nativeFailure = classifyLoadError(err);
  }
  return nativeCache;
}

function classifyLoadError(err) {
  if (err instanceof HotkeyError) return err;

  const code = err && err.code;
  const message = String((err && err.message) || err || "unknown");

  if (code === "MODULE_NOT_FOUND" && message.includes(NATIVE_MODULE)) {
    return new HotkeyError(
      FailureCode.MODULE_MISSING,
      `未安装 ${NATIVE_MODULE}`,
      "在 electron/ 下安装依赖，并确认 electron-builder 未将其 prune"
    );
  }
  if (code === "ERR_DLOPEN_FAILED" || /NODE_MODULE_VERSION|compiled against a different Node\.js version|not a valid Win32 application/i.test(message)) {
    return new HotkeyError(
      FailureCode.NATIVE_LOAD_FAILED,
      `uiohook-napi 原生二进制与当前 Electron ABI 不匹配：${message}`,
      "执行 electron-rebuild；确认 electron-builder.yml 的 asarUnpack 覆盖 node_modules/uiohook-napi/**"
    );
  }
  if (/Cannot find module[\s\S]*\.node/i.test(message)) {
    return new HotkeyError(
      FailureCode.NATIVE_LOAD_FAILED,
      "uiohook-napi 的 .node 文件不可达",
      "打包后常见于 asar 未解包：检查 asarUnpack 与 node-gyp-build 的 prebuilds 路径"
    );
  }
  if (/The specified module could not be found/i.test(message)) {
    return new HotkeyError(
      FailureCode.NATIVE_LOAD_FAILED,
      "uiohook-napi 依赖的系统 DLL 缺失",
      "缺少 vcruntime140.dll 时会出现该错误，安装 MSVC 运行时即可"
    );
  }
  return new HotkeyError(FailureCode.NATIVE_LOAD_FAILED, `uiohook-napi 加载失败：${message}`);
}

function getModifierKeycodes(UiohookKey) {
  if (modifierKeycodes) return modifierKeycodes;
  const set = new Set();
  for (const name of ["Ctrl", "CtrlRight", "Alt", "AltRight", "Shift", "ShiftRight", "Meta", "MetaRight"]) {
    const code = UiohookKey[name];
    if (typeof code === "number") set.add(code);
  }
  modifierKeycodes = set;
  return set;
}



const PUNCTUATION_KEYS = {
  ";": "Semicolon", ",": "Comma", ".": "Period", "/": "Slash", "-": "Minus", "=": "Equal", "+": "Equal",
  "`": "Backquote", "[": "BracketLeft", "]": "BracketRight", "\\": "Backslash", "'": "Quote",
};

const KEY_ALIASES = {
  ESC: "Escape", ESCAPE: "Escape", RETURN: "Enter", ENTER: "Enter", SPACE: "Space", SPACEBAR: "Space",
  TAB: "Tab", BACKSPACE: "Backspace", BACK: "Backspace", DELETE: "Delete", DEL: "Delete",
  INSERT: "Insert", INS: "Insert", HOME: "Home", END: "End",
  PAGEUP: "PageUp", PGUP: "PageUp", PAGEDOWN: "PageDown", PGDN: "PageDown",
  UP: "ArrowUp", ARROWUP: "ArrowUp", DOWN: "ArrowDown", ARROWDOWN: "ArrowDown",
  LEFT: "ArrowLeft", ARROWLEFT: "ArrowLeft", RIGHT: "ArrowRight", ARROWRIGHT: "ArrowRight",
  PRINTSCREEN: "PrintScreen", PRTSC: "PrintScreen", PRTSCN: "PrintScreen",
  CAPSLOCK: "CapsLock", NUMLOCK: "NumLock", SCROLLLOCK: "ScrollLock",
  SEMICOLON: "Semicolon", COMMA: "Comma", PERIOD: "Period", SLASH: "Slash", MINUS: "Minus",
  EQUAL: "Equal", EQUALS: "Equal", PLUS: "Equal", BACKQUOTE: "Backquote", BRACKETLEFT: "BracketLeft",
  BACKSLASH: "Backslash", BRACKETRIGHT: "BracketRight", QUOTE: "Quote", APOSTROPHE: "Quote",
  NUMPADENTER: "NumpadEnter", NUMPADADD: "NumpadAdd", NUMPADSUBTRACT: "NumpadSubtract",
  NUMPADMULTIPLY: "NumpadMultiply", NUMPADDIVIDE: "NumpadDivide", NUMPADDECIMAL: "NumpadDecimal",
};

const MODIFIER_ALIASES = {
  CTRL: "ctrl", CONTROL: "ctrl", CMDORCTRL: "commandOrControl", COMMANDORCONTROL: "commandOrControl",
  CMD: "meta", COMMAND: "meta", SUPER: "meta", META: "meta", WIN: "meta", WINDOWS: "meta",
  ALT: "alt", OPTION: "alt", SHIFT: "shift",
};

function normalizeModifierToken(token) {
  return MODIFIER_ALIASES[token.replace(/[\s_-]+/g, "").toUpperCase()] || null;
}

function canonicalKeyName(token) {
  if (Object.prototype.hasOwnProperty.call(PUNCTUATION_KEYS, token)) return PUNCTUATION_KEYS[token];

  const compact = token.replace(/[\s_-]+/g, "").toUpperCase();
  if (!compact) return null;
  if (/^[A-Z]$/.test(compact) || /^[0-9]$/.test(compact)) return compact;
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(compact)) return compact;

  const numpad = /^(?:NUM|NUMPAD)([0-9])$/.exec(compact);
  if (numpad) return `Numpad${numpad[1]}`;

  return KEY_ALIASES[compact] || null;
}

function formatAccelerator(modifiers, key) {
  const parts = [];
  if (modifiers.ctrl) parts.push("Ctrl");
  if (modifiers.alt) parts.push("Alt");
  if (modifiers.shift) parts.push("Shift");
  if (modifiers.meta) parts.push("Meta");
  parts.push(key);
  return parts.join("+");
}


function parseAccelerator(accelerator, options = {}) {
  const platform = options.platform || process.platform;

  if (typeof accelerator !== "string" || accelerator.trim() === "") {
    return { ok: false, code: "EMPTY", message: "快捷键为空" };
  }

  const raw = accelerator.trim();
  const tokens = raw.endsWith("++")
    ? [...raw.slice(0, -2).split("+").map((t) => t.trim()), "+"]
    : raw.split("+").map((t) => t.trim());
  if (tokens.some((t) => t === "")) {
    return { ok: false, code: "MALFORMED", message: `快捷键格式错误：${accelerator}` };
  }

  const modifiers = { ctrl: false, alt: false, shift: false, meta: false };
  let keyToken = null;

  for (const token of tokens) {
    const mod = normalizeModifierToken(token);
    if (mod) {
      const resolved = mod === "commandOrControl" ? (platform === "darwin" ? "meta" : "ctrl") : mod;
      if (modifiers[resolved]) return { ok: false, code: "DUPLICATE_MODIFIER", message: `修饰键重复：${token}` };
      modifiers[resolved] = true;
      continue;
    }
    if (keyToken !== null) return { ok: false, code: "MULTIPLE_KEYS", message: "一个快捷键只能包含一个主键" };
    keyToken = token;
  }

  if (keyToken === null) return { ok: false, code: "MISSING_KEY", message: "快捷键缺少主键（不能只有修饰键）" };

  const key = canonicalKeyName(keyToken);
  if (!key) return { ok: false, code: "UNKNOWN_KEY", message: `无法识别的按键：${keyToken}` };

  return { ok: true, accelerator: formatAccelerator(modifiers, key), key, modifiers };
}

const ELECTRON_KEY_NAMES = {
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
  Semicolon: ";", Equal: "=", Comma: ",", Minus: "-", Period: ".", Slash: "/",
  Backquote: "`", BracketLeft: "[", Backslash: "\\", BracketRight: "]", Quote: "'",
};

function toElectronAccelerator(accelerator) {
  const parsed = typeof accelerator === "string" ? parseAccelerator(accelerator) : accelerator;
  if (!parsed || parsed.ok !== true) return null;

  const parts = [];
  if (parsed.modifiers.ctrl) parts.push("Control");
  if (parsed.modifiers.alt) parts.push("Alt");
  if (parsed.modifiers.shift) parts.push("Shift");
  if (parsed.modifiers.meta) parts.push("Super");
  parts.push(ELECTRON_KEY_NAMES[parsed.key] || parsed.key);
  return parts.join("+");
}



function defaultAppFocused() {
  try {
    const electron = require("electron");
    const BrowserWindow = electron && electron.BrowserWindow;
    if (!BrowserWindow || typeof BrowserWindow.getFocusedWindow !== "function") return false;
    return Boolean(BrowserWindow.getFocusedWindow());
  } catch {
    return false;
  }
}

function modifiersMatch(expected, event) {
  return (
    Boolean(event.ctrlKey) === expected.ctrl &&
    Boolean(event.altKey) === expected.alt &&
    Boolean(event.shiftKey) === expected.shift &&
    Boolean(event.metaKey) === expected.meta
  );
}

const noop = () => {};

function createLogger(logger) {
  if (logger && typeof logger.info === "function") {
    return (level, msg) => {
      try {
        (typeof logger[level] === "function" ? logger[level] : logger.info).call(logger, msg);
      } catch {
        noop();
      }
    };
  }
  return (level, msg) => {
    (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(msg);
  };
}



let activeInstance = null;

class KeyboardHook extends EventEmitter {
  constructor(options = {}) {
    super();

    this._options = {
      cooldownMs: Number.isFinite(options.cooldownMs) ? Math.max(0, options.cooldownMs) : DEFAULT_COOLDOWN_MS,
      busyTimeoutMs: Number.isFinite(options.busyTimeoutMs) ? Math.max(1000, options.busyTimeoutMs) : DEFAULT_BUSY_TIMEOUT_MS,
      suppressWhenAppFocused: options.suppressWhenAppFocused !== false,
      isAppFocused: typeof options.isAppFocused === "function" ? options.isAppFocused : defaultAppFocused,
      autoDisposeOnQuit: options.autoDisposeOnQuit !== false,
      logger: createLogger(options.logger),
    };

    this._handlers = Object.create(null);
    this._config = new Map();
    this._byKeycode = new Map();
    this._pressed = new Map();
    this._busy = new Map();
    this._lastFiredAt = new Map();

    this._enabled = true;
    this._running = false;
    this._disposed = false;
    this._quitHookBound = false;

    this._native = null;
    this._failure = null;
    this._actionErrors = [];
    this._stats = { triggers: 0, skipped: 0, errors: 0, dispatchFailures: 0 };

    this._onKeyDown = (e) => this._handleKeyDown(e);
    this._onKeyUp = (e) => this._handleKeyUp(e);
  }

  get available() {
    return Boolean(loadNative());
  }

  get running() {
    return this._running;
  }

  get mode() {
    return this._running ? "uiohook" : "unavailable";
  }

  getStatus() {
    const actions = [];
    for (const b of this._config.values()) {
      actions.push({
        action: b.action,
        accelerator: b.accelerator,
        keycode: b.keycode,
        cooldownMs: b.cooldownMs,
        allowWhenAppFocused: b.allowWhenAppFocused,
      });
    }
    return {
      mode: this.mode,
      available: Boolean(this._native),
      running: this._running,
      paused: !this._enabled,
      disposed: this._disposed,
      fallbackSuggested: !this._running,
      actions,
      errors: this._actionErrors.slice(),
      failure: this._failure ? { code: this._failure.code, message: this._failure.message, hint: this._failure.hint } : null,
      stats: { ...this._stats },
    };
  }

  describe() {
    if (this._running) return `uiohook · ${this._config.size} 个热键 · 已触发 ${this._stats.triggers} 次`;
    return `热键未启用（${this._failure ? this._failure.code : "NOT_STARTED"}），已回退 globalShortcut`;
  }


  register(accelerators, handlers) {
    if (this._disposed) {
      this._failure = new HotkeyError(FailureCode.DISPOSED, "KeyboardHook 已销毁");
      this._log("error", "[keyboard-hook] 已销毁的实例不能再次注册");
      return false;
    }

    if (activeInstance && activeInstance !== this && activeInstance.running) {
      this._failure = new HotkeyError(
        FailureCode.INSTANCE_CONFLICT,
        "已有另一个 KeyboardHook 实例在运行",
        "uiohook 是全局单例，重复实例会导致一次按键触发多次"
      );
      this._log("error", "[keyboard-hook] 实例冲突，拒绝注册");
      this.emit("unavailable", { failure: this._failure, fallback: "globalShortcut" });
      return false;
    }

    if (handlers) this.setHandlers(handlers);

    const native = loadNative();
    this._native = native;

    const built = this._build(accelerators);
    this._actionErrors = built.errors;
    for (const err of built.errors) this._log("warn", `[keyboard-hook] 忽略快捷键 ${err.action}：${err.message}`);

    if (!native) {
      this._config = built.config;
      this._byKeycode = built.byKeycode;
      this._failure = nativeFailure || new HotkeyError(FailureCode.NATIVE_LOAD_FAILED, "uiohook-napi 不可用");
      const hint = this._failure.hint ? `（${this._failure.hint}）` : "";
      this._log("warn", `[keyboard-hook] 低级钩子不可用：${this._failure.message}${hint}`);
      this.emit("unavailable", { failure: this._failure, fallback: "globalShortcut", errors: built.errors.slice() });
      return false;
    }

    this._config = built.config;
    this._byKeycode = built.byKeycode;

    if (built.config.size === 0) {
      if (this._running) this.unregister();
      this._config = new Map();
      this._byKeycode = new Map();
      this._failure = new HotkeyError(
        FailureCode.NO_VALID_ACTION,
        built.errors.length > 0 ? "所有快捷键配置均无效" : "没有配置任何快捷键"
      );
      this.emit("unavailable", { failure: this._failure, fallback: "globalShortcut", errors: built.errors.slice() });
      return false;
    }

    if (!this._running && !this._start()) return false;

    this._failure = null;
    activeInstance = this;
    this._bindQuitHook();
    this._log("info", `[keyboard-hook] 已就绪：${this._config.size} 个热键`);
    this.emit("ready", this.getStatus());
    return true;
  }

  reload(accelerators, handlers) {
    return this.register(accelerators, handlers);
  }

  setHandlers(map) {
    if (!map || typeof map !== "object") return;
    for (const [action, fn] of Object.entries(map)) {
      if (typeof fn === "function") this._handlers[action] = fn;
      else this._log("warn", `[keyboard-hook] handler 不是函数，已忽略：${action}`);
    }
  }

  unregister() {
    this._detach();

    if (this._running && this._native) {
      try {
        this._native.uIOhook.stop();
      } catch (err) {
        this._log("warn", `[keyboard-hook] 停止钩子失败：${err && err.message}`);
      }
    }

    this._running = false;
    this._config.clear();
    this._byKeycode.clear();
    this._pressed.clear();
    this._lastFiredAt.clear();
    for (const action of Array.from(this._busy.keys())) this._clearBusy(action);

    if (activeInstance === this) activeInstance = null;
  }

  pause() {
    this._enabled = false;
    this._pressed.clear();
    return false;
  }

  resume() {
    this._enabled = true;
    this._pressed.clear();
    return true;
  }

  setEnabled(enabled) {
    return enabled ? this.resume() : this.pause();
  }

  destroy() {
    if (this._disposed) return;
    this._disposed = true;
    this.unregister();
    this._native = null;
    this.removeAllListeners();
  }


  dispatch(action, meta = {}) {
    if (this._disposed) return { ok: false, reason: "disposed" };
    if (!this._enabled) return { ok: false, reason: "paused" };

    const binding = this._config.get(action);
    if (!binding) return { ok: false, reason: "unknown-action" };

    if (this._busy.has(action)) {
      this._skip(action, "busy", meta);
      return { ok: false, reason: "busy" };
    }

    const now = Date.now();
    if (now - (this._lastFiredAt.get(action) || 0) < binding.cooldownMs) {
      this._skip(action, "cooldown", meta);
      return { ok: false, reason: "cooldown" };
    }

    if (this._options.suppressWhenAppFocused && !binding.allowWhenAppFocused && this._appFocused()) {
      this._skip(action, "app-focused", meta);
      return { ok: false, reason: "app-focused" };
    }

    if (typeof this._handlers[action] !== "function" && this.listenerCount("trigger") === 0) {
      this._stats.dispatchFailures++;
      this._log("warn", `[keyboard-hook] 动作 ${action} 没有绑定 handler`);
      return { ok: false, reason: "no-handler" };
    }

    this._lastFiredAt.set(action, now);
    this._stats.triggers++;

    const payload = {
      action,
      accelerator: binding.accelerator,
      source: meta.source || "uiohook",
      keycode: Number.isFinite(meta.keycode) ? meta.keycode : binding.keycode,
      modifiers: meta.modifiers || { ...binding.modifiers },
      at: now,
    };

    setImmediate(() => {
      if (this._disposed) return;
      try {
        this.emit("trigger", payload);
        const handler = this._handlers[action];
        if (typeof handler !== "function") return;

        const result = handler(payload);
        if (result && typeof result.then === "function") {
          this._markBusy(action);
          Promise.resolve(result)
            .catch((err) => this._reportError(err, action))
            .finally(() => this._clearBusy(action));
        }
      } catch (err) {
        this._reportError(err, action);
      }
    });

    return { ok: true };
  }


  _start() {
    const { uIOhook } = this._native;
    try {
      uIOhook.on("keydown", this._onKeyDown);
      uIOhook.on("keyup", this._onKeyUp);
      uIOhook.start();
      this._running = true;
      this._pressed.clear();
      this._log("info", "[keyboard-hook] 低级钩子已启动");
      return true;
    } catch (err) {
      this._detach();
      this._running = false;
      this._failure = new HotkeyError(
        FailureCode.START_FAILED,
        `低级钩子启动失败：${err && err.message ? err.message : err}`,
        "常见于安全软件拦截 WH_KEYBOARD_LL；降级 globalShortcut 即可继续使用"
      );
      this._log("error", `[keyboard-hook] ${this._failure.message}`);
      this.emit("unavailable", { failure: this._failure, fallback: "globalShortcut" });
      return false;
    }
  }

  _detach() {
    if (!this._native) return;
    try {
      this._native.uIOhook.removeListener("keydown", this._onKeyDown);
    } catch {
      noop();
    }
    try {
      this._native.uIOhook.removeListener("keyup", this._onKeyUp);
    } catch {
      noop();
    }
  }

  _build(accelerators) {
    const config = new Map();
    const byKeycode = new Map();
    const errors = [];
    const used = new Map();

    for (const [action, spec] of Object.entries(accelerators || {})) {
      if (typeof spec === "string") {
        if (spec.trim() === "" || spec.trim().toLowerCase() === "none") continue;
        this._addBinding(action, { accelerator: spec }, { config, byKeycode, errors, used });
        continue;
      }
      if (spec && typeof spec === "object") {
        if (spec.enabled === false) continue;
        const accel = spec.accelerator;
        if (accel == null || (typeof accel === "string" && accel.trim() === "")) continue;
        this._addBinding(action, spec, { config, byKeycode, errors, used });
        continue;
      }
      errors.push({ action, code: "INVALID_SPEC", message: "配置必须是字符串或 { accelerator } 对象" });
    }

    return { config, byKeycode, errors };
  }

  _addBinding(action, spec, bucket) {
    const { config, byKeycode, errors, used } = bucket;

    const parsed = parseAccelerator(spec.accelerator);
    if (!parsed.ok) {
      errors.push({ action, code: parsed.code, message: parsed.message, accelerator: spec.accelerator });
      return;
    }

    let keycode = null;
    if (this._native) {
      const resolved = this._native.UiohookKey[parsed.key];
      if (typeof resolved !== "number") {
        errors.push({
          action,
          code: "UNSUPPORTED_KEY",
          message: `当前 uiohook 版本不支持按键 ${parsed.key}`,
          accelerator: parsed.accelerator,
        });
        return;
      }
      keycode = resolved;
    }

    if (used.has(parsed.accelerator)) {
      errors.push({
        action,
        code: "DUPLICATE_ACCELERATOR",
        message: `与动作 ${used.get(parsed.accelerator)} 冲突（${parsed.accelerator}），已保留前者`,
        accelerator: parsed.accelerator,
      });
      return;
    }
    used.set(parsed.accelerator, action);

    const binding = {
      action,
      accelerator: parsed.accelerator,
      keycode,
      modifiers: parsed.modifiers,
      cooldownMs: Number.isFinite(spec.cooldownMs) ? Math.max(0, spec.cooldownMs) : this._options.cooldownMs,
      allowWhenAppFocused: spec.allowWhenAppFocused === true,
    };

    config.set(action, binding);
    if (keycode === null) return;

    const list = byKeycode.get(keycode);
    if (list) list.push(binding);
    else byKeycode.set(keycode, [binding]);
  }

  _handleKeyDown(event) {
    if (!this._enabled || this._disposed) return;

    const keycode = event && event.keycode;
    if (!Number.isFinite(keycode)) return;

    if (getModifierKeycodes(this._native.UiohookKey).has(keycode)) {
      this._pressed.set(keycode, Date.now());
      return;
    }

    const now = Date.now();
    for (const [code, at] of this._pressed) {
      if (now - at > PRESSED_STALE_MS) this._pressed.delete(code);
    }
    const isRepeat = this._pressed.has(keycode);
    if (this._pressed.size >= MAX_PRESSED_KEYS) this._pressed.clear();
    this._pressed.set(keycode, now);
    if (isRepeat) return;

    const bindings = this._byKeycode.get(keycode);
    if (!bindings) return;

    for (const binding of bindings) {
      if (!modifiersMatch(binding.modifiers, event)) continue;
      this.dispatch(binding.action, {
        source: "uiohook",
        keycode,
        modifiers: {
          ctrl: Boolean(event.ctrlKey),
          alt: Boolean(event.altKey),
          shift: Boolean(event.shiftKey),
          meta: Boolean(event.metaKey),
        },
      });
      break;
    }
  }

  _handleKeyUp(event) {
    const keycode = event && event.keycode;
    if (Number.isFinite(keycode)) this._pressed.delete(keycode);
  }

  _appFocused() {
    try {
      return Boolean(this._options.isAppFocused());
    } catch {
      return false;
    }
  }

  _skip(action, reason, meta) {
    this._stats.skipped++;
    if (this.listenerCount("skipped") === 0) return;
    try {
      this.emit("skipped", { action, reason, source: (meta && meta.source) || "uiohook" });
    } catch {
      noop();
    }
  }

  _markBusy(action) {
    this._clearBusy(action);
    const timer = setTimeout(() => {
      this._busy.delete(action);
      this._log("warn", `[keyboard-hook] 动作 ${action} 超过 ${this._options.busyTimeoutMs}ms 未结束，强制解除占用`);
    }, this._options.busyTimeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    this._busy.set(action, timer);
  }

  _clearBusy(action) {
    const timer = this._busy.get(action);
    if (timer) clearTimeout(timer);
    this._busy.delete(action);
  }

  _reportError(err, action) {
    this._stats.errors++;
    this._log("error", `[keyboard-hook] 动作 ${action} 执行失败：${err && err.stack ? err.stack : err}`);
    if (this.listenerCount("error") === 0) return;
    try {
      this.emit("error", { action, error: err });
    } catch (nested) {
      this._log("error", `[keyboard-hook] error 监听器自身抛出：${nested && nested.message}`);
    }
  }

  _bindQuitHook() {
    if (this._quitHookBound || !this._options.autoDisposeOnQuit) return;
    try {
      const electron = require("electron");
      const app = electron && electron.app;
      if (!app || typeof app.once !== "function") return;
      app.once("will-quit", () => this.destroy());
      this._quitHookBound = true;
    } catch {
    }
  }

  _log(level, message) {
    try {
      this._options.logger(level, message);
    } catch {
      noop();
    }
  }
}

KeyboardHook.FailureCode = FailureCode;
KeyboardHook.HotkeyError = HotkeyError;
KeyboardHook.parseAccelerator = parseAccelerator;
KeyboardHook.toElectronAccelerator = toElectronAccelerator;
KeyboardHook.loadNative = loadNative;

module.exports = {
  KeyboardHook,
  parseAccelerator,
  toElectronAccelerator,
  FailureCode,
  HotkeyError,
};
