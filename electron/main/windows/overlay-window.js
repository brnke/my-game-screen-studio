"use strict";



const path = require("path");
const { BrowserWindow, screen } = require("electron");

const PRELOAD = path.join(__dirname, "../../preload/preload.js");
const DIST_INDEX = path.join(__dirname, "../../renderer/dist/index.html");

const TOOLBAR_HEIGHT = 34;
const DEFAULT_SIZE = { width: 1000, height: 220 };
const MIN_SIZE = { width: 360, height: 120 };
const HOVER_POLL_MS = 60;
const HOVER_LEAVE_MS = 450;
const DRAG_TIMEOUT_MS = 20_000;
const WM_LBUTTONUP = 0x0202;
const KEEP_VISIBLE = 80;


function intersectsAnyDisplay(x, y, width, height) {
  try {
    const needX = Math.min(120, width);
    const needY = Math.min(24, height);
    return screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      const ix = Math.min(x + width, a.x + a.width) - Math.max(x, a.x);
      const iy = Math.min(y + height, a.y + a.height) - Math.max(y, a.y);
      return ix >= needX && iy >= needY;
    });
  } catch {
    return false;
  }
}

function defaultBounds(saved) {
  const primary = screen.getPrimaryDisplay().workArea;
  const width = Math.min(Math.max(saved?.width || DEFAULT_SIZE.width, MIN_SIZE.width), primary.width - 40);
  const height = Math.min(Math.max(saved?.height || DEFAULT_SIZE.height, MIN_SIZE.height), primary.height - 40);

  let x = Number.isFinite(saved?.x) ? saved.x : NaN;
  let y = Number.isFinite(saved?.y) ? saved.y : NaN;

  if (!Number.isFinite(x) || !Number.isFinite(y) || !intersectsAnyDisplay(x, y, width, height)) {
    x = primary.x + Math.round((primary.width - width) / 2);
    y = primary.y + primary.height - height - 90;
  }

  try {
    const area = screen.getDisplayNearestPoint({ x, y }).workArea;
    x = Math.min(Math.max(x, area.x - width + KEEP_VISIBLE), area.x + area.width - KEEP_VISIBLE);
    y = Math.min(Math.max(y, area.y), area.y + area.height - TOOLBAR_HEIGHT * 2);
  } catch {
  }

  return { x, y, width, height };
}

class OverlayWindow {
  constructor({ logger, bounds = null, passThrough = true, onBounds = null } = {}) {
    this.logger = logger || null;
    this.passThrough = passThrough !== false;
    this.hovered = !this.passThrough;
    this.lastBounds = null;
    this._hoverTimer = null;
    this._leaveAt = 0;
    this._dragTimer = null;
    this._dragKillSwitch = null;
    this._unhook = null;
    this._boundsTimer = null;
    this._hotHeight = 0;
    this._onBounds = typeof onBounds === "function" ? onBounds : null;

    const initial = defaultBounds(bounds);
    this._size = { width: initial.width, height: initial.height };

    this.win = new BrowserWindow({
      ...initial,
      minWidth: MIN_SIZE.width,
      minHeight: MIN_SIZE.height,
      transparent: true,
      frame: false,
      resizable: true,
      thickFrame: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      focusable: true,
      alwaysOnTop: true,
      show: false,
      backgroundColor: "#00000000",
      webPreferences: {
        preload: PRELOAD,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        backgroundThrottling: false,
      },
    });

    this.win.setAlwaysOnTop(true, "screen-saver");
    this.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    this._applyInteractivity();

    this.win.loadFile(DIST_INDEX, { hash: "overlay" }).catch((err) => {
      this.logger?.error?.(`[overlay] 加载失败：${err.message}`);
    });
    this.win.once("ready-to-show", () => {
      if (this._wantedVisible === false) return;
      this.win.showInactive();
      this.send("overlay:hover", this.hovered);
    });

    this.win.on("moved", () => this._rememberBounds());
    this.win.on("resize", () => {
      if (this._dragTimer) this._enforceSize();
      else this._rememberBounds();
    });

    if (process.platform === "win32" && typeof this.win.hookWindowMessage === "function") {
      try {
        this.win.hookWindowMessage(WM_LBUTTONUP, () => this.endDrag());
        this._unhook = () => {
          try {
            this.win.unhookWindowMessage(WM_LBUTTONUP);
          } catch {
          }
        };
      } catch (err) {
        this.logger?.warn?.(`[overlay] 松手钩子注册失败：${err.message}`);
      }
    }

    if (this.passThrough) this._startHoverWatch();

    this._onDisplayChange = () => this._reclampToDisplays();
    try {
      screen.on("display-removed", this._onDisplayChange);
      screen.on("display-metrics-changed", this._onDisplayChange);
    } catch {
    }

    this.win.on("closed", () => {
      this.endDrag();
      this._stopHoverWatch();
      if (this._onDisplayChange) {
        try {
          screen.removeListener("display-removed", this._onDisplayChange);
          screen.removeListener("display-metrics-changed", this._onDisplayChange);
        } catch {
        }
        this._onDisplayChange = null;
      }
      if (this._boundsTimer) clearTimeout(this._boundsTimer);
      this._boundsTimer = null;
      if (this._unhook) this._unhook();
      this._unhook = null;
    });
  }


