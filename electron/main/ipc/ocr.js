"use strict";



const { decodeDataUrl, toBuffer } = require("./util.js");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

function registerOcrIpc(ipcMain, deps) {
  const { ocrEngine, store, logger } = deps;

  ipcMain.handle("ocr:set-region", async (_evt, { groupKey = "default", region } = {}) => {
    store.set(groupKey, { ocrRegion: region || null });
    return true;
  });

  ipcMain.handle("ocr:snapshot", async (_evt, payload = {}) => {
    if (!ocrEngine) return { ok: false, reason: "engine-missing" };

    const png = toBuffer(payload.bytes) || decodeDataUrl(payload.dataUrl);
    if (!png) return { ok: false, reason: "no-frame" };

    try {
      return await ocrEngine.run({
        reason: payload.reason || "manual",
        png,
        lang: payload.lang,
        format: payload.format || "",
        pixelCount: Number(payload.pixelCount) || 0,
      });
    } catch (err) {
      logger?.error?.(`[ocr] 调用失败：${err.message}`);
      return { ok: false, reason: err.message };
    }
  });

  ipcMain.handle("ocr:languages", async () => {
    const impl = ocrEngine && ocrEngine.ocr;
    if (!impl || typeof impl.listLanguages !== "function") return [];
    try {
      return await impl.listLanguages();
    } catch {
      return [];
    }
  });

  ipcMain.handle("ocr:lang:packs", async () => {
    const impl = ocrEngine && ocrEngine.ocr;
    if (!impl || typeof impl.packStatus !== "function") return { installed: [], packs: [] };
    try {
      return await impl.packStatus();
    } catch (err) {
      logger?.warn?.(`[ocr] 语言包列表失败：${err.message}`);
      return { installed: [], packs: [] };
    }
  });

  ipcMain.handle("ocr:lang:install", async (_evt, tag) => {
    const safe = String(tag || "").replace(/[^A-Za-z-]/g, "");
    if (!safe) return { ok: false, reason: "bad-tag" };
    if (process.platform !== "win32") return { ok: false, reason: "unsupported" };

    const capability = `Language.OCR~~~${safe}~0.0.1.0`;
    const stamp = `${Date.now()}-${process.pid}`;
    const tmp = path.join(os.tmpdir(), `mgs-ocr-install-${safe}-${stamp}.ps1`);
    const logFile = path.join(os.tmpdir(), `mgs-ocr-install-${safe}.log`);
    const script = [
      "$ErrorActionPreference = 'Continue'",
      "chcp 65001 > $null",
      "$Host.UI.RawUI.WindowTitle = 'MyGameScreenStudio · OCR 语言包'",
      `Start-Transcript -Path '${logFile.replace(/'/g, "''")}' -Force | Out-Null`,
      `Write-Host "正在安装 OCR 语言包：${safe}"`,
      "Write-Host '这一步需要联网，可能要几分钟，请保持窗口打开。'",
      `$cap = Get-WindowsCapability -Online -Name '${capability}' -ErrorAction SilentlyContinue`,
      "if ($cap -and $cap.State -eq 'Installed') {",
      "  Write-Host '该语言包已经安装过了，无需重复安装。'",
      "} else {",
      `  Add-WindowsCapability -Online -Name '${capability}' | Out-Host`,
      "}",
      `$after = Get-WindowsCapability -Online -Name '${capability}' -ErrorAction SilentlyContinue`,
      "if ($after) { Write-Host ('当前状态：' + $after.State) }",
      "Stop-Transcript | Out-Null",
      "Read-Host '按回车关闭此窗口'",
    ].join("\r\n");
    try {
      fs.writeFileSync(tmp, "\uFEFF" + script, "utf8");
    } catch (err) {
      return { ok: false, reason: err.message };
    }

    const cmd = `Start-Process powershell.exe -Verb RunAs -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','${tmp.replace(/'/g, "''")}'`;
    const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", cmd], {
      windowsHide: true,
      stdio: "ignore",
    });

    const outcome = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ started: true, timedOut: true }), 1500);
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve(code === 0 ? { started: true } : { started: false, code });
      });
      child.on("error", (err) => {
        clearTimeout(timer);
        logger?.warn?.(`[ocr] 语言包安装程序启动失败：${err.message}`);
        resolve({ started: false, reason: err.message });
      });
    });

    const cleanup = () => {
      try {
        fs.unlinkSync(tmp);
      } catch {
      }
    };
    if (!child.exitCode && !child.killed) setTimeout(cleanup, 60000);
    else cleanup();

    if (!outcome.started) {
      return {
        ok: false,
        reason: "elevation-cancelled",
        hint: "没能弹出管理员授权窗口（可能被取消了）。可以右键用管理员身份运行软件再试，或到「设置 → 时间和语言 → 语言」里手动添加。",
        capability,
      };
    }
    return { ok: true, started: true, capability, log: logFile };
  });

  ipcMain.handle("ocr:lang:log", async (_evt, tag) => {
    const safe = String(tag || "").replace(/[^A-Za-z-]/g, "");
    if (!safe) return { ok: false, reason: "bad-tag" };
    const logFile = path.join(os.tmpdir(), `mgs-ocr-install-${safe}.log`);
    try {
      if (!fs.existsSync(logFile)) return { ok: true, text: "" };
      const text = fs.readFileSync(logFile, "utf8");
      return { ok: true, text: text.slice(-2000) };
    } catch (err) {
      return { ok: false, reason: err.message };
    }
  });
}

module.exports = { registerOcrIpc };
