"use strict";



const { parseAccelerator, toElectronAccelerator } = require("./keyboard-hook.js");

function getGlobalShortcut() {
  try {
    const electron = require("electron");
    return electron && electron.globalShortcut ? electron.globalShortcut : null;
  } catch {
    return null;
  }
}

function isAppReady() {
  try {
    const electron = require("electron");
    return Boolean(electron && electron.app && electron.app.isReady());
  } catch {
    return false;
  }
}

function resolveHandler(handlers, action) {
  if (typeof handlers === "function") return () => handlers(action);
  if (handlers && typeof handlers === "object" && typeof handlers[action] === "function") return handlers[action];
  return null;
}

class KeyboardFallback {
  constructor(options = {}) {
    this.logger = options.logger || null;
    this.registered = new Map();
    this.failures = [];
  }


  register(accelerators, handlers) {
    this.unregister();
    this.failures = [];

    const gs = getGlobalShortcut();
    if (!gs) {
      this.failures.push({ action: "*", accelerator: null, code: "SHORTCUT_UNAVAILABLE", message: "globalShortcut 不可用（非 Electron 环境或初始化失败）" });
      return 0;
    }
    if (!isAppReady()) {
      this.failures.push({ action: "*", accelerator: null, code: "APP_NOT_READY", message: "app 尚未 ready，globalShortcut 注册会失败" });
      return 0;
    }

    for (const [action, spec] of Object.entries(accelerators || {})) {
      if (spec && typeof spec === "object" && spec.enabled === false) continue;
      const accelerator = spec && typeof spec === "object" ? spec.accelerator : spec;
      if (accelerator == null || (typeof accelerator === "string" && accelerator.trim().toLowerCase() === "none")) continue;

      const parsed = parseAccelerator(accelerator);
      if (!parsed.ok) {
        this.failures.push({ action, accelerator, code: parsed.code, message: parsed.message });
        continue;
      }

      const electronAccel = toElectronAccelerator(parsed);
      if (!electronAccel) {
        this.failures.push({ action, accelerator, code: "CONVERT_FAILED", message: "无法转换为 Electron 加速键" });
        continue;
      }
      if (this.registered.has(electronAccel)) {
        this.failures.push({ action, accelerator, code: "DUPLICATE", message: `与 ${this.registered.get(electronAccel)} 冲突（${electronAccel}）` });
        continue;
      }
      if (typeof gs.isRegistered === "function" && gs.isRegistered(electronAccel)) {
        this.failures.push({ action, accelerator, code: "TAKEN_BY_OTHER_APP", message: `系统或其它程序已占用 ${electronAccel}` });
        continue;
      }

      const handler = resolveHandler(handlers, action);
      if (typeof handler !== "function") {
        this.failures.push({ action, accelerator, code: "NO_HANDLER", message: "没有对应的处理函数" });
        continue;
      }

      try {
        const ok = gs.register(electronAccel, () => {
          try {
            Promise.resolve(handler(action)).catch((err) => {
              this.logger?.error?.(`[hotkey-fallback] ${action} 执行失败：${err && err.stack ? err.stack : err}`);
            });
          } catch (err) {
            this.logger?.error?.(`[hotkey-fallback] ${action} 同步抛出：${err && err.stack ? err.stack : err}`);
          }
        });

        if (ok) this.registered.set(electronAccel, action);
        else this.failures.push({ action, accelerator, code: "REGISTER_FAILED", message: `globalShortcut.register 返回 false（${electronAccel}）` });
      } catch (err) {
        this.failures.push({ action, accelerator, code: "REGISTER_THREW", message: (err && err.message) || String(err) });
      }
    }

    for (const failure of this.failures) {
      this.logger?.warn?.(`[hotkey-fallback] 忽略 ${failure.action}：${failure.message}`);
    }
    return this.registered.size;
  }

  unregister() {
    const gs = getGlobalShortcut();
    if (gs) {
      for (const accelerator of this.registered.keys()) {
        try {
          gs.unregister(accelerator);
        } catch {
        }
      }
    }
    this.registered.clear();
  }

  status() {
    return {
      mode: "globalShortcut",
      active: this.registered.size > 0,
      registered: Array.from(this.registered, ([accelerator, action]) => ({ accelerator, action })),
      failures: this.failures.slice(),
    };
  }

  destroy() {
    this.unregister();
  }
}

module.exports = { KeyboardFallback };
