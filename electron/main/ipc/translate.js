"use strict";

const { dialog, BrowserWindow } = require("electron");


function registerTranslateIpc(ipcMain, deps) {
  const { translation, history, pretrans, store } = deps;
  const glossary = translation.glossary;

  ipcMain.handle("translate:request", async (_evt, payload) => translation.translate(payload));

  ipcMain.handle("translate:test", async (_evt, payload = {}) => {
    const text = String(payload.text || "こんにちは、世界。今日はいい天気ですね。").slice(0, 400);
    const cfgOverride = payload.cfg && typeof payload.cfg === "object" ? payload.cfg : null;
    const started = Date.now();
    try {
      const result = await translation.translate({ text, force: true, useCache: false, cfgOverride });
      return { ...result, text, elapsedMs: Date.now() - started };
    } catch (err) {
      return { ok: false, reason: "exception", error: err.message, text, elapsedMs: Date.now() - started };
    }
  });

  ipcMain.handle("translate:glossary:list", async (_evt, groupKey) => glossary.list(groupKey));

  ipcMain.handle("translate:glossary:upsert", async (_evt, { groupKey, entry } = {}) =>
    glossary.upsert(groupKey, entry)
  );

  ipcMain.handle("translate:glossary:remove", async (_evt, { groupKey, source } = {}) =>
    glossary.remove(groupKey, source)
  );

  ipcMain.handle("translate:glossary:set-category", async (_evt, { groupKey, source, category } = {}) =>
    glossary.setCategory(groupKey, source, category)
  );

  ipcMain.handle("translate:glossary:categories", async (_evt, groupKey) => glossary.categories(groupKey));

  ipcMain.handle("translate:glossary:category:add", async (_evt, { groupKey, name } = {}) =>
    glossary.addCategory(groupKey, name)
  );

  ipcMain.handle("translate:glossary:category:rename", async (_evt, { groupKey, from, to } = {}) =>
    glossary.renameCategory(groupKey, from, to)
  );

  ipcMain.handle("translate:glossary:category:remove", async (_evt, { groupKey, name } = {}) =>
    glossary.removeCategory(groupKey, name)
  );

  ipcMain.handle("translate:history:update", async (_evt, { id, translatedText } = {}) => {
    history.updateTranslation(id, translatedText);
    return true;
  });


  const groupKeyOf = (payload) => (payload && payload.groupKey) || "default";

  ipcMain.handle("translate:pretrans:stats", async () => pretrans.stats());

  ipcMain.handle("translate:pretrans:import", async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || undefined;
    const picked = await dialog.showOpenDialog(win, {
      title: "导入 Luna 的 json 翻译文件",
      properties: ["openFile"],
      filters: [{ name: "JSON 翻译文件", extensions: ["json"] }],
    });
    if (picked.canceled || !picked.filePaths || !picked.filePaths.length) {
      return { ok: false, canceled: true };
    }
    return { ...pretrans.importFile(picked.filePaths[0]), file: picked.filePaths[0] };
  });

  ipcMain.handle("translate:pretrans:export", async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || undefined;
    const stamp = new Date().toISOString().slice(0, 10);
    const picked = await dialog.showSaveDialog(win, {
      title: "导出为 Luna 可用的 json 翻译文件",
      defaultPath: `pretrans-${stamp}.json`,
      filters: [{ name: "JSON 翻译文件", extensions: ["json"] }],
    });
    if (picked.canceled || !picked.filePath) return { ok: false, canceled: true };
    return pretrans.exportFile(picked.filePath);
  });

  ipcMain.handle("translate:pretrans:clear", async () => pretrans.clear());

  ipcMain.handle("translate:pretrans:set", async (_evt, payload = {}) => {
    const patch = {};
    if (payload.threshold !== undefined) {
      const n = Math.max(0, Math.min(100, Number(payload.threshold) || 0));
      patch.threshold = n;
      pretrans.setThreshold(n);
    }
    if (payload.autoRecord !== undefined) patch.autoRecord = Boolean(payload.autoRecord);
    if (payload.filterNewlines !== undefined) patch.filterNewlines = Boolean(payload.filterNewlines);
    if (payload.auto !== undefined) patch.auto = Boolean(payload.auto);
    if (Object.keys(patch).length) {
      const { filterNewlines, auto, ...rest } = patch;
      const next = {
        translate: {
          ...(filterNewlines !== undefined ? { filterNewlines } : {}),
          ...(auto !== undefined ? { auto } : {}),
        },
      };
      if (Object.keys(rest).length) next.translate.pretrans = rest;
      store.set(groupKeyOf(payload), next);
      deps.onTranslateConfigChanged?.();
    }
    return {
      ok: true,
      ...translation.config().pretrans,
      filterNewlines: translation.config().filterNewlines,
      auto: translation.config().auto !== false,
    };
  });
}

module.exports = { registerTranslateIpc };
