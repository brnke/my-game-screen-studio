
# PC 窗口捕获笔记

## 支持引擎

- **KRKR（吉里吉里）**：窗口层级简单，字幕区域相对固定；注意弹窗（存档/设置）会打断字幕流。
- **Ren'Py**：可捕获窗口画面；DPI 缩放后窗口客户区尺寸需要重新取。
- **Unity VN**：部分游戏使用独占全屏或自绘光标，普通窗口捕获可能只取到背景。

## 已知干扰项

- **DPI 缩放**：系统 125%/150% 缩放时，窗口坐标与捕获位图存在倍率差，需按屏幕缩放换算。
- **子弹窗**：存档、设置、回想窗口弹出时字幕区被覆盖；状态机标记 `sub-window-detected`，OCR 暂停写入历史。
- **独占全屏**：捕获可能失败或只得到一帧桌面，状态标记 `exclusive-fullscreen`。
- **最小化 / 隐藏**：标记 `minimized`，停止取帧，恢复后重新进入 `ok`。

## 状态机

见 `main/capture/window/session.js`：`ok / black / minimized / exclusive-fullscreen / sub-window-detected`。
