"use strict";



const path = require("path");
const { BrowserWindow, screen } = require("electron");

const DIST_INDEX = path.join(__dirname, "../../renderer/dist/index.html");

function unionBounds() {
  const displays = screen.getAllDisplays();
  if (!displays.length) return { x: 0, y: 0, width: 1280, height: 800 };
  const left = Math.min(...displays.map((d) => d.bounds.x));
  const top = Math.min(...displays.map((d) => d.bounds.y));
  const right = Math.max(...displays.map((d) => d.bounds.x + d.bounds.width));
  const bottom = Math.max(...displays.map((d) => d.bounds.y + d.bounds.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

class SelectorWindow {
  constructor({ logger } = {}) {
    this.logger = logger || null;
    this.win = null;
    this.bounds = null;
  }

  isDestroyed() {
    return !this.win || this.win.isDestroyed();
  }

  open() {
    if (!this.isDestroyed()) {
      this.win.show();
      this.win.focus();
      return { ok: true, bounds: this.bounds };
    }

    const bounds = unionBounds();
    this.bounds = bounds;
    this.win = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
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
        preload: path.join(__dirname, "../../preload/preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        backgroundThrottling: false,
      },
    });

    this.win.setAlwaysOnTop(true, "screen-saver");
    this.win.setVisibleOnAllWorkspaces(true);
    this.win.loadFile(DIST_INDEX, { hash: "selector" });
    this.win.once("ready-to-show", () => {
      if (this.isDestroyed()) return;
      this.win.show();
      this.win.focus();
    });
    this.win.on("closed", () => {
      this.win = null;
    });
    this.logger?.info?.(`[selector] 打开选区覆盖窗 ${bounds.width}×${bounds.height}`);
    return { ok: true, bounds };
  }

  resolveRect(rect) {
    if (!this.win || this.isDestroyed()) return null;
    const winBounds = this.win.getBounds();
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const abs = {
      x: winBounds.x + num(rect.x),
      y: winBounds.y + num(rect.y),
      width: Math.max(0, num(rect.width)),
      height: Math.max(0, num(rect.height)),
    };
    if (abs.width < 8 || abs.height < 8) return null;

    const center = { x: Math.round(abs.x + abs.width / 2), y: Math.round(abs.y + abs.height / 2) };
    const display = screen.getDisplayNearestPoint(center);
    const area = display.bounds;
    const clamp01 = (v) => Math.min(1, Math.max(0, v));
    const region = {
      x: clamp01((abs.x - area.x) / area.width),
      y: clamp01((abs.y - area.y) / area.height),
      width: clamp01(abs.width / area.width),
      height: clamp01(abs.height / area.height),
    };
    if (region.width < 0.01 || region.height < 0.01) return null;
    return { displayId: String(display.id), region, displayIndex: screen.getAllDisplays().findIndex((d) => d.id === display.id), abs, displayBounds: { x: area.x, y: area.y, width: area.width, height: area.height } };
  }

  close() {
    if (this.isDestroyed()) return;
    this.win.close();
    this.win = null;
  }

  destroy() {
    this.close();
  }
}

module.exports = { SelectorWindow };
