
# 键盘钩子与热键

## 低级钩子

- 优先 `uiohook-napi`（`keyboard-hook.js`）：全局捕获快捷键，游戏全屏时也能触发。
- 回退方案：Electron `globalShortcut`（`keyboard-fallback.js`），在钩子加载失败或被保护程序拦截时启用。

## 降级逻辑

- 老引擎 / 反保护程序拦截低级钩子时，自动回退到 `globalShortcut`。
- 热键冲突时在设置里改键；每个游戏 / 设备可独立保存。

## 动作

截图 CG、OCR 快照、回看台词、开关叠加、打开台词历史、强制翻译本条——详见 `hotkey-guide.md`。
