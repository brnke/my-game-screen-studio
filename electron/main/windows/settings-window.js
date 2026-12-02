
const { BrowserWindow } = require("electron");
const path = require("path");

function createSettingsWindow(parent) {
  const win = new BrowserWindow({
    width: 720,
    height: 640,
    parent,
    modal: false,
    webPreferences: {
      preload: path.join(__dirname, "../../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, "../../renderer/index.html"), { hash: "settings" }).catch(() => {});
  return win;
}

module.exports = { createSettingsWindow };
