"use strict";



const path = require("path");
const { BrowserWindow } = require("electron");

const PRELOAD = path.join(__dirname, "../../preload/preload.js");
const DIST_INDEX = path.join(__dirname, "../../renderer/dist/index.html");

class ProjectorWindow {
  constructor({ logger, sourceId = null, sourceType = "window", mode = "window" } = {}) {
    this.logger = logger || null;
    this.sourceId = sourceId;
    this.sourceType = sourceType;
    this.mode = mode === "fullscreen" ? "fullscreen" : "window";

    this.win = new BrowserWindow({
      width: 1280,
      height: 720,
      minWidth: 480,
      minHeight: 270,
      show: false,
      backgroundColor: "#000000",
      title: "MGS 投屏",
      autoHideMenuBar: true,
      fullscreenable: true,
      webPreferences: {
        preload: PRELOAD,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        backgroundThrottling: false,
      },
    });

    this.win.loadFile(DIST_INDEX, { hash: "projector" }).catch((err) => {
      this.logger?.error?.(`[projector] 加载失败：${err.message}`);
    });

    this.win.once("ready-to-show", () => {
      if (!this.win || this.win.isDestroyed()) return;
      this.win.show();
      if (this.mode === "fullscreen") this.setMode("fullscreen");
      if (this.sourceId) this.sendSource();
    });

    this.win.on("closed", () => {
      this.win = null;
    });
  }

  sendSource() {
    if (!this.win || this.win.isDestroyed()) return;
    try {
      this.win.webContents.send("projector:source", {
        sourceId: this.sourceId,
        type: this.sourceType,
        mode: this.mode,
      });
    } catch (err) {
      this.logger?.warn?.(`[projector] 推送来源失败：${err.message}`);
    }
  }

  setSource(sourceId, sourceType) {
    this.sourceId = sourceId;
    if (sourceType) this.sourceType = sourceType;
    this.sendSource();
  }

  setMode(mode) {
    const next = mode === "fullscreen" ? "fullscreen" : "window";
    if (!this.win || this.win.isDestroyed()) {
      this.mode = next;
      return this.mode;
    }
    if (next === "fullscreen" && !this._isFullscreen()) {
      try {
        this._windowBounds = this.win.getBounds();
      } catch {
      }
    }
    this.mode = next;

    if (next === "fullscreen") {
      if (this._leaveTimer) {
        clearTimeout(this._leaveTimer);
        this._leaveTimer = null;
      }
      this.win.setFullScreen(true);
      return this.mode;
    }

    const back = () => {
      if (this._leaveTimer) {
        clearTimeout(this._leaveTimer);
        this._leaveTimer = null;
      }
      if (!this.win || this.win.isDestroyed()) return;
      const saved = this._windowBounds;
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
        this.win.setBounds(saved, false);
      } else {
        this.win.setSize(1280, 720, false);
        this.win.center();
      }
    };
    this.win.setFullScreen(false);
    if (this._isFullscreen()) {
      this.win.once("leave-full-screen", back);
      this._leaveTimer = setTimeout(back, 900);
    } else {
      this._leaveTimer = setTimeout(back, 120);
    }
    return this.mode;
  }

  _isFullscreen() {
    if (!this.win || this.win.isDestroyed()) return false;
    try {
      return Boolean(this.win.isFullScreen && this.win.isFullScreen());
    } catch {
      return false;
    }
  }

  isDestroyed() {
    return !this.win || this.win.isDestroyed();
  }

  show() {
    if (!this.win || this.win.isDestroyed()) return;
    if (this.win.isMinimized?.()) this.win.restore();
    this.win.show();
    this.win.focus();
  }

  destroy() {
    if (!this.isDestroyed()) this.win.destroy();
  }
}

module.exports = { ProjectorWindow };
