"use strict";



const path = require("path");
const { BrowserWindow } = require("electron");

const PRELOAD = path.join(__dirname, "../../preload/preload.js");
const DIST_INDEX = path.join(__dirname, "../../renderer/dist/index.html");

const DEFAULT_SIZE = { width: 900, height: 640 };
const MIN_SIZE = { width: 560, height: 360 };
const KEEP_VISIBLE = 80;

class GlossaryWindow {
  constructor({ logger, bounds = null, groupKey = "default", onBounds } = {}) {
    this.logger = logger || null;
    this.groupKey = groupKey || "default";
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
      show: false,
      backgroundColor: "#0f1218",
      title: "MGS 术语表",
      autoHideMenuBar: true,
      webPreferences: {
        preload: PRELOAD,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        backgroundThrottling: false,
      },
    });

    this.win.loadFile(DIST_INDEX, { hash: "glossary" }).catch((err) => {
      this.logger?.error?.(`[glossary] 加载失败：${err.message}`);
    });

    this.win.once("ready-to-show", () => {
      if (this.isDestroyed()) return;
      this.win.show();
      this.send("glossary:context", { groupKey: this.groupKey });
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

  _rememberBounds() {
    if (this.win && !this.win.isDestroyed() && (this.win.isMaximized?.() || this.win.isFullScreen?.())) return;
    if (this.isDestroyed()) return;
    this._lastBounds = this.win.getBounds();
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      if (this._lastBounds && this.onBounds) this.onBounds(this._lastBounds);
    }, 700);
  }

  send(channel, payload) {
    if (this.isDestroyed()) return;
    try {
      this.win.webContents.send(channel, payload);
    } catch (err) {
      this.logger?.warn?.(`[glossary] 推送 ${channel} 失败：${err.message}`);
    }
  }

  refresh(groupKey) {
    this.send("glossary:context", { groupKey: groupKey || this.groupKey, refresh: true });
  }

  show() {
    if (this.isDestroyed()) return;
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

module.exports = { GlossaryWindow, DEFAULT_SIZE, MIN_SIZE };
