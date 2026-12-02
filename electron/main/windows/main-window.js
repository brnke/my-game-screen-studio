"use strict";

const { BrowserWindow, screen } = require("electron");
const path = require("path");


function createMainWindow({ logger } = {}) {
  let width = 1280;
  let height = 820;
  try {
    const area = screen.getPrimaryDisplay().workAreaSize;
    width = Math.max(1024, Math.min(width, area.width));
    height = Math.max(640, Math.min(height, area.height));
  } catch {
  }

  const win = new BrowserWindow({
    width,
    height,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    icon: path.join(__dirname, "../../../branding/icon.png"),
    backgroundColor: "#111418",
    title: "MyGameScreenStudio",
    webPreferences: {
      preload: path.join(__dirname, "../../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const distIndex = path.join(__dirname, "../../renderer/dist/index.html");

  win.once("ready-to-show", () => win.show());

  win.webContents.on("did-fail-load", (_e, code, desc, url) => {
    logger?.error?.(`[window] 渲染层加载失败 ${code} ${desc} ${url}`);
  });
  let reloadedOnce = false;
  win.webContents.on("render-process-gone", (_e, details) => {
    logger?.error?.(`[window] 渲染进程退出：${JSON.stringify(details)}`);
    const reason = details && details.reason;
    if (reason && reason !== "clean-exit" && !reloadedOnce) {
      reloadedOnce = true;
      setTimeout(() => {
        try {
          if (!win.isDestroyed()) win.reload();
        } catch {
        }
      }, 600);
    }
  });

  const loading = devUrl ? win.loadURL(devUrl) : win.loadFile(distIndex);
  loading.catch((err) => {
    logger?.error?.(`[window] 加载失败：${err.message}（是否忘了 npm run build？）`);
    const html =
      "<body style=\"margin:0;height:100vh;display:flex;align-items:center;justify-content:center;" +
      "background:#15181d;color:#cfd6df;font-family:'Microsoft YaHei',sans-serif;text-align:center\">" +
      "<div><h2>渲染层尚未构建</h2><p>请先在项目根目录执行 <code>npm run build</code>（或 <code>npm run dev</code>）。</p>" +
      `<p style="color:#7d8795;font-size:12px">${String(err.message || "").replace(/</g, "&lt;")}</p></div></body>`;
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => {});
  });

  return win;
}

module.exports = { createMainWindow };
