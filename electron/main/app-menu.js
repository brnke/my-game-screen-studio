const { Menu, BrowserWindow, app } = require("electron");

let mainWindowRef = null;

function setMainWindow(win) {
  mainWindowRef = win || null;
}

function sendToWindow(channel) {
  const win = mainWindowRef;
  if (!win || win.isDestroyed()) return false;
  if (!win.webContents || win.webContents.isDestroyed()) return false;
  win.webContents.send(channel);
  return true;
}

function buildMenu() {
  const isMac = process.platform === "darwin";

  const template = [
    ...(isMac
      ? [{
          label: app.name,
          submenu: [
            { role: "about", label: `关于 ${app.name}` },
            { type: "separator" },
            { role: "services", label: "服务" },
            { type: "separator" },
            { role: "hide", label: `隐藏 ${app.name}` },
            { role: "hideOthers", label: "隐藏其他" },
            { role: "unhide", label: "全部显示" },
            { type: "separator" },
            { role: "quit", label: `退出 ${app.name}` },
          ],
        }]
      : []),
    {
      label: "文件",
      submenu: [
        {
          label: "截图 CG",
          accelerator: "CommandOrControl+Alt+S",
          click: () => sendToWindow("menu:screenshot"),
        },
        {
          label: "导出台词历史",
          accelerator: "CommandOrControl+Shift+E",
          click: () => sendToWindow("menu:export-history"),
        },
        { type: "separator" },
        isMac ? { role: "close", label: "关闭窗口" } : { role: "quit", label: "退出" },
      ],
    },
    {
      label: "编辑",
      submenu: [
        { role: "undo", label: "撤销" },
        { role: "redo", label: "重做" },
        { type: "separator" },
        { role: "cut", label: "剪切" },
        { role: "copy", label: "复制" },
        { role: "paste", label: "粘贴" },
        { role: "selectAll", label: "全选" },
      ],
    },
    {
      label: "视图",
      submenu: [
        { role: "reload", label: "重新加载" },
        { role: "toggleDevTools", label: "开发者工具" },
        { type: "separator" },
        { role: "resetZoom", label: "实际大小" },
        { role: "zoomIn", label: "放大" },
        { role: "zoomOut", label: "缩小" },
        { type: "separator" },
        { role: "togglefullscreen", label: "全屏" },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

module.exports = { buildMenu, setMainWindow };