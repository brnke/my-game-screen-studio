
# 故障排查

## 安装依赖：PowerShell 报 `&&` 不是有效语句分隔符

系统自带的 **PowerShell 5** 不支持 `&&`。两种改法：

- 逐条执行命令，不要连成一行。
- 一行内用 `;` 分隔：`npm install; npm start`。
- 或改用 cmd / PowerShell 7。

> 本项目只有根目录一个 `package.json`，**不需要** `cd electron` 再装一遍依赖。

## 安装时脚本被拦：`install scripts not yet covered by allowScripts`

npm 12+ 默认拦截依赖的 `preinstall / install / postinstall / prepare` 脚本。**Electron 的 postinstall 负责下载 Electron 二进制，uiohook-napi / esbuild 等原生包也靠脚本拉取预编译文件**；被拦则对应二进制缺失，启动时报找不到文件。

本项目已在 `package.json` 的 `allowScripts` 里预放行 `electron`、`esbuild`、`uiohook-napi`。若仍有警告，在**根目录**处理：

```powershell
# 查看待批准的包
npm install-scripts ls

# 批准指定包（写入 package.json 的 allowScripts）
npm install-scripts approve electron
npm install-scripts approve esbuild
npm install-scripts approve uiohook-napi

# 重跑被拦的安装脚本
npm rebuild electron
npm rebuild esbuild
npm rebuild uiohook-napi
```

验证 Electron 二进制已落盘：检查 `node_modules\electron\dist\electron.exe` 存在。
注意：`require('electron')` 只有在 **Electron 运行时**里才内置可用；用系统 Node 跑 `node -e "require('electron')"` 报 `Cannot find module` 不能单独说明安装失败，以 `dist\electron.exe` 是否存在为准。

## 装完仍报缺模块 / 依赖混乱

旧版脚手架曾在 `electron/` 下留有第二个 `package.json`，容易装出两份 `node_modules`。若你是从旧压缩包解压的，建议清理后重装：

```powershell
# 在项目根目录
Remove-Item -Recurse -Force node_modules, electron\node_modules -ErrorAction SilentlyContinue
Remove-Item -Force package-lock.json, electron\package-lock.json -ErrorAction SilentlyContinue
npm install
```

## 老 Gal 画面模糊 / 字幕识别差

1. 确认捕获分辨率与游戏窗口一致，不要二次缩放拉伸。
2. 提高 OCR 预处理强度：放大、锐化、二值化；切换 OCR 语言方向。
3. 缩小 OCR 选区，只框字幕带，排除立绘 / 背景干扰。
4. 识别质量分低的条目不会进历史，可手动强制翻译看原文。

## 弹窗打断字幕流

存档 / 设置 / 回想子弹窗弹出时，状态机标记 `sub-window-detected`，OCR 暂停写入；关闭弹窗后自动恢复。若持续误判，检查选区是否覆盖了弹窗区域。

## DPI 缩放异常

系统缩放 125%/150% 时坐标需按倍率换算；预检会报告当前缩放，必要时把游戏 / 系统缩放调为 100% 复测。

## 竖排识别乱序

确认竖排检测开启；切列顺序错误时在预处理里调整列读取方向，再看结果拼接。

## 采集卡噪点 / HDCP / USB 带宽

- **噪点多**：换 NV12/YUY2 未压缩通道；降低采集分辨率；开启降噪预处理。
- **黑屏**：优先按 `hdcp-notice.md` 排查 HDCP；换线 / 换 USB 口复测。
- **带宽不足**：USB2 只能跑压缩格式，字幕块效应明显；改 USB3 或降低分辨率 / 帧率。
