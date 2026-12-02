"use strict";



const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { app, ipcMain, Menu, clipboard, screen, shell, dialog, session, desktopCapturer } = require("electron");

const { createLogger } = require("./logger.js");
const { PerfRecorder } = require("./perf.js");
const { Store } = require("./store.js");
const { StoragePaths } = require("./storage.js");
const { registerStorageIpc } = require("./ipc/storage.js");
const { KeyboardHook, parseAccelerator } = require("./keyboard-hook.js");
const { KeyboardFallback } = require("./keyboard-fallback.js");
const { createTray } = require("./tray.js");
const { ExtensionHost } = require("./extensions.js");
const { OverlayWindow } = require("./windows/overlay-window.js");
const { ProjectorWindow } = require("./windows/projector-window.js");
const { TranslatorWindow } = require("./windows/translator-window.js");
const { SelectorWindow } = require("./windows/selector-window.js");
const { OverlayMenuWindow } = require("./windows/overlay-menu-window.js");
const { GlossaryWindow } = require("./windows/glossary-window.js");
const { buildMenu, setMainWindow } = require("./app-menu.js");
const { createMainWindow } = require("./windows/main-window.js");
const { runPreflight } = require("./preflight-check.js");

const { SourceManager } = require("./capture/source-manager.js");
const { OcrEngine } = require("./assistant/ocr-engine.js");
const { TranslationService } = require("./assistant/translate/index.js");
const { PreTranslationStore } = require("./assistant/pretrans.js");
const { LineHistory } = require("./assistant/line-history.js");
const { ScreenshotCg } = require("./assistant/screenshot-cg.js");
const { OverlayChannel } = require("./assistant/overlay-channel.js");
const { foregroundProcess, listWindowed } = require("./vn-engines.js");
const { ClipboardHistory } = require("./clipboard-history.js");
const { DictionaryService } = require("./assistant/dictionary.js");

const { registerCaptureIpc } = require("./ipc/capture.js");
const { registerOcrIpc } = require("./ipc/ocr.js");
const { registerTranslateIpc } = require("./ipc/translate.js");
const { registerHistoryIpc } = require("./ipc/history.js");
const { registerSettingsIpc } = require("./ipc/settings.js");
const { registerDictIpc } = require("./ipc/dict.js");

const { SOURCE_TYPE, HOTKEY_DEFAULTS } = require("../../shared/constants.js");

const ACTIVE_GROUP = "default";
const APP_ID = "com.megame.screenstudio";



if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  bootstrap();
}

