"use strict";



const fs = require("fs");
const path = require("path");
const { desktopCapturer } = require("electron");
const { decodeDataUrl } = require("./util.js");

const THUMB_SIZE = { width: 320, height: 180 };

function toBuffer(value) {
  if (!value) return null;
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (Array.isArray(value)) return Buffer.from(value);
  return null;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const ms = String(d.getMilliseconds()).padStart(3, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${ms}`;
}

function uniquePath(dir, base, ext) {
  let file = path.join(dir, `${base}.${ext}`);
  for (let n = 2; fs.existsSync(file); n += 1) file = path.join(dir, `${base}-${n}.${ext}`);
  return file;
}

function toEntry(source) {
  return {
    id: source.id,
    displayId: source.display_id || "",
    title: source.name,
    thumbnail: source.thumbnail && !source.thumbnail.isEmpty() ? source.thumbnail.toDataURL() : null,
    icon: source.appIcon && !source.appIcon.isEmpty() ? source.appIcon.toDataURL() : null,
  };
}

async function listDesktopSources() {
  const sources = await desktopCapturer.getSources({
    types: ["window", "screen"],
    thumbnailSize: THUMB_SIZE,
    fetchWindowIcons: true,
  });

  return {
    windows: sources.filter((s) => s.id.startsWith("window:")).map(toEntry),
    screens: sources.filter((s) => s.id.startsWith("screen:")).map(toEntry),
  };
}

function registerCaptureIpc(ipcMain, deps) {
  const { sourceManager, screenshots, logger, perf } = deps;

  ipcMain.handle("perf:summary", async () => {
    try {
      return perf ? perf.summary() : {};
    } catch {
      return {};
    }
  });

  ipcMain.handle("capture:list-sources", async () => {
    try {
      return await listDesktopSources();
    } catch (err) {
      logger?.error?.(`[capture] 枚举失败：${err.message}`);
      return { windows: [], screens: [], error: err.message };
    }
  });

  ipcMain.handle("capture:start", async (_evt, source) => {
    try {
      const status = sourceManager.start(source);
      deps.onCaptureStart?.(source);
      return status;
    } catch (err) {
      logger?.error?.(`[capture] 启动失败：${err.message}`);
      return { ok: false, reason: err.message };
    }
  });

  ipcMain.handle("capture:stop", async () => {
    const status = sourceManager.stop();
    try {
      deps.onCaptureStop?.();
    } catch (err) {
      logger?.warn?.(`[capture] 停止后清理投屏失败：${err.message}`);
    }
    return status;
  });

  ipcMain.handle("capture:status", async () => sourceManager.status());

  ipcMain.handle("screenshot:save", async (_evt, payload = {}) => {
    const png = toBuffer(payload.bytes) || decodeDataUrl(payload.dataUrl);
    if (!png) return { ok: false, reason: "no-frame" };
    return screenshots.save(png, { enhance: Boolean(payload.enhance) });
  });

  ipcMain.handle("capture:health", async (_evt, health = {}) => {
    try {
      sourceManager.updateHealth(health);
    } catch (err) {
      logger?.warn?.(`[capture] 健康度上报失败：${err.message}`);
    }
    return true;
  });

  ipcMain.handle("recording:save", async (_evt, payload = {}) => {
    const bytes = toBuffer(payload.buffer);
    if (!bytes || bytes.length === 0) return { ok: false, reason: "empty-recording" };

    const mime = String(payload.mime || "video/webm");
    const ext = mime.includes("mp4") ? "mp4" : "webm";
    const dir = deps.storage ? deps.storage.current().recordDir : path.join(deps.userData || process.cwd(), "recordings");

    try {
      await fs.promises.mkdir(dir, { recursive: true });
      const file = uniquePath(dir, `clip-${stamp()}`, ext);
      await fs.promises.writeFile(file, bytes);
      const size = (await fs.promises.stat(file)).size;
      if (size !== bytes.length) return { ok: false, reason: "write-truncated" };
      return { ok: true, path: file, bytes: size };
    } catch (err) {
      logger?.error?.(`[recording] 写入失败：${err.message}`);
      return { ok: false, reason: err.message };
    }
  });
}

module.exports = { registerCaptureIpc, listDesktopSources };
