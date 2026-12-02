"use strict";



const path = require("path");
const { BrowserWindow } = require("electron");

const PRELOAD = path.join(__dirname, "../../preload/preload.js");
const DIST_INDEX = path.join(__dirname, "../../renderer/dist/index.html");

const DEFAULT_SIZE = { width: 620, height: 300 };
const MIN_SIZE = { width: 360, height: 140 };
const KEEP_VISIBLE = 60;

function readableColor(raw, fallback = "#ffffff") {
  const text = String(raw || "");
  if (!/^#[0-9a-fA-F]{6}$/.test(text)) return fallback;
  const r = parseInt(text.slice(1, 3), 16);
  const g = parseInt(text.slice(3, 5), 16);
  const b = parseInt(text.slice(5, 7), 16);
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (luma < 0.18) return fallback;
  return text;
}

class TranslatorWindow {
  constructor({ logger, bounds = null, alwaysOnTop = true, fontSize = 20, opacity = 0.92, layout = "bar", textColor, onBounds } = {}) {
    this.logger = logger || null;
    this.alwaysOnTop = alwaysOnTop !== false;
    this.passThrough = false;
    this.fontSize = Number(fontSize) || 20;
    this.opacity = Number.isFinite(Number(opacity)) ? Math.min(Math.max(Number(opacity), 0), 1) : 0.92;
    this.textColor = readableColor(textColor || "#ffffff");
    this.layout = layout === "luna" ? "luna" : "bar";
    this.onBounds = typeof onBounds === "function" ? onBounds : null;
    this._lastBounds = null;
    this._saveTimer = null;

    const rect = this._sanitize(bounds);
    this.win = new BrowserWindow({
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      minWidth: MIN_SIZE.width,
      minHeight: MIN_SIZE.height,
      frame: false,
      show: false,
      backgroundColor: "#00000000",
  transparent: true,
      title: "MGS 翻译器",
      autoHideMenuBar: true,
      fullscreenable: false,
      maximizable: false,
      webPreferences: {
        preload: PRELOAD,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        backgroundThrottling: false,
      },
    });

    this._applyAlwaysOnTop();

    this.win.loadFile(DIST_INDEX, { hash: "translator" }).catch((err) => {
      this.logger?.error?.(`[translator] 加载失败：${err.message}`);
    });

    this.win.once("ready-to-show", () => {
      if (!this.win || this.win.isDestroyed()) return;
      this.win.showInactive();
      this.sendState();
    });

    const remember = () => this._rememberBounds();
    this.win.on("moved", remember);
    this.win.on("resize", remember);
    this.win.on("closed", () => {
      if (this._saveTimer) {
        clearTimeout(this._saveTimer);
        this._saveTimer = null;
      }
      this.win = null;
    });
  }

  _sanitize(bounds) {
    if (!bounds || !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) {
      return { x: undefined, y: undefined, ...DEFAULT_SIZE };
    }
    try {
      const { screen } = require("electron");
      const area = screen.getDisplayNearestPoint({ x: bounds.x, y: bounds.y }).workArea;
      const width = Math.min(Math.max(MIN_SIZE.width, Math.round(bounds.width)), area.width - 20);
      const height = Math.min(Math.max(MIN_SIZE.height, Math.round(bounds.height)), area.height - 20);
      let x = Math.round(bounds.x);
      let y = Math.round(bounds.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        x = area.x + Math.round((area.width - width) / 2);
        y = area.y + Math.round((area.height - height) / 2);
      }
      x = Math.min(Math.max(x, area.x - width + KEEP_VISIBLE), area.x + area.width - KEEP_VISIBLE);
      y = Math.min(Math.max(y, area.y), area.y + area.height - KEEP_VISIBLE);
      return { x, y, width, height };
    } catch {
      return { x: bounds.x, y: bounds.y, ...DEFAULT_SIZE };
    }
  }

  _applyAlwaysOnTop() {
    if (!this.win || this.win.isDestroyed()) return;
    this.win.setAlwaysOnTop(this.alwaysOnTop, this.alwaysOnTop ? "screen-saver" : "normal");
    this.win.setVisibleOnAllWorkspaces(this.alwaysOnTop);
  }

  _rememberBounds() {
    if (!this.win || this.win.isDestroyed()) return;
    this._lastBounds = this.win.getBounds();
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      if (this._lastBounds && this.onBounds) this.onBounds(this._lastBounds);
    }, 700);
  }

  setAlwaysOnTop(value) {
    this.alwaysOnTop = Boolean(value);
    this._applyAlwaysOnTop();
    this.sendState();
    return this.alwaysOnTop;
  }

  setStyle({ fontSize, opacity, textColor, layout } = {}) {
    if (Number.isFinite(fontSize)) this.fontSize = Math.min(Math.max(Number(fontSize), 12), 48);
    if (Number.isFinite(opacity)) this.opacity = Math.min(Math.max(Number(opacity), 0), 1);
    if (typeof textColor === "string" && /^#[0-9a-fA-F]{6}$/.test(textColor)) this.textColor = textColor;
    if (layout === "luna" || layout === "bar") this.layout = layout;
    this.sendState();
    return { fontSize: this.fontSize, opacity: this.opacity, textColor: this.textColor, layout: this.layout };
  }


  setPassThrough(value) {
    this.passThrough = Boolean(value);
    if (this.win && !this.win.isDestroyed()) {
      try {
        this.win.setIgnoreMouseEvents(this.passThrough);
      } catch (err) {
        this.logger?.warn?.(`[translator] 切换穿透失败：${err.message}`);
      }
      if (!this.passThrough) {
        try {
          this.win.setAlwaysOnTop(this.alwaysOnTop, this.alwaysOnTop ? "screen-saver" : "normal");
        } catch {
        }
      }
    }
    this.sendState();
    return this.passThrough;
  }

  sendState() {
    if (!this.win || this.win.isDestroyed()) return;
    try {
      this.win.webContents.send("translator:state", {
        alwaysOnTop: this.alwaysOnTop,
        fontSize: this.fontSize,
        opacity: this.opacity,
        passThrough: Boolean(this.passThrough),
        textColor: this.textColor,
        layout: this.layout,
      });
    } catch (err) {
      this.logger?.warn?.(`[translator] 推送状态失败：${err.message}`);
    }
  }

  send(channel, payload) {
    if (!this.win || this.win.isDestroyed()) return;
    try {
      this.win.webContents.send(channel, payload);
    } catch (err) {
      this.logger?.warn?.(`[translator] 推送 ${channel} 失败：${err.message}`);
    }
  }

  push(entry) {
    if (!this.win || this.win.isDestroyed()) return;
    try {
      this.win.webContents.send("translator:update", entry);
    } catch (err) {
      this.logger?.warn?.(`[translator] 推送字幕失败：${err.message}`);
    }
  }

  show() {
    if (!this.win || this.win.isDestroyed()) return;
    if (this.win.isMinimized?.()) this.win.restore();
    this.win.showInactive();
    this.win.setAlwaysOnTop(this.alwaysOnTop, this.alwaysOnTop ? "screen-saver" : "normal");
    this.sendState();
  }

  focus() {
    if (!this.win || this.win.isDestroyed()) return;
    if (this.win.isMinimized?.()) this.win.restore();
    this.win.show();
    this.win.focus();
  }

  isDestroyed() {
    return !this.win || this.win.isDestroyed();
  }

  destroy() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
      if (this._lastBounds && this.onBounds) {
        try {
          this.onBounds(this._lastBounds);
        } catch {
        }
      }
    }
    if (!this.isDestroyed()) this.win.destroy();
  }
}

module.exports = { TranslatorWindow, DEFAULT_SIZE, MIN_SIZE };