function bootstrap() {
  const userData = app.getPath("userData");
let clipboardHistory = null;
let pendingDisplaySource = "";

function pickDisplaySource(sources) {
  if (!sources || !sources.length) return null;
  const want = String(pendingDisplaySource || "");
  const hit = sources.find((one) => one.id === want);
  if (hit) return hit;
  const screenFirst = sources.find((one) => String(one.id).startsWith("screen:"));
  return screenFirst || sources[0];
}

function installDisplayMediaHandler() {
  try {
    if (!session || typeof session.defaultSession?.setDisplayMediaRequestHandler !== "function") return;
    session.defaultSession.setDisplayMediaRequestHandler(
      async (_request, callback) => {
        try {
          const sources = await desktopCapturer.getSources({ types: ["screen", "window"], fetchWindowIcons: false });
          const picked = pickDisplaySource(sources);
          if (!picked) return callback({});
          callback({ video: picked });
        } catch {
          callback({});
        }
      },
      { useSystemPicker: false },
    );
  } catch (err) {
    logger?.warn?.(`[capture] 无光标捕获不可用：${err && err.message ? err.message : err}`);
  }
}


  const logger = createLogger(path.join(userData, "logs"));
  const perf = new PerfRecorder();
  const store = new Store(path.join(userData, "config.json"), { logger });
  const storage = new StoragePaths({ store, userData, logger });
  storage.ensure();

  const legacyHistory = path.join(userData, "line-history.json");
  const historyFile = storage.historyFile();
  if (legacyHistory !== historyFile && fs.existsSync(legacyHistory) && !fs.existsSync(historyFile)) {
    try {
      fs.mkdirSync(path.dirname(historyFile), { recursive: true });
      fs.renameSync(legacyHistory, historyFile);
    } catch (err) {
      logger.warn(`[storage] 台词历史迁移失败，继续用旧文件：${err.message}`);
    }
  }

  const history = new LineHistory(fs.existsSync(historyFile) ? historyFile : legacyHistory, { logger });
  const screenshots = new ScreenshotCg(storage.current().screenshotDir, { logger });
  const overlay = new OverlayChannel();
  const sourceManager = new SourceManager();

  const extensions = new ExtensionHost({
    logger,
    root: path.join(userData, "extensions"),
    seedDir: path.join(__dirname, "../../extras/examples"),
    services: () => ({
      translation,
      dictionary,
      history,
      glossary: translation ? translation.glossary : null,
      clipboard,
      documentsDir: app.getPath("documents"),
      process: {
        foreground: () => global.__mgsForeground || { name: "", title: "", path: "", pid: 0 },
        listWindowed: () => listWindowed(),
      },
      capture: {
        autoTarget: (opts) => sendToRenderer("capture:auto-target", opts || {}),
      },
      enqueueTranslate: (job) => enqueueTranslate(job || {}),
      overlayPush: (entry) => overlay.push(entry || {}),
      translatorPush: (entry) => pushTranslator(entry || {}),
      textReceived: (text, opts) => handleHookText(text, opts && opts.source),
    }),
  });
  extensions.onNotify = (entry, message) => {
    sendToRenderer("ext:notify", { pluginId: entry.id, plugin: entry.name, message });
  };

  let mainWindow = null;
  let tray = null;
  let overlayWindow = null;
  let projectorWindow = null;
  let translatorWindow = null;
  let selectorWindow = new SelectorWindow({ logger });
  let overlayMenuWindow = null;
let glossaryWindow = null;
let glossaryLoadHooked = false;
  let ocrEngine = null;
  let translation = null;
  let dictionary = null;
  let pretrans = null;
  let translateBusy = false;
let translateRunning = false;
let translatePending = null;
let latestOcrText = "";
  let hook = null;
  let fallback = null;
  let quitting = false;


  function sendToRenderer(channel, payload) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const wc = mainWindow.webContents;
    if (!wc || wc.isDestroyed()) return;
    try {
      wc.send(channel, payload);
    } catch (err) {
      logger.warn(`[ipc] 发送 ${channel} 失败：${err.message}`);
    }
  }

  function ensureWindow() {
    if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;

    mainWindow = createMainWindow({ logger });
    mainWindow.on("close", (event) => {
      if (!quitting) {
        event.preventDefault();
        mainWindow.hide();
      }
    });
    mainWindow.on("closed", () => {
      mainWindow = null;
    });
    return mainWindow;
  }

  function showWindow() {
    const win = ensureWindow();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }


  async function runHotkey(action) {
    switch (action) {
      case "overlayToggle":
        toggleOverlayVisible();
        return;

      case "openGlossary":
        focusGlossary();
        return;

      case "translatorPassThrough": {
        const on = Boolean(translatorWindow && !translatorWindow.isDestroyed() && translatorWindow.passThrough);
        setTranslatorPassThrough(!on);
        return;
      }
      case "translatorToggle":
        if (translatorStatus().open) closeTranslator();
        else openTranslator();
        return;

      case "overlayDict": {
        if (!overlay.snapshot().visible) toggleOverlayVisible();
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.setVisible(true);
          overlayWindow.focus();
          overlayWindow.send("overlay:open-dict");
        }
        return;
      }

      case "ocrSnapshot":
      case "screenshotCg":
      case "historyToggle":
      case "openHistory":
      case "forceTranslate":
        sendToRenderer("hotkey:action", { action });
        return;

      default:
        logger.warn(`[hotkey] 未定义的动作：${action}`);
    }
  }

  function buildHandlers(actions) {
    const handlers = {};
    for (const action of actions) {
      handlers[action] = () =>
        Promise.resolve(runHotkey(action)).catch((err) => {
          logger.error(`[hotkey] ${action} 执行失败：${err && err.stack ? err.stack : err}`);
        });
    }
    return handlers;
  }


  function applyHotkeys() {
    const stored = store.get(ACTIVE_GROUP).hotkeys || {};
    const accelerators = { ...HOTKEY_DEFAULTS, ...stored };
    const handlers = buildHandlers(Object.keys(accelerators));

    if (hook.register(accelerators, handlers)) {
      fallback.unregister();
      const status = hook.getStatus();
      logger.info(`[hotkey] 低级钩子就绪：${status.actions.length} 个热键`);
      if (status.errors.length > 0) {
        logger.warn(`[hotkey] 已忽略：${status.errors.map((e) => `${e.action}(${e.code})`).join(", ")}`);
      }
      return true;
    }

    const status = hook.getStatus();
    const failure = status.failure || {};
    logger.warn(`[hotkey] 低级钩子不可用（${failure.code || "UNKNOWN"}）：${failure.message || ""}`);

    const count = fallback.register(accelerators, (action) => {
      const result = hook.dispatch(action, { source: "globalShortcut" });
      if (result.ok) return;
      if (result.reason === "unknown-action") return runHotkey(action);
    });

    if (count === 0) {
      logger.error("[hotkey] globalShortcut 也未能注册，热键不可用，请到设置页检查冲突");
    } else {
      logger.info(`[hotkey] 已回退 globalShortcut：${count} 个热键`);
    }
    return false;
  }


  function clipboardAutoEnabled() {
    const cfg = store.get(ACTIVE_GROUP) || {};
    return !(cfg.clipboard && cfg.clipboard.auto === false);
  }

  function rememberClipboard(text, source) {
    const clean = String(text == null ? "" : text).trim();
    if (!clean || !clipboardHistory) return null;
    const item = clipboardHistory.add(clean, { source });
    if (item) broadcastClip();
    return item;
  }

  function pushToClipboard(text, source = "ocr") {
    const clean = String(text == null ? "" : text).trim();
    if (!clean) return null;
    if (clipboardAutoEnabled()) {
      try {
        clipboard.writeText(clean);
      } catch (err) {
        logger?.warn?.("[clip] 写入系统剪贴板失败：" + (err && err.message ? err.message : err));
      }
    }
    return rememberClipboard(clean, source);
  }

  function clipboardConfig() {
    const cfg = store.get(ACTIVE_GROUP) || {};
    return cfg.clipboard || {};
  }

  function clipStatePayload() {
    return {
      auto: clipboardAutoEnabled(),
      autoTranslate: clipboardConfig().autoTranslate !== false,
      items: clipboardHistory ? clipboardHistory.list(120) : [],
      total: clipboardHistory ? clipboardHistory.items.length : 0,
    };
  }

  function broadcastClip() {
    const payload = clipStatePayload();
    for (const win of [mainWindow, overlayWindow, translatorWindow]) {
      if (!win || (typeof win.isDestroyed === "function" && win.isDestroyed())) continue;
      try {
        if (win.webContents && typeof win.webContents.send === "function") win.webContents.send("clip:state", payload);
        else if (typeof win.send === "function") win.send("clip:state", payload);
      } catch {
      }
    }
  }

  async function handleOcrResult(result) {
    sendToRenderer("ocr:result", result);

    const text = (result.originalText || "").trim();
    if (!text) return;
    if (result.duplicated) return;
    if (result.quality && result.quality.shouldTranslate === false) return;

    const entry = history.add({
      groupKey: ACTIVE_GROUP,
      sourceType: result.sourceType,
      originalText: text,
      qualityScore: result.quality ? result.quality.score : null,
      reason: result.reason,
      timestamp: result.timestamp || Date.now(),
    });
    pushToClipboard(text, "ocr");
    sendToRenderer("history:record", entry);
    overlay.push({ text, translatedText: "", entryId: entry.id });
    pushTranslator({ text, translatedText: "", entryId: entry.id, phase: "source" });

    if (!translateAutoEnabled()) {
      overlay.push({ text, translatedText: "", entryId: entry.id, translateSkipped: true });
      pushTranslator({ text, translatedText: "", entryId: entry.id, phase: "skipped" });
      return;
    }

    enqueueTranslate({ text, entryId: entry.id, quality: result.quality });
  }

  function enqueueTranslate(job) {
    latestOcrText = job.text;
    translatePending = job;
    if (translateRunning) return;
    translateRunning = true;
    drainTranslate()
      .catch((err) => logger.error(`[translate] 队列异常：${err && err.message ? err.message : err}`))
      .finally(() => {
        translateRunning = false;
        if (translatePending) enqueueTranslate(translatePending);
      });
  }

  async function drainTranslate() {
    while (translatePending) {
      const job = translatePending;
      translatePending = null;
      await translateOne(job);
    }
  }

  async function translateOne(job) {
    const { text, entryId, quality } = job;
    const stillLatest = () => text === latestOcrText;

    let translated = null;
    try {
      translated = await translation.translate({ text, groupKey: ACTIVE_GROUP, quality });
    } catch (err) {
      logger.error(`[translate] 失败：${err && err.stack ? err.stack : err}`);
      return;
    }

    if (stillLatest() && isRetryableTranslateError(translated)) {
      logger.warn(`[translate] 首次失败（${translated.error || translated.reason || "unknown"}），强制重试一次`);
      try {
        const retry = await translation.translate({
          text,
          groupKey: ACTIVE_GROUP,
          force: true,
          useCache: false,
        });
        if (retry && retry.ok && retry.translatedText) translated = retry;
      } catch (err) {
        logger.warn(`[translate] 重试也失败：${err && err.message ? err.message : err}`);
      }
    }

    if (!translated || !translated.ok || !translated.translatedText) {
      if (translated && !translated.ok) {
        sendToRenderer("translate:result", { ok: false, ...translated, originalText: text, entryId });
      }
      if (stillLatest() && (!translated || !translated.skipped)) {
        overlay.push({ text, translatedText: "", entryId, translateFailed: true });
        pushTranslator({ text, translatedText: "", entryId, phase: "failed" });
      }
      return;
    }

    history.updateTranslation(entryId, translated.translatedText);
    if (!stillLatest()) return;
    overlay.push({ text, translatedText: translated.translatedText, entryId });
    pushTranslator({ text, translatedText: translated.translatedText, entryId, phase: "translated" });
    sendToRenderer("translate:result", { ...translated, entryId, originalText: text });
  }

  function buildAssistant() {
    pretrans = new PreTranslationStore({
      logger,
      file: storage.pretransFile(),
      threshold: (store.get().translate || {}).pretrans?.threshold ?? 100,
    });
    pretrans.load();
    translation = new TranslationService({ store, perf, logger, pretrans });
    dictionary = new DictionaryService({ store, translate: translation, logger });
    ocrEngine = new OcrEngine({
      sourceType: SOURCE_TYPE.WINDOW,
      perf,
      store,
      logger,
      onResult: (result) => {
        handleOcrResult(result).catch((err) => logger.error(`[ocr] 结果处理失败：${err && err.stack ? err.stack : err}`));
      },
    });

    const impl = ocrEngine.ocr;
    if (impl && typeof impl.warmup === "function") {
      const lang = (store.get().ocr || {}).lang || "ja";
      impl
        .warmup(lang)
        .then((ok) => logger.info(`[ocr] 预热${ok ? "完成" : "失败（首次识别会走慢路径）"}`))
        .catch(() => {});
    }
  }


  function describeSource() {
    const status = sourceManager.status() || {};
    const current = status.current || null;
    return {
      ...status,
      sourceType: (current && current.type) || SOURCE_TYPE.WINDOW,
      caps: status.caps || null,
    };
  }

  async function listOcrLanguages() {
    const impl = ocrEngine && ocrEngine.ocr;
    if (!impl) return [];
    try {
      if (typeof impl.listLanguages === "function") return await impl.listLanguages();
      if (typeof impl.listOcrLanguages === "function") return await impl.listOcrLanguages();
      if (typeof impl.detectLanguages === "function") return await impl.detectLanguages();
    } catch (err) {
      logger.warn(`[preflight] 语言包检测失败：${err.message}`);
    }
    return [];
  }


  function buildPreflightFacade() {
    return {
      runPreflight: () =>
        runPreflight({
          sourceManager: { status: describeSource },
          windowsOcr: { listOcrLanguages },
          store,
        }),
    };
  }


  function projectorMode() {
    if (projectorWindow && !projectorWindow.isDestroyed()) return projectorWindow.mode;
    return (store.get(ACTIVE_GROUP).projector || {}).mode || "window";
  }

  function openProjector(sourceId, sourceType) {
    const mode = projectorMode();
    if (!sourceId) {
      const current = sourceManager.status() || {};
      if (current.sourceId) {
        sourceId = current.sourceId;
        sourceType = current.sourceType || "window";
      }
    }

    if (projectorWindow && !projectorWindow.isDestroyed()) {
      if (sourceId) projectorWindow.setSource(sourceId, sourceType);
      projectorWindow.show();
      return { ok: true, mode: projectorWindow.mode, sourceId: sourceId || null };
    }

    projectorWindow = new ProjectorWindow({ logger, sourceId: sourceId || null, sourceType: sourceType || "window", mode });
    projectorWindow.win?.once("closed", () => {
      projectorWindow = null;
      sendToRenderer("projector:closed", {});
    });
    logger.info(`[projector] 打开投屏窗口（${mode}）`);
    return { ok: true, mode, sourceId: sourceId || null };
  }

  function closeProjector() {
    if (projectorWindow && !projectorWindow.isDestroyed()) projectorWindow.destroy();
    projectorWindow = null;
    return { ok: true };
  }

  function setProjectorMode(mode) {
    const want = mode === "fullscreen" ? "fullscreen" : "window";
    const open = Boolean(projectorWindow && !projectorWindow.isDestroyed());
    const applied = open ? projectorWindow.setMode(want) : want;
    const cfg = store.get(ACTIVE_GROUP).projector || {};
    store.set(ACTIVE_GROUP, { projector: { ...cfg, mode: applied } });
    return { ok: true, mode: applied, open };
  }

  function showProjectorMenu() {
    const mode = projectorMode();
    const open = Boolean(projectorWindow && !projectorWindow.isDestroyed());
    const menu = Menu.buildFromTemplate([
      { label: "投屏窗口", enabled: false },
      { label: "全屏", type: "radio", checked: mode === "fullscreen", click: () => setProjectorMode("fullscreen") },
      { label: "窗口化", type: "radio", checked: mode === "window", click: () => setProjectorMode("window") },
      { type: "separator" },
      { label: open ? "关闭投屏" : "打开投屏", click: () => (open ? closeProjector() : openProjector()) },
    ]);
    menu.popup({ window: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined });
  }


  function translatorConfig() {
    return store.get(ACTIVE_GROUP).translator || {};
  }

  function saveTranslatorBounds(bounds) {
    store.set(ACTIVE_GROUP, { translator: { ...translatorConfig(), bounds } });
  }


  function openTranslator() {
    const cfg = translatorConfig();
    if (translatorWindow && !translatorWindow.isDestroyed()) {
      translatorWindow.setStyle({ fontSize: cfg.fontSize, opacity: cfg.opacity, textColor: cfg.textColor, layout: cfg.layout });
      translatorWindow.setAlwaysOnTop(cfg.alwaysOnTop !== false);
      translatorWindow.show();
      return { ok: true, open: true, alwaysOnTop: translatorWindow.alwaysOnTop };
    }

    translatorWindow = new TranslatorWindow({
      logger,
      bounds: cfg.bounds || null,
      alwaysOnTop: cfg.alwaysOnTop !== false,
      fontSize: cfg.fontSize || 20,
      opacity: cfg.opacity || 0.92,
      layout: cfg.layout === "luna" ? "luna" : "bar",
      textColor: cfg.textColor,
      onBounds: saveTranslatorBounds,
    });
    translatorWindow.win?.once("closed", () => {
      translatorWindow = null;
    });
    logger.info(`[translator] 打开翻译器窗口（置顶=${cfg.alwaysOnTop !== false}）`);
    return { ok: true, open: true, alwaysOnTop: cfg.alwaysOnTop !== false };
  }

  function closeTranslator() {
    if (translatorWindow && !translatorWindow.isDestroyed()) translatorWindow.destroy();
    translatorWindow = null;
    return { ok: true, open: false };
  }

  function openGlossaryWindow() {
    const cfg = store.get(ACTIVE_GROUP).glossaryWindow || {};
    if (glossaryWindow && !glossaryWindow.isDestroyed()) {
      glossaryWindow.show();
      glossaryWindow.refresh(ACTIVE_GROUP);
      return { ok: true, open: true };
    }
    glossaryWindow = new GlossaryWindow({
      logger,
      bounds: cfg.bounds || null,
      groupKey: ACTIVE_GROUP,
      onBounds: (bounds) => store.set(ACTIVE_GROUP, {
        glossaryWindow: { ...(store.get(ACTIVE_GROUP).glossaryWindow || {}), bounds },
      }),
    });
    glossaryWindow.win?.once("closed", () => {
      glossaryWindow = null;
    });
    logger.info("[glossary] 打开术语表窗口");
    return { ok: true, open: true };
  }

  function translatorStatus() {
    const cfg = translatorConfig();
    const open = Boolean(translatorWindow && !translatorWindow.isDestroyed());
    return {
      open,
      alwaysOnTop: open ? Boolean(translatorWindow.alwaysOnTop) : cfg.alwaysOnTop !== false,
      fontSize: open ? translatorWindow.fontSize : cfg.fontSize || 20,
      opacity: open ? translatorWindow.opacity : cfg.opacity || 0.92,
      textColor: open ? translatorWindow.textColor : cfg.textColor || "#ffffff",
      layout: open ? translatorWindow.layout : cfg.layout === "luna" ? "luna" : "bar",
      passThrough: open ? Boolean(translatorWindow.passThrough) : false,
    };
  }

  function setTranslatorPassThrough(value) {
    const on = Boolean(value);
    if (translatorWindow && !translatorWindow.isDestroyed()) translatorWindow.setPassThrough(on);
    store.set(ACTIVE_GROUP, { translator: { ...translatorConfig(), passThrough: on } });
    return { ok: true, passThrough: on };
  }


  function openSelector() {
    try {
      const res = selectorWindow.open();
      return res || { ok: false, reason: "no-display" };
    } catch (err) {
      logger.warn(`[selector] 打开选区覆盖窗失败：${err.message}`);
      return { ok: false, reason: err.message };
    }
  }

  function applySelectorRect(rect) {
    const resolved = selectorWindow.resolveRect(rect);
    if (!resolved) {
      logger.warn("[selector] 选区太小或跨屏，已忽略");
      return { ok: false, reason: "too-small" };
    }
    store.set(ACTIVE_GROUP, { ocrRegion: resolved.region });
    const wasVisible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized());
    sendToRenderer("ocr:region-set", resolved);
    if (!wasVisible) logger.info("[selector] 主界面不在前台，选区已存盘，不抢占焦点");
    logger.info(
      `[selector] 选区 → 显示器 ${resolved.displayId} ${(resolved.region.width * 100).toFixed(1)}%×${(
        resolved.region.height * 100
      ).toFixed(1)}%`
    );
    return { ok: true, ...resolved };
  }

  function setTranslatorOnTop(value) {
    const on = Boolean(value);
    store.set(ACTIVE_GROUP, { translator: { ...translatorConfig(), alwaysOnTop: on } });
    if (translatorWindow && !translatorWindow.isDestroyed()) translatorWindow.setAlwaysOnTop(on);
    return { ok: true, alwaysOnTop: on };
  }

  function setTranslatorStyle(patch = {}) {
    const cfg = translatorConfig();
    const clamp = (v, lo, hi, fallback) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
    };
    const next = {
      fontSize: clamp(patch.fontSize, 12, 48, cfg.fontSize || 20),
      opacity: clamp(patch.opacity, 0, 1, cfg.opacity || 0.92),
      layout: patch.layout === "luna" || patch.layout === "bar" ? patch.layout : cfg.layout === "luna" ? "luna" : "bar",
    };
    if (typeof patch.textColor === "string" && /^#[0-9a-fA-F]{6}$/.test(patch.textColor)) {
      next.textColor = patch.textColor;
    }
    store.set(ACTIVE_GROUP, { translator: { ...cfg, ...next } });
    const applied = translatorWindow && !translatorWindow.isDestroyed() ? translatorWindow.setStyle(next) : next;
    return { ok: true, ...next, ...(applied && typeof applied === "object" ? applied : {}) };
  }


  function handleHookText(raw, source) {
    const text = String(raw == null ? "" : raw).trim();
    if (!text) return { ok: false, reason: "empty" };
    const entry = history.add({
      groupKey: ACTIVE_GROUP,
      sourceType: source || "text",
      originalText: text,
      qualityScore: null,
      reason: "text",
      timestamp: Date.now(),
    });
    pushToClipboard(text, source || "text");
    sendToRenderer("history:record", entry);
    extensions.emit("text:received", { text, source: source || "text", raw, entryId: entry.id, timestamp: Date.now() });
    overlay.push({ text, translatedText: "", entryId: entry.id });
    pushTranslator({ text, translatedText: "", entryId: entry.id, phase: "source" });
    if (!translateAutoEnabled()) {
      overlay.push({ text, translatedText: "", entryId: entry.id, translateSkipped: true });
      pushTranslator({ text, translatedText: "", entryId: entry.id, phase: "skipped" });
      return { ok: true, entryId: entry.id, skipped: true };
    }
    enqueueTranslate({ text, entryId: entry.id, quality: null });
    return { ok: true, entryId: entry.id };
  }

  function pushTranslator(entry) {
    if (translatorWindow && !translatorWindow.isDestroyed()) translatorWindow.push(entry);
  }


  function translateAutoEnabled() {
    const cfg = store.get(ACTIVE_GROUP).translate || {};
    return cfg.auto !== false;
  }

  function translateStatePayload() {
    return { auto: translateAutoEnabled(), busy: translateBusy };
  }

  function broadcastTranslateState() {
    const payload = translateStatePayload();
    overlayWindow?.send("translate:state", payload);
    if (translatorWindow && !translatorWindow.isDestroyed()) translatorWindow.send("translate:state", payload);
    sendToRenderer("translate:state", payload);
    return payload;
  }

  function setTranslateAuto(value) {
    const auto = value !== false;
    const cfg = store.get(ACTIVE_GROUP).translate || {};
    if ((cfg.auto !== false) !== auto) store.set(ACTIVE_GROUP, { translate: { ...cfg, auto } });
    logger.info(`[translate] 自动翻译${auto ? "开启" : "关闭（只上原文）"}`);
    return broadcastTranslateState();
  }


  async function forceTranslate(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return { ok: false, error: "empty-text" };
    if (!translation) return { ok: false, error: "translator-unavailable" };
    if (translateBusy) return { ok: false, error: "busy" };
    translateBusy = true;
    broadcastTranslateState();
    const startedAt = Date.now();
    try {
      const result = await translation.translate({
        text,
        groupKey: ACTIVE_GROUP,
        force: true,
        useCache: false,
      });
      const elapsedMs = Date.now() - startedAt;
      if (!result || !result.ok || !result.translatedText) {
        overlay.push({ text, translatedText: "", translateFailed: true });
        pushTranslator({ text, translatedText: "", phase: "failed" });
        return { ok: false, ...(result || {}), text, elapsedMs };
      }
      const latest = history.query({ groupKey: ACTIVE_GROUP, limit: 60 }).find((r) => r.originalText === text);
      if (latest) history.updateTranslation(latest.id, result.translatedText);
      overlay.push({ text, translatedText: result.translatedText, entryId: latest ? latest.id : undefined });
      pushTranslator({
        text,
        translatedText: result.translatedText,
        entryId: latest ? latest.id : undefined,
        phase: "translated",
      });
      sendToRenderer("translate:result", { ...result, text, originalText: text, entryId: latest ? latest.id : undefined });
      logger.info(`[translate] 强制翻译完成（${elapsedMs}ms）`);
      return { ...result, text, elapsedMs };
    } catch (err) {
      logger.error(`[translate] 强制翻译失败：${err && err.stack ? err.stack : err}`);
      overlay.push({ text, translatedText: "", translateFailed: true });
      pushTranslator({ text, translatedText: "", phase: "failed" });
      return { ok: false, error: err.message, text };
    } finally {
      translateBusy = false;
      broadcastTranslateState();
    }
  }

  function isRetryableTranslateError(result) {
    if (!result || result.ok) return false;
    const raw = `${result.error || ""} ${result.reason || ""}`;
    if (/quota/i.test(raw)) return false;
    return /fetch|timeout|ETIMEDOUT|ECONN|429|411|rate/i.test(raw);
  }



  function themePayload() {
    const cfg = store.get(ACTIVE_GROUP).ui || {};
    const base = cfg.theme === "light" ? "light" : "dark";
    const custom = cfg.customTheme ? extensions.getTheme(cfg.customTheme) : null;
    return {
      theme: base,
      custom: custom ? { id: custom.id, name: custom.name, colors: custom.colors, css: custom.css || "" } : null,
    };
  }

  function broadcastTheme() {
    const payload = themePayload();
    sendToRenderer("ui:theme", payload.theme);
    sendToRenderer("ui:theme-vars", payload);
    for (const win of [overlayWindow, translatorWindow, glossaryWindow, projectorWindow]) {
      if (!win || win.isDestroyed()) continue;
      if (typeof win.send !== "function") continue;
      win.send("ui:theme", payload.theme);
      win.send("ui:theme-vars", payload);
    }
    return payload;
  }


  function showTranslatorMenu() {
    const status = translatorStatus();
    const menu = Menu.buildFromTemplate([
      { label: "翻译器", enabled: false },
      {
        label: "窗口置顶",
        type: "checkbox",
        checked: status.alwaysOnTop,
        click: () => setTranslatorOnTop(!translatorStatus().alwaysOnTop),
      },
      {
        label: status.open ? "隐藏翻译器" : "打开翻译器",
        click: () => (status.open ? closeTranslator() : openTranslator()),
      },
      { type: "separator" },
      { label: "字号 +", click: () => setTranslatorStyle({ fontSize: translatorStatus().fontSize + 2 }) },
      { label: "字号 −", click: () => setTranslatorStyle({ fontSize: translatorStatus().fontSize - 2 }) },
    ]);
    menu.popup({ window: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined });
  }


  function overlayPassThrough() {
    if (overlayWindow && !overlayWindow.isDestroyed()) return Boolean(overlayWindow.passThrough);
    const cfg = store.get(ACTIVE_GROUP).overlay || {};
    return cfg.passThrough !== false;
  }

  function overlayStatePayload() {
    return { ...overlay.snapshot(), passThrough: overlayPassThrough() };
  }

  function broadcastOverlay() {
    const payload = overlayStatePayload();
    overlayWindow?.send("overlay:state", payload);
    sendToRenderer("overlay:state", payload);
    return payload;
  }

  function toggleOverlayVisible() {
    overlay.toggle();
    const visible = overlay.snapshot().visible;
    overlayWindow?.setVisible(visible);
    store.set(ACTIVE_GROUP, { overlay: { visible } });
    logger.info(`[overlay] ${visible ? "显示" : "隐藏"}字幕窗`);
    return broadcastOverlay();
  }


  function setOverlayPassThrough(payload) {
    const next = (payload && typeof payload === "object" ? payload.value : payload) !== false;
    const persist = !(payload && typeof payload === "object") || payload.persist !== false;
    const cfg = store.get(ACTIVE_GROUP).overlay || {};
    if (persist && (cfg.passThrough !== false) !== next) {
      store.set(ACTIVE_GROUP, { overlay: { ...cfg, passThrough: next } });
    }
    if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.setPassThrough(next);
    logger.info(`[overlay] 鼠标穿透 ${next ? "开启" : "关闭"}${persist ? "" : "（临时，不落盘）"}`);
    return broadcastOverlay();
  }

  function setOverlayStyle(patch = {}) {
    const cfg = store.get(ACTIVE_GROUP).overlay || {};
    const next = { ...cfg };
    let changed = false;
    for (const key of ["fontSize", "opacity", "bgColor", "x", "y", "showSource"]) {
      if (patch[key] !== undefined && patch[key] !== next[key]) {
        next[key] = patch[key];
        changed = true;
      }
    }
    if (!changed) return overlayStatePayload();
    store.set(ACTIVE_GROUP, { overlay: next });
    overlay.setSettings(next);
    return broadcastOverlay();
  }

  function saveOverlayBounds(bounds) {
    if (!bounds) return;
    const cfg = store.get(ACTIVE_GROUP).overlay || {};
    store.set(ACTIVE_GROUP, { overlay: { ...cfg, bounds } });
  }

  function resetOverlayBounds() {
    if (!overlayWindow || overlayWindow.isDestroyed()) return { ok: false, reason: "no-overlay" };
    const bounds = overlayWindow.resetBounds();
    if (bounds) saveOverlayBounds(bounds);
    overlayWindow.setVisible(true);
    store.set(ACTIVE_GROUP, { overlay: { visible: true } });
    broadcastOverlay();
    return { ok: true, bounds };
  }

  function focusGlossary() {
    try {
      showWindow();
      const wc = mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null;
      if (wc && typeof wc.isLoading === "function" && wc.isLoading()) {
        if (!glossaryLoadHooked) {
          glossaryLoadHooked = true;
          wc.once("did-finish-load", () => { glossaryLoadHooked = false; sendToRenderer("ui:glossary"); });
        }
      } else {
        sendToRenderer("ui:glossary");
      }
      return { ok: true };
    } catch (err) {
      logger.error(`[glossary] 打开失败：${err && err.stack ? err.stack : err}`);
      return { ok: false, reason: err.message };
    }
  }

  function showOverlayMenu() {
    const passThrough = overlayPassThrough();
    const menu = Menu.buildFromTemplate([
      { label: "字幕窗", enabled: false },
      { label: overlay.snapshot().visible ? "隐藏字幕" : "显示字幕", click: () => toggleOverlayVisible() },
      { label: "鼠标穿透", type: "checkbox", checked: passThrough, click: () => setOverlayPassThrough(!passThrough) },
      {
        label: "查单词…",
        click: () => {
          if (overlayWindow && !overlayWindow.isDestroyed()) {
            overlayWindow.focus();
            overlayWindow.send("overlay:open-dict");
          }
        },
      },
      { type: "separator" },
      {
        label: "自动翻译（关掉只显示原文）",
        type: "checkbox",
        checked: translateAutoEnabled(),
        click: () => setTranslateAuto(!translateAutoEnabled()),
      },
      { label: "重置字幕窗位置", click: () => resetOverlayBounds() },
      { label: "打开术语表", click: () => focusGlossary() },
      {
        label: "打开设置",
        click: () => {
          showWindow();
          sendToRenderer("ui:navigate", "settings");
        },
      },
    ]);
    menu.popup({ window: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined });
  }

  function registerIpc() {
    const deps = {
      logger,
      sourceManager,
      ocrEngine,
      translation,
      dictionary: {
        lookup: (word, options) =>
          dictionary ? dictionary.lookup(word, options) : Promise.resolve({ ok: false, reason: "dict-unavailable" }),
      },
      history,
      store,
      perf,
      overlay,
      screenshots,
      userData,
      storage,
      pretrans: {
        stats: () => (pretrans ? pretrans.stats() : { total: 0, file: null, threshold: 100 }),
        import: (file) => (pretrans ? pretrans.importFile(file) : { ok: false, reason: "unavailable" }),
        export: (file) => (pretrans ? pretrans.exportFile(file) : { ok: false, reason: "unavailable" }),
        clear: () => (pretrans ? pretrans.clear() : { ok: false, reason: "unavailable" }),
        setThreshold: (n) => {
          if (pretrans) pretrans.threshold = n;
        },
      },
      preflight: buildPreflightFacade(),
      onTranslateConfigChanged: () => broadcastTranslateState(),
      onCaptureStart: (source) => {
        if (projectorWindow && !projectorWindow.isDestroyed()) projectorWindow.setSource(source.id, source.type);
      },
      onCaptureStop: () => {
        if (projectorWindow && !projectorWindow.isDestroyed()) projectorWindow.setSource(null, null);
      },
    };
    registerCaptureIpc(ipcMain, deps);
    registerOcrIpc(ipcMain, deps);
    registerTranslateIpc(ipcMain, deps);
    registerHistoryIpc(ipcMain, deps);
    registerSettingsIpc(ipcMain, deps);
    registerStorageIpc(ipcMain, deps);
    registerDictIpc(ipcMain, deps);

    ipcMain.handle("hotkey:validate", async (_evt, accelerator) => parseAccelerator(accelerator));

    ipcMain.handle("overlay:toggle", async () => toggleOverlayVisible());
    ipcMain.handle("overlay:snapshot", async () => overlayStatePayload());
    ipcMain.handle("overlay:set-pass-through", async (_evt, value) => setOverlayPassThrough(value));
    ipcMain.handle("overlay:style", async (_evt, patch) => setOverlayStyle(patch));
    ipcMain.handle("overlay:focus", async () => {
      overlayWindow?.focus();
      return true;
    });
    ipcMain.handle("overlay:menu", async () => {
      showOverlayMenu();
      return true;
    });
    ipcMain.handle("overlay:drag-start", async () =>
      overlayWindow && !overlayWindow.isDestroyed() ? overlayWindow.beginDrag() : false
    );
    ipcMain.handle("overlay:drag-end", async () => {
      overlayWindow?.endDrag();
      return true;
    });
    ipcMain.handle("overlay:menu-open", async () => {
      if (!overlayMenuWindow) overlayMenuWindow = new OverlayMenuWindow({ logger });
      const anchor =
        overlayWindow && !overlayWindow.isDestroyed() && typeof overlayWindow.getBounds === "function"
          ? overlayWindow.getBounds()
          : { x: 200, y: 600, width: 1000, height: 220 };
      return overlayMenuWindow.open(anchor, { settings: overlay.snapshot().settings, auto: translateAutoEnabled() });
    });
    ipcMain.handle("overlay:menu-close", async () => {
      overlayMenuWindow?.close?.();
      return { ok: true };
    });
    ipcMain.handle("overlay:resize", async (_evt, size = {}) =>
      overlayWindow && !overlayWindow.isDestroyed()
        ? overlayWindow.setSize(size.width, size.height)
        : false
    );
    ipcMain.handle("overlay:reset", async () => resetOverlayBounds());
    ipcMain.handle("ocr:region-visible", async (_evt, value) => {
      const cfg = store.get(ACTIVE_GROUP);
      const visible = value === undefined ? !(cfg.ocr && cfg.ocr.showRegion === false) : Boolean(value);
      store.set(ACTIVE_GROUP, { ocr: { ...(cfg.ocr || {}), showRegion: visible } });
      sendToRenderer("ocr:region-visible", visible);
      return { ok: true, visible };
    });
    ipcMain.handle("overlay:hot", async (_evt, height) => {
      if (!overlayWindow || overlayWindow.isDestroyed()) return false;
      overlayWindow.setHotArea(height);
      return true;
    });

    ipcMain.handle("translate:state", async () => translateStatePayload());
    ipcMain.handle("translate:auto", async (_evt, value) => setTranslateAuto(value));
    ipcMain.handle("translate:force", async (_evt, payload = {}) => forceTranslate(payload.text));
  ipcMain.handle("clip:state", async () => clipStatePayload());
  ipcMain.handle("clip:list", async (_evt, limit) => (clipboardHistory ? clipboardHistory.list(limit) : []));
  ipcMain.handle("clip:add", async (_evt, text) => {
    const item = pushToClipboard(text, "manual");
    return { ok: Boolean(item), item };
  });
  ipcMain.handle("clip:remove", async (_evt, id) => {
    const res = clipboardHistory ? clipboardHistory.remove(String(id || "")) : { ok: false };
    broadcastClip();
    return res;
  });
  ipcMain.handle("clip:clear", async () => {
    const res = clipboardHistory ? clipboardHistory.clear() : { ok: false };
    broadcastClip();
    return res;
  });
  ipcMain.handle("clip:copy", async (_evt, text) => {
    const clean = String(text == null ? "" : text).trim();
    if (!clean) return { ok: false };
    try {
      clipboard.writeText(clean);
    } catch (err) {
      return { ok: false, reason: err && err.message ? err.message : String(err) };
    }
    rememberClipboard(clean, "panel");
    return { ok: true };
  });
  ipcMain.handle("clip:set", async (_evt, patch = {}) => {
    const current = clipboardConfig();
    const next = {
      auto: patch.auto === undefined ? clipboardAutoEnabled() : Boolean(patch.auto),
      autoTranslate:
        patch.autoTranslate === undefined ? current.autoTranslate !== false : Boolean(patch.autoTranslate),
    };
    store.set(ACTIVE_GROUP, { clipboard: next });
    broadcastClip();
    return { ok: true, ...clipStatePayload() };
  });
  ipcMain.handle("clip:translate", async (_evt, text) => {
    const clean = String(text == null ? "" : text).trim();
    if (!clean || !translation) return { ok: false, reason: "empty" };
    return translation.translate({ text: clean, groupKey: ACTIVE_GROUP, force: true, useCache: false });
  });
  ipcMain.handle("clip:lookup", async (_evt, word) => {
    if (!dictionary) return { ok: false, reason: "dict-unavailable" };
    return dictionary.lookup(String(word || ""), { groupKey: ACTIVE_GROUP });
  });
  ipcMain.handle("capture:display-source", async (_evt, sourceId) => {
    pendingDisplaySource = String(sourceId || "");
    return { ok: true };
  });
    ipcMain.handle("theme:current", async () => themePayload());
    ipcMain.handle("ext:list", async () => extensions.list());
    ipcMain.handle("ext:reload", async () => {
      const res = extensions.reload();
      broadcastTheme();
      return { ...res, current: themePayload() };
    });
    ipcMain.handle("ext:open-folder", async (_evt, which = "root") => {
      const map = { root: extensions.root, themes: extensions.themesDir, plugins: extensions.pluginsDir };
      const dir = map[which] || extensions.root;
      try {
        const err = await shell.openPath(dir);
        return err ? { ok: false, reason: err } : { ok: true, dir };
      } catch (err) {
        return { ok: false, reason: err.message };
      }
    });
    ipcMain.handle("ext:theme:remove", async (_evt, payload = {}) => {
      const res = extensions.removeTheme(payload.id);
      if (res.ok) broadcastTheme();
      return res;
    });
    ipcMain.handle("ext:plugin:remove", async (_evt, payload = {}) => extensions.removePlugin(payload.id));
    ipcMain.handle("ext:plugin:enable", async (_evt, payload = {}) =>
      extensions.setPluginEnabled(payload.id, Boolean(payload.enabled))
    );
    ipcMain.handle("ext:view", async (_evt, payload = {}) =>
      extensions.resolveView(payload.pluginId, payload.viewId)
    );
    ipcMain.handle("ext:command", async (_evt, payload = {}) =>
      extensions.runCommand(payload.pluginId, payload.commandId, payload.args || {})
    );
    ipcMain.handle("glossary:open", async () => focusGlossary());
  ipcMain.handle("glossary:window", async () => openGlossaryWindow());

    ipcMain.handle("overlay:dict", async () => {
      if (!overlay.snapshot().visible) toggleOverlayVisible();
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.setVisible(true);
        overlayWindow.focus();
        overlayWindow.send("overlay:open-dict");
      }
      return true;
    });

    ipcMain.handle("app:glossary-tab", async () => {
      const win = ensureWindow();
      if (!win) return { ok: false, reason: "no-window" };
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      const send = () => sendToRenderer("ui:glossary");
      if (win.webContents.isLoading()) win.webContents.once("did-finish-load", send);
      else send();
      return { ok: true };
    });

    ipcMain.handle("app:info", async () => ({
      version: app.getVersion(),
      name: app.getName(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
    }));

    ipcMain.handle("app:open-url", async (_evt, url) => {
      const target = String(url || "");
      if (!/^(ms-settings:|https:)/i.test(target)) return { ok: false, reason: "blocked" };
      try {
        await shell.openExternal(target);
        return { ok: true };
      } catch (err) {
        return { ok: false, reason: err.message };
      }
    });


    ipcMain.handle("capture:window-rect", async (_evt, payload = {}) => {
      const id = String(payload.sourceId || "");
      const hwnd = Number((id.match(/^window:(\d+)/) || [])[1]);
      if (!hwnd) return { ok: false, reason: "bad-source" };

      const script = [
        "$ErrorActionPreference = 'Stop'",
        "Add-Type -TypeDefinition @'",
        "using System;",
        "using System.Runtime.InteropServices;",
        "public struct MGSRECT { public int Left, Top, Right, Bottom; }",
        "public class MGSWin {",
        "  [DllImport(\"user32.dll\")] public static extern bool GetWindowRect(IntPtr h, out MGSRECT r);",
        "  [DllImport(\"dwmapi.dll\")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out MGSRECT r, int size);",
        "}",
        "'@",
        `$h = [IntPtr]${hwnd}`,
        "$r = New-Object MGSRECT",
        "$hr = [MGSWin]::DwmGetWindowAttribute($h, 9, [ref]$r, [Runtime.InteropServices.Marshal]::SizeOf($r))",
        "if ($hr -ne 0) { [MGSWin]::GetWindowRect($h, [ref]$r) | Out-Null }",
        "Write-Output ($r.Left.ToString() + ',' + $r.Top.ToString() + ',' + ($r.Right - $r.Left).ToString() + ',' + ($r.Bottom - $r.Top).ToString())",
      ].join("\r\n");
      const tmp = path.join(os.tmpdir(), `mgs-winrect-${hwnd}-${process.pid}-${Date.now()}.ps1`);

      try {
        fs.writeFileSync(tmp, "\uFEFF" + script, "utf8");
        const raw = await new Promise((resolve, reject) => {
          const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", tmp], {
            windowsHide: true,
          });
          let out = "";
          let err = "";
          const timer = setTimeout(() => {
            try {
              child.kill();
            } catch {
            }
            reject(new Error("查询窗口位置超时"));
          }, 8000);
          child.stdout.on("data", (d) => (out += d.toString()));
          child.stderr.on("data", (d) => (err += d.toString()));
          child.on("error", (e) => {
            clearTimeout(timer);
            reject(e);
          });
          child.on("close", () => {
            clearTimeout(timer);
            if (!out.trim()) reject(new Error(err.trim() || "没有拿到窗口位置"));
            else resolve(out.trim());
          });
        });

        const [left, top, width, height] = raw
          .split(/\r?\n/)[0]
          .split(",")
          .map((n) => Number(n));
        if (![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
          return { ok: false, reason: "bad-rect", raw };
        }

        const physRect = { x: left, y: top, width, height };
        const displays = screen.getAllDisplays();
        let display = null;
        let best = 0;
        for (const d of displays) {
          let r;
          try {
            r = screen.dipToScreenRect(null, d.bounds);
          } catch {
            r = { x: d.bounds.x * d.scaleFactor, y: d.bounds.y * d.scaleFactor, width: d.bounds.width * d.scaleFactor, height: d.bounds.height * d.scaleFactor };
          }
          const ix = Math.min(physRect.x + physRect.width, r.x + r.width) - Math.max(physRect.x, r.x);
          const iy = Math.min(physRect.y + physRect.height, r.y + r.height) - Math.max(physRect.y, r.y);
          const area = Math.max(0, ix) * Math.max(0, iy);
          if (area > best) {
            best = area;
            display = d;
          }
        }
        if (!display) display = screen.getPrimaryDisplay();

        const scale = display.scaleFactor || 1;
        const b = display.bounds;
        let dip;
        try {
          dip = screen.screenToDipRect(null, physRect);
        } catch {
          const pd = screen.dipToScreenRect(null, b);
          dip = {
            x: b.x + (physRect.x - pd.x) / scale,
            y: b.y + (physRect.y - pd.y) / scale,
            width: physRect.width / scale,
            height: physRect.height / scale,
          };
        }
        const nx = Math.min(Math.max((dip.x - b.x) / b.width, 0), 1);
        const ny = Math.min(Math.max((dip.y - b.y) / b.height, 0), 1);
        const norm = {
          x: nx,
          y: ny,
          width: Math.min(dip.width / b.width, 1 - nx),
          height: Math.min(dip.height / b.height, 1 - ny),
        };
        return {
          ok: true,
          rect: dip,
          physRect,
          displayId: String(display.id),
          displayIndex: displays.findIndex((d) => d.id === display.id),
          region: norm,
        };
      } catch (err) {
        return { ok: false, reason: err.message };
      } finally {
        try {
          fs.unlinkSync(tmp);
        } catch {
        }
      }
    });

    ipcMain.handle("translator:open", async () => openTranslator());
    ipcMain.handle("translator:close", async () => closeTranslator());
    ipcMain.handle("translator:toggle", async () => (translatorStatus().open ? closeTranslator() : openTranslator()));
    ipcMain.handle("translator:status", async () => translatorStatus());
    ipcMain.handle("translator:set-pass-through", async (_evt, value) => setTranslatorPassThrough(value));
    ipcMain.handle("translator:region-pick", async () => openSelector());
    ipcMain.handle("selector:result", async (_evt, rect = {}) => {
      const res = applySelectorRect(rect);
      setTimeout(() => {
        try {
          selectorWindow.close();
        } catch (err) {
          logger.warn(`[selector] 关闭选区窗失败：${err.message}`);
        }
      }, 250);
      return res;
    });
    ipcMain.handle("selector:cancel", async () => {
      setTimeout(() => {
        try {
          selectorWindow.close();
        } catch {
        }
      }, 250);
      return { ok: true };
    });
    ipcMain.handle("translator:set-top", async (_evt, value) => setTranslatorOnTop(value));
    ipcMain.handle("translator:style", async (_evt, patch = {}) => setTranslatorStyle(patch));
    ipcMain.handle("translator:menu", async () => {
      showTranslatorMenu();
      return true;
    });
    ipcMain.handle("translator:focus", async () => {
      translatorWindow?.focus();
      return true;
    });

    ipcMain.handle("app:clipboard-write", async (_evt, text) => {
      try {
        clipboard.writeText(String(text || ""));
        return { ok: true };
      } catch (err) {
        return { ok: false, reason: err.message };
      }
    });

    ipcMain.handle("app:clipboard-read", async () => {
      try {
        return { ok: true, text: clipboard.readText() };
      } catch (err) {
        return { ok: false, reason: err.message };
      }
    });

    ipcMain.handle("app:navigate", async (_evt, route) => {
      const win = ensureWindow();
      if (!win) return { ok: false, reason: "no-window" };
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      const target = String(route || "preview");
      const send = () => sendToRenderer("ui:navigate", target);
      if (win.webContents.isLoading()) win.webContents.once("did-finish-load", send);
      else send();
      return { ok: true };
    });

    ipcMain.handle("projector:open", async (_evt, payload = {}) =>
      openProjector(payload.sourceId || null, payload.type || null)
    );
    ipcMain.handle("projector:source-info", async () => ({
      sourceId: projectorWindow && !projectorWindow.isDestroyed() ? projectorWindow.sourceId : null,
      type: projectorWindow && !projectorWindow.isDestroyed() ? projectorWindow.sourceType : null,
      mode: projectorMode(),
    }));
    ipcMain.handle("projector:close", async () => closeProjector());
    ipcMain.handle("projector:set-mode", async (_evt, mode) => setProjectorMode(mode));
    ipcMain.handle("projector:status", async () => ({
      open: Boolean(projectorWindow && !projectorWindow.isDestroyed()),
      mode: projectorMode(),
    }));
    ipcMain.handle("projector:menu", async () => {
      showProjectorMenu();
      return true;
    });
  }

  async function pushPreflight() {
    try {
      const result = await buildPreflightFacade().runPreflight();
      sendToRenderer("preflight:result", result);
      const bad = result && Array.isArray(result.items) ? result.items.filter((it) => it.level === "error") : [];
      if (bad.length) logger.warn(`[preflight] ${bad.length} 项未通过：`);
    } catch (err) {
      logger.warn(`[preflight] 预检失败：${err && err.stack ? err.stack : err}`);
    }
  }


  function cleanup() {
    try {
      if (hook) hook.destroy();
    } catch (err) {
      logger.warn(`[quit] 钩子清理失败：${err.message}`);
    }
    try {
      if (fallback) fallback.destroy();
    } catch (err) {
      logger.warn(`[quit] 回退通道清理失败：${err.message}`);
    }
    try {
      if (ocrEngine) ocrEngine.stop();
    } catch (err) {
      logger.warn(`[quit] OCR 停止失败：${err.message}`);
    }
    try {
      if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.destroy();
    } catch (err) {
      logger.warn(`[quit] 叠加层销毁失败：${err.message}`);
    }
    overlayWindow = null;

    try {
      if (projectorWindow && !projectorWindow.isDestroyed()) projectorWindow.destroy();
    } catch (err) {
      logger.warn(`[quit] 投屏窗口销毁失败：${err.message}`);
    }
    projectorWindow = null;

    try {
      if (translatorWindow && !translatorWindow.isDestroyed()) translatorWindow.destroy();
    } catch (err) {
      logger?.warn?.("[cleanup] 翻译器窗口销毁失败：" + (err?.message || err));
    }
    translatorWindow = null;

    try {
      if (glossaryWindow && !glossaryWindow.isDestroyed()) glossaryWindow.destroy();
    } catch (err) {
      logger?.warn?.("[cleanup] 术语表窗口销毁失败：" + (err?.message || err));
    }
    glossaryWindow = null;

    try {
      if (overlayMenuWindow && !overlayMenuWindow.isDestroyed()) overlayMenuWindow.destroy();
    } catch (err) {
      logger?.warn?.("[cleanup] 字幕窗菜单销毁失败：" + (err?.message || err));
    }
    overlayMenuWindow = null;

    try {
      selectorWindow?.destroy?.();
    } catch (err) {
      logger?.warn?.("[cleanup] 选区窗销毁失败：" + (err?.message || err));
    }
    selectorWindow = null;

    try {
      clipboardHistory?.destroy?.();
    } catch (err) {
      logger?.warn?.("[cleanup] 剪贴板历史落盘失败：" + (err?.message || err));
    }

    try {
      if (tray) tray.destroy();
    } catch (err) {
      logger.warn(`[quit] 托盘销毁失败：${err.message}`);
    }
    tray = null;

    try {
      history.flush();
    } catch (err) {
      logger.warn(`[quit] 台词历史落盘失败：${err.message}`);
    }
    try {
      if (pretrans) pretrans.flush();
    } catch (err) {
      logger.warn(`[quit] 预翻译文件落盘失败：${err.message}`);
    }
    try {
      store.flush();
    } catch (err) {
      logger.error(`[quit] 配置落盘失败：${err.message}`);
    }
    try {
      logger.flush();
    } catch {
    }
  }

  process.on("unhandledRejection", (reason) => {
    logger.error("[unhandledRejection]", reason);
  });
  let crashCount = 0;
  let crashFirstAt = 0;
  process.on("uncaughtException", (err) => {
    logger.error("[uncaughtException]", err);
    const now = Date.now();
    if (!crashFirstAt || now - crashFirstAt > 30000) {
      crashFirstAt = now;
      crashCount = 0;
    }
    crashCount += 1;
    if (crashCount === 1) {
      try {
        dialog.showErrorBox(
          "MyGameScreenStudio 遇到内部错误",
          `${err && err.message ? err.message : err}\n\n已记录到日志。如果界面开始异常，请重启应用。`,
        );
      } catch {
      }
    } else if (crashCount >= 3) {
      logger.error("[uncaughtException] 连续崩溃 3 次，退出进程");
      try {
        app.exit(1);
      } catch {
        process.exit(1);
      }
    }
  });

  if (process.platform === "win32" && app.commandLine && typeof app.commandLine.appendSwitch === "function") {
    app.commandLine.appendSwitch(
      "enable-features",
      "AllowWgcScreenCapturer,AllowWgcDesktopCapturer,AllowWgcWindowCapturer",
    );
  }

  app.on("activate", () => showWindow());
  app.on("second-instance", () => {
    if (app.isReady()) showWindow();
    else app.whenReady().then(showWindow);
  });
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => cleanup());
  app.on("window-all-closed", () => {
    if (!tray) {
      logger.warn("[app] 托盘不可用且窗口已全部关闭，退出");
      app.quit();
      return;
    }
    logger.info("[app] 所有窗口已关闭，驻留托盘");
  });

  app
    .whenReady()
    .then(() => {
      app.setAppUserModelId(APP_ID);

      ensureWindow();
      setMainWindow(mainWindow);
    buildMenu();

      try {
        tray = createTray(mainWindow, {
          logger,
          iconPath: path.join(__dirname, "../../branding/tray.png"),
          onShow: showWindow,
          onAction: (action) => {
            runHotkey(action).catch((err) => logger.error(`[tray] ${action} 失败：${err.message}`));
          },
          onOverlayToggle: () => toggleOverlayVisible(),
          onOverlayReset: () => resetOverlayBounds(),
          onGlossary: () => focusGlossary(),
          onTranslator: () => (translatorStatus().open ? closeTranslator() : openTranslator()),
          onTranslatorPassThrough: () => {
            const on = Boolean(translatorWindow && !translatorWindow.isDestroyed() && translatorWindow.passThrough);
            setTranslatorPassThrough(!on);
          },
          onQuit: () => {
            quitting = true;
            app.quit();
          },
        });
      } catch (err) {
        logger.error(`[tray] 创建失败：${err && err.stack ? err.stack : err}`);
      }

      try {
        const overlayCfg = store.get(ACTIVE_GROUP).overlay || {};
        overlay.initWith({ visible: overlayCfg.visible !== false, settings: overlayCfg });
        overlay.setSettings(overlayCfg);
        overlayWindow = new OverlayWindow({
          logger,
          bounds: overlayCfg.bounds || null,
          passThrough: overlayCfg.passThrough !== false,
          onBounds: (bounds) => saveOverlayBounds(bounds),
        });
        overlayWindow.setVisible(overlay.snapshot().visible);
        overlay.subscribe(() => broadcastOverlay());
        broadcastOverlay();
        broadcastTranslateState();
        broadcastTheme();
      } catch (err) {
        logger.error(`[overlay] 创建失败：${err && err.stack ? err.stack : err}`);
      }

      const legacyFree = ["youdao", "mymemory", "googlefree"];
      const cfgProvider = store.get(ACTIVE_GROUP).translate && store.get(ACTIVE_GROUP).translate.provider;
      if (legacyFree.includes(cfgProvider)) {
        store.set(ACTIVE_GROUP, { translate: { provider: "pool" } });
        logger.info(`[translate] 单通道 ${cfgProvider} 已切换为免费轮换池（pool）`);
      }

      buildAssistant();
      clipboardHistory = new ClipboardHistory({
        logger,
        file: path.join(userData, "data", "clipboard.json"),
      });
      registerIpc();
      installDisplayMediaHandler();

      try {
        if (!global.__mgsForegroundTimer) {
          global.__mgsForegroundTimer = setInterval(async () => {
            try {
              const next = await foregroundProcess();
              const prev = global.__mgsForeground;
              const prevName = prev && prev.name ? String(prev.name).toLowerCase() : "";
              const nextName = next && next.name ? String(next.name).toLowerCase() : "";
              global.__mgsForeground = next;
              if (prevName !== nextName) {
                extensions.emit("process:foreground-changed", next || { name: "", title: "", path: "", pid: 0 });
              }
            } catch {
              global.__mgsForeground = null;
            }
          }, 900);
          if (global.__mgsForegroundTimer.unref) global.__mgsForegroundTimer.unref();
        }
      } catch { /* ignore */ }

      try {
        extensions.ensureDirs();
        extensions.seedExamples();
        extensions.loadThemes();
        extensions.loadPlugins();
      } catch (err) {
        logger.warn(`[ext] 初始化失败：${err && err.message ? err.message : err}`);
      }
      try {
        broadcastTheme();
      } catch (err) {
        logger.warn(`[theme] 广播失败：${err && err.message ? err.message : err}`);
      }

      hook = new KeyboardHook({
        logger,
        cooldownMs: 200,
        autoDisposeOnQuit: false,
        isAppFocused: () => Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()),
      });
      fallback = new KeyboardFallback({ logger });
      applyHotkeys();

      store.subscribe(({ groupKey, patch }) => {
        if (groupKey !== ACTIVE_GROUP || !patch) return;
        if (Object.prototype.hasOwnProperty.call(patch, "hotkeys")) {
          logger.info("[hotkey] 配置变更，重新绑定");
          try {
            applyHotkeys();
          } catch (err) {
            logger.error(`[hotkey] 重新绑定失败：${err.message}`);
          }
        }
        if (Object.prototype.hasOwnProperty.call(patch, "overlay")) {
          const { bounds, passThrough, mode, locked, ...style } = patch.overlay || {};
          overlay.setSettings(style);
        }
        if (patch.ui && (typeof patch.ui.theme === "string" || patch.ui.customTheme !== undefined)) {
          broadcastTheme();
        }
        if (
          Object.prototype.hasOwnProperty.call(patch, "translate") ||
          Object.prototype.hasOwnProperty.call(patch, "glossary")
        ) {
          try {
            translation?.cache?.clear?.();
          } catch (err) {
            logger.warn(`[translate] 清缓存失败：${err.message}`);
          }
          try {
            glossaryWindow?.refresh?.(ACTIVE_GROUP);
          } catch (err) {
            logger.warn(`[glossary] 刷新窗口失败：${err.message}`);
          }
        }
        if (Object.prototype.hasOwnProperty.call(patch, "storage")) {
          screenshots.setDir(storage.current().screenshotDir);
          try {
            pretrans?.relocate?.(storage.pretransFile());
          } catch (err) {
            logger.warn(`[pretrans] 迁移失败：${err.message}`);
          }
        }
      });

      pushPreflight();
    })
    .catch((err) => {
      logger.error(`[app] 启动失败：${err && err.stack ? err.stack : err}`);
      app.quit();
    });

  module.exports = {
    get logger() {
      return logger;
    },
    get perf() {
      return perf;
    },
    get store() {
      return store;
    },
    get history() {
      return history;
    },
    get overlay() {
      return overlay;
    },
    get screenshots() {
      return screenshots;
    },
    get hookStatus() {
      return hook ? hook.getStatus() : null;
    },
  };
}
