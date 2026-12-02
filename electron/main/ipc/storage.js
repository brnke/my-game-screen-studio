"use strict";

const path = require("path");
const { dialog, shell } = require("electron");

function registerStorageIpc(ipcMain, deps) {
  const { storage, history, logger } = deps;

  ipcMain.handle("storage:paths", async () => ({
    paths: storage.current(),
    defaults: storage.defaults(),
  }));

  ipcMain.handle("storage:choose", async (event, kind) => {
    const win = event && event.sender ? require("electron").BrowserWindow.fromWebContents(event.sender) : null;
    const result = await dialog.showOpenDialog(win || undefined, {
      title: "选择目录",
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || !result.filePaths.length) return { ok: false, reason: "canceled" };

    const dir = result.filePaths[0];
    const applied = storage.set(kind, dir);
    if (!applied.ok) return applied;

    if (kind === "dataDir" && history && typeof history.relocate === "function") {
      const moved = history.relocate(storage.historyFile());
      logger?.info?.(`[storage] 台词历史迁移：${moved.ok ? "成功" : moved.reason}`);
    }
    return applied;
  });

  ipcMain.handle("storage:open", async (_evt, kind) => {
    const paths = storage.current();
    const dir = paths[kind];
    if (!dir) return { ok: false, reason: "unknown-kind" };
    const target = kind === "dataDir" ? path.dirname(storage.historyFile()) : dir;
    const err = await shell.openPath(target);
    return err ? { ok: false, reason: err } : { ok: true };
  });

  ipcMain.handle("storage:reset", async (_evt, kind) => {
    const applied = storage.reset(kind);
    if (applied.ok && kind === "dataDir" && history && typeof history.relocate === "function") {
      history.relocate(storage.historyFile());
    }
    return applied;
  });
}

module.exports = { registerStorageIpc };
