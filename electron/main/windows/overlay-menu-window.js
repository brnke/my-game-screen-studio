"use strict";



const path = require("path");
const { BrowserWindow, screen } = require("electron");

const DIST_INDEX = path.join(__dirname, "../../renderer/dist/index.html");
const PRELOAD = path.join(__dirname, "../../preload/preload.js");

const WIDTH = 264;
const MARGIN = 8;

class OverlayMenuWindow {
  constructor({ logger } = {}) {
    this.logger = logger;
    this.win = null;
    this._payload = null;
    this._closed = false;
  }

  isDestroyed() {
    return !this.win || this.win.isDestroyed();
  }

  open(anchor, payload) {
    try {
      this._closed = false;
      this._payload = payload || {};
      const previous = this.win;
      if (previous && !previous.isDestroyed()) {
        // 移除旧窗口事件处理器，避免旧窗口 blur/closed 干扰新窗口
        previous.removeAllListeners("blur");
        previous.removeAllListeners("closed");
        previous.removeAllListeners("ready-to-show");
        try {
          previous.close();
        } catch {
        }
      }
      this.win = null;
      const height = this._heightFor();
      const area = screen.getDisplayMatching(anchor).workArea;
      let x = anchor.x + anchor.width - WIDTH;
      let y = anchor.y - height - MARGIN;
      if (y < area.y) {
        const below = anchor.y + anchor.height + MARGIN;
        y = below + height <= area.y + area.height ? below : Math.max(area.y, area.y + 4);
      }
      x = Math.max(area.x + 4, Math.min(x, area.x + area.width - WIDTH - 4));

      const win = new BrowserWindow({
        x,
        y,
        width: WIDTH,
        height,
        frame: false,
        transparent: true,
        backgroundColor: "#00000000",
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        webPreferences: {
          preload: PRELOAD,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
          backgroundThrottling: false,
        },
      });
      this.win = win;
      win.setAlwaysOnTop(true, "screen-saver");
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      win.loadFile(DIST_INDEX, { hash: "overlaymenu" }).catch((err) => {
        this.logger?.error?.(`[overlay-menu] 加载失败：${err.message}`);
      });
      win.once("ready-to-show", () => {
        if (this._closed || this.win !== win) return;
        win.show();
        win.focus();
        this.send("overlay:menu", this._payload);
      });
      win.on("blur", () => {
        if (this.win === win) this.close();
      });
      win.on("closed", () => {
        if (this.win === win) this.win = null;
      });
      return { ok: true, bounds: { x, y, width: WIDTH, height } };
    } catch (err) {
      this.logger?.warn?.(`[overlay-menu] 打开失败：${err.message}`);
      return { ok: false, reason: err.message };
    }
  }

  _heightFor() {
    // 菜单固定 8 行（见 OverlayMenu.vue），无需按 showSource 动态调整
    return Math.min(420, 24 + 8 * 34);
  }

  send(channel, payload) {
    if (this.isDestroyed()) return;
    try {
      this.win.webContents.send(channel, payload);
    } catch {
    }
  }

  close() {
    this._closed = true;
    if (this.isDestroyed()) return;
    try {
      this.win.close();
    } catch {
    }
    this.win = null;
  }

  destroy() {
    this._closed = true;
    this.close();
  }
}

module.exports = { OverlayMenuWindow };
