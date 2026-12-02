
function registerHistoryIpc(ipcMain, deps) {
  const { history } = deps;

  ipcMain.handle("history:query", async (_evt, query) => history.query(query));

  ipcMain.handle("history:export", async (_evt, { groupKey, format } = {}) =>
    history.export(groupKey, format));

  ipcMain.handle("history:clear", async (_evt, { groupKey } = {}) => history.clear(groupKey));

  ipcMain.handle("history:remove", async (_evt, { id } = {}) => history.remove(id));
}

module.exports = { registerHistoryIpc };