  _applyInteractivity() {
    if (!this.win || this.win.isDestroyed()) return;
    const pinned = this._hotHeight >= this._windowHeight();
    const interactive = this.passThrough ? this.hovered || pinned : true;
    try {
      this.win.setIgnoreMouseEvents(!interactive);
    } catch (err) {
      this.logger?.warn?.(`[overlay] 切换鼠标穿透失败：${err.message}`);
    }
  }

  _windowHeight() {
    try {
      const bounds = this.win.getBounds();
      return bounds.height;
    } catch {
      return 0;
    }
  }


  setHotArea(height) {
    const next = Number(height);
    this._hotHeight = Number.isFinite(next) && next > 0 ? Math.round(next) : 0;
    this._applyInteractivity();
  }

  _reclampToDisplays() {
    if (!this.win || this.win.isDestroyed() || !this._isWindowVisible()) return;
    try {
      const current = this.win.getBounds();
      const fixed = defaultBounds(current);
      if (!fixed || (fixed.x === current.x && fixed.y === current.y && fixed.width === current.width && fixed.height === current.height)) {
        return;
      }
      this._size = { width: fixed.width, height: fixed.height };
      this.win.setBounds(fixed, false);
      this._rememberBounds();
    } catch (err) {
      this.logger?.warn?.(`[overlay] 显示器变化后调整位置失败：${err.message}`);
    }
  }

  _isWindowVisible() {
    if (!this.win || this.win.isDestroyed()) return false;
    if (typeof this.win.isVisible !== "function") return true;
    try {
      return Boolean(this.win.isVisible());
    } catch {
      return true;
    }
  }

  _startHoverWatch() {
    if (this._hoverTimer) return;
    this._hoverTimer = setInterval(() => {
      try {
        this._tickHover();
      } catch (err) {
        this.logger?.warn?.(`[overlay] 悬浮检测异常，已停止轮询：${err.message}`);
        this._stopHoverWatch();
      }
    }, HOVER_POLL_MS);
    if (typeof this._hoverTimer.unref === "function") this._hoverTimer.unref();
  }

  _tickHover() {
    if (this._dragTimer) return;
    if (!this.passThrough || !this._isWindowVisible()) return;

    const bounds = this.win.getBounds();
    const cursor = screen.getCursorScreenPoint();
    const hotH = Math.min(this._hotHeight > 0 ? this._hotHeight : TOOLBAR_HEIGHT, bounds.height);
    const inside =
      cursor.x >= bounds.x &&
      cursor.x <= bounds.x + bounds.width &&
      cursor.y >= bounds.y &&
      cursor.y <= bounds.y + hotH;

    if (inside) {
      this._leaveAt = 0;
      if (!this.hovered) {
        this.hovered = true;
        this._applyInteractivity();
        this.send("overlay:hover", true);
      }
      return;
    }

    if (this.hovered) {
      if (!this._leaveAt) {
        this._leaveAt = Date.now();
      } else if (Date.now() - this._leaveAt > HOVER_LEAVE_MS) {
        this._leaveAt = 0;
        this.hovered = false;
        this._applyInteractivity();
        this.send("overlay:hover", false);
      }
    }
  }

  _stopHoverWatch() {
    if (this._hoverTimer) {
      clearInterval(this._hoverTimer);
      this._hoverTimer = null;
    }
    this._leaveAt = 0;
  }

  setPassThrough(value) {
    const next = value !== false;
    if (next === this.passThrough) return this.passThrough;
    this.passThrough = next;

    if (next) {
      this._startHoverWatch();
    } else {
      this._stopHoverWatch();
      this.endDrag();
    }

    this.hovered = !next;
    this._applyInteractivity();
    this.send("overlay:hover", this.hovered);
    return this.passThrough;
  }


  beginDrag() {
    try {
      this.win.setResizable(false);
    } catch {
    }
    this.endDrag();
    if (!this.win || this.win.isDestroyed()) return false;
    if (this.passThrough && !this.hovered) return false;

    const startCursor = screen.getCursorScreenPoint();
    const startBounds = this.win.getBounds();
    const size = { width: this._size.width, height: this._size.height };

    this._dragTimer = setInterval(() => {
      if (!this.win || this.win.isDestroyed()) {
        this.endDrag();
        return;
      }
      const cursor = screen.getCursorScreenPoint();
      const work = screen.getDisplayNearestPoint(cursor).workArea;
      const x = startBounds.x + (cursor.x - startCursor.x);
      const y = startBounds.y + (cursor.y - startCursor.y);
      this.win.setPosition(
        Math.round(Math.min(Math.max(x, work.x - size.width + KEEP_VISIBLE), work.x + work.width - KEEP_VISIBLE)),
        Math.round(Math.min(Math.max(y, work.y - 4), work.y + work.height - KEEP_VISIBLE))
      );
    }, 16);

    this._dragKillSwitch = setTimeout(() => this.endDrag(), DRAG_TIMEOUT_MS);
    return true;
  }

