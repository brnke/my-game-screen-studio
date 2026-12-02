"use strict";



const path = require("path");
const { Tray, Menu, nativeImage, app } = require("electron");

const PRODUCT_NAME = "MyGameScreenStudio";

const FALLBACK_ICON_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAHElEQVR42mNgGDTAp/vrf1LwqAGjBgxXAwYMAABwiJJATps6swAAAABJRU5ErkJggg==";

function resolveIcon(customPath) {
  const candidates = [
    customPath,
    path.join(__dirname, "../../branding/tray.png"),
    path.join(__dirname, "../../branding/icon.png"),
    path.join(__dirname, "../../assets/icons/tray.png"),
    path.join(__dirname, "../../assets/icons/tray.ico"),
    path.join(__dirname, "../../assets/icons/icon.png"),
    path.join(__dirname, "../../assets/icons/icon.ico"),
  ].filter(Boolean);

  for (const file of candidates) {
    try {
      const img = nativeImage.createFromPath(file);
      if (!img.isEmpty()) return img;
    } catch {
    }
  }
  return nativeImage.createFromBuffer(Buffer.from(FALLBACK_ICON_PNG, "base64"));
}

function safeWindow(win) {
  if (!win || win.isDestroyed()) return null;
  return win;
}


function createTray(win, options = {}) {
  const { onAction, onShow, onQuit, onOverlayToggle, onOverlayReset, onGlossary, onTranslator, onTranslatorPassThrough, logger } = options;

  const tray = new Tray(resolveIcon(options.iconPath));
  tray.setToolTip(PRODUCT_NAME);

  const showWindow = () => {
    if (typeof onShow === "function") {
      try {
        onShow();
        return;
      } catch (err) {
        logger?.error?.(`[tray] onShow 失败：${err.message}`);
      }
    }
    const target = safeWindow(win);
    if (!target) return;
    if (target.isMinimized()) target.restore();
    target.show();
    target.focus();
  };

  const fire = (action) => {
    if (typeof onAction !== "function") return;
    try {
      onAction(action);
    } catch (err) {
      logger?.error?.(`[tray] 动作 ${action} 失败：${err.message}`);
    }
  };

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "显示主窗口", click: showWindow },
      { type: "separator" },
      {
        label: "开关字幕窗",
        click: () => (onOverlayToggle ? onOverlayToggle() : fire("overlayToggle")),
      },
      {
        label: "开关翻译器小窗",
        click: () => (onTranslator ? onTranslator() : fire("translatorToggle")),
      },
      {
        label: "查单词（字幕窗）", click: () => fire("overlayDict") },
      {
        label: "翻译器：切换鼠标穿透",
        click: () => (onTranslatorPassThrough ? onTranslatorPassThrough() : fire("translatorPassThrough")),
      },
      {
        label: "重置字幕窗位置",
        click: () => {
          try {
            if (typeof onOverlayReset === "function") onOverlayReset();
          } catch (err) {
            logger?.error?.(`[tray] 重置字幕窗失败：${err.message}`);
          }
        },
      },
      { label: "打开术语表", click: () => (onGlossary ? onGlossary() : fire("openGlossary")) },
      { label: "打开台词历史", click: () => fire("openHistory") },
      { label: "OCR 快照", click: () => fire("ocrSnapshot") },
      { type: "separator" },
      {
        label: "退出",
        click: () => {
          try {
            if (typeof onQuit === "function") onQuit();
            else app.quit();
          } catch (err) {
            logger?.error?.(`[tray] 退出失败：${err.message}`);
            app.quit();
          }
        },
      },
    ])
  );

  tray.on("click", showWindow);
  tray.on("double-click", showWindow);

  return tray;
}

module.exports = { createTray, PRODUCT_NAME };
