"use strict";

function registerDictIpc(ipcMain, deps) {
  const { dictionary, logger } = deps;

  ipcMain.handle("dict:lookup", async (_evt, payload = {}) => {
    if (!dictionary) return { ok: false, reason: "dict-unavailable" };
    try {
      return await dictionary.lookup(payload.word, {
        groupKey: payload.groupKey || "default",
        lang: payload.lang,
      });
    } catch (err) {
      logger?.error?.(`[dict] 查询失败：${err.message}`);
      return { ok: false, reason: err.message };
    }
  });
}

module.exports = { registerDictIpc };