  endDrag() {
    try {
      this.win.setResizable(true);
    } catch {
    }
    const wasDragging = Boolean(this._dragTimer);
    if (this._dragTimer) {
      clearInterval(this._dragTimer);
      this._dragTimer = null;
    }
    if (this._dragKillSwitch) {
      clearTimeout(this._dragKillSwitch);
      this._dragKillSwitch = null;
    }
    if (wasDragging) this.send("overlay:drag-end", true);
    this._rememberBounds();
  }


  setSize(width, height) {
    if (!this.win || this.win.isDestroyed()) return false;
    const current = this.win.getBounds();
    const work = screen.getDisplayNearestPoint({ x: current.x, y: current.y }).workArea;
    const maxW = Math.max(MIN_SIZE.width, work.x + work.width - current.x);
    const maxH = Math.max(MIN_SIZE.height, work.y + work.height - current.y);
    const w = Math.round(Math.min(Math.max(Number(width) || current.width, MIN_SIZE.width), maxW));
    const h = Math.round(Math.min(Math.max(Number(height) || current.height, MIN_SIZE.height), maxH));
    if (w === current.width && h === current.height) {
      this._size = { width: w, height: h };
      return true;
    }
    this.pendingSize = { width: w, height: h };
    this._size = { width: w, height: h };
    this._applySizeBounds({ x: current.x, y: current.y, width: w, height: h });
    this._rememberBounds();
    return true;
  }


  _applySizeBounds(bounds) {
    if (!this.win || this.win.isDestroyed()) return;
    if (typeof this.win.setBounds !== "function") return;
    this.win.setBounds(bounds);
  }

  _enforceSize() {
    if (!this.win || this.win.isDestroyed() || this._fixingSize) return;
    const b = this.win.getBounds();
    if (b.width === this._size.width && b.height === this._size.height) return;
    this._fixingSize = true;
    try {
      this._applySizeBounds({ x: b.x, y: b.y, width: this._size.width, height: this._size.height });
    } finally {
      this._fixingSize = false;
    }
  }

  consumePendingSize() {
    const size = this.pendingSize || null;
    this.pendingSize = null;
    return size;
  }

  resetBounds() {
    if (!this.win || this.win.isDestroyed()) return null;
    const b = defaultBounds(null);
    this._size = { width: b.width, height: b.height };
    this._applySizeBounds(b);
    this._rememberBounds();
    return b;
  }

  _rememberBounds() {
    if (!this.win || this.win.isDestroyed() || this.win.isMinimized()) return;
    this.lastBounds = this.win.getBounds();

    if (this._boundsTimer) return;
    this._boundsTimer = setTimeout(() => {
      this._boundsTimer = null;
      if (this._onBounds && this.lastBounds) this._onBounds(this.lastBounds);
    }, 600);
  }


  setVisible(visible) {
    this._wantedVisible = Boolean(visible);
    if (!this.win || this.win.isDestroyed()) return Boolean(visible);
    if (visible) {
      if (this.win.isMinimized?.()) this.win.restore();
      this.win.showInactive();
      if (this.passThrough) this._startHoverWatch();
      this.send("overlay:hover", this.hovered);
    } else {
      this.win.hide();
      this._stopHoverWatch();
      this.hovered = false;
      this._applyInteractivity();
    }
    return Boolean(visible);
  }

  getBounds() {
    if (!this.win || this.win.isDestroyed()) return null;
    try {
      return this.win.getBounds();
    } catch {
      return null;
    }
  }

  focus() {
    if (!this.win || this.win.isDestroyed()) return false;
    this.win.focus();
    return true;
  }

  send(channel, payload) {
    if (!this.win || this.win.isDestroyed()) return;
    try {
      this.win.webContents.send(channel, payload);
    } catch (err) {
      this.logger?.warn?.(`[overlay] 推送失败：${err.message}`);
    }
  }

  isDestroyed() {
    return !this.win || this.win.isDestroyed();
  }

  destroy() {
    this.endDrag();
    this._stopHoverWatch();
    if (this._boundsTimer) {
      clearTimeout(this._boundsTimer);
      this._boundsTimer = null;
    }
    if (this._unhook) {
      this._unhook();
      this._unhook = null;
    }
    if (this._onBounds && this.lastBounds) {
      try {
        this._onBounds(this.lastBounds);
      } catch {
      }
    }
    if (!this.isDestroyed()) this.win.destroy();
  }
}

module.exports = { OverlayWindow, TOOLBAR_HEIGHT };
