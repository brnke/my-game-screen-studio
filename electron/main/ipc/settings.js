
function registerSettingsIpc(ipcMain, deps) {
  const { store, preflight } = deps;

  ipcMain.handle("settings:get", async (_evt, groupKey) => store.get(groupKey));

  ipcMain.handle("settings:set", async (_evt, { groupKey, patch } = {}) =>
    store.set(groupKey, patch));

  ipcMain.handle("settings:preflight", async () => preflight.runPreflight());
}

module.exports = { registerSettingsIpc };
