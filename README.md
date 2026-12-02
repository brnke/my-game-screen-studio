# MyGameScreenStudio（MGS）

视觉小说、辅助工具：PC 窗口捕获、字幕 OCR 翻译、台词回看、CG 截图，以及主机采集卡投屏的字幕翻译。<br>
该软件大部分都是ai编写，其余部分为人工修改＋修正
源代码很混乱，可以说是乱堆的程度，有能力的话，我还是很推荐自行修改的
内部注释跟说明文件都是齐全的，想要魔改跟了解文件结构的话，请自行翻阅

软件发布官网：https://otomelife.cn/mgs/
插件编写说明：https://otomelife.cn/mgs/docs/extensions/

打包操作说明在【文件结构.txt】里

非官网发布版本均为魔改版，跟原软件无关，请自行分辨好软件安全问题后再下载安装！

© 2026 OtomeLife · 仅用于自己拥有的游戏画面识别


## 环境

- Windows 10/11（OCR 依赖系统 `Windows.Media.Ocr` 语言包）
- Node.js ≥ 18
- 日文 / 繁中 OCR：系统设置 → 时间和语言 → 语言 → 添加语言并安装「光学字符识别」

## 开发运行

```powershell
npm install          # 首次
npm run build        # 构建渲染层（Vue → electron/renderer/dist）
npm start            # 启动
```

或 `npm run dev`（先构建再启动）。

> 渲染层是 Vue SFC，必须构建；直接 `npm start` 且没构建时，窗口会提示「渲染层尚未构建」而不是白屏。

## 功能

| 能力 | 说明 |
| --- | --- |
| 来源 | PC 窗口 / 整屏 / 采集卡（UVC）三种模式 |
| OCR | Windows 原生 OCR，日文 / 简中 / 繁中；选区框选；画面变化自动触发 |
| 翻译 | DeepL / Google / OpenAI / 本地 OpenAI 兼容端点（Ollama 等） |
| 台词历史 | 自动入库、搜索、JSON / TXT / CSV 导出 |
| 字幕叠加 | 独立透明置顶窗口，鼠标穿透，位置/字号/底色/透明度可调 |
| 截图 / 录制 | CG 截图落盘；最多 60 秒片段录制（WebM） |
| 热键 | 低级钩子优先，失败自动回退 `globalShortcut` |

默认热键：截图 `Ctrl+Alt+S`、OCR `Ctrl+Alt+O`、叠加 `Ctrl+Alt+T`、历史 `Ctrl+Alt+L`、强制翻译 `Ctrl+Alt+F`。

## 打包

```powershell
npm run dist         # 产出 release/MyGameScreenStudio-<version>-setup.exe（NSIS 图形化安装向导）
npm run pack         # 只产出免安装目录 release/win-unpacked（调试 asar / 原生模块用）
```

- 安装向导为**简体中文**，支持自选安装目录、桌面/开始菜单快捷方式。
- `uiohook-napi` 的 `.node` 通过 `asarUnpack` 解包；`npmRebuild: false`，使用其自带的 N-API 预编译产物，无需 VS 生成工具。
- 卸载默认保留用户配置、台词历史、截图与录制（`deleteAppDataOnUninstall: false`）。

## 自己打包发版

见 [docs/build.md](docs/build.md)：改 package.json 版本号 → 
pm run build → 
ode scripts/dist.mjs。

## 换图标 / logo

所有品牌素材集中在项目根目录的 `branding/`，界面内 logo 是
`electron/renderer/assets/logo.svg`。**改这几个文件就够了，不用碰代码**：

| 文件 | 用在哪 |
| --- | --- |
| `branding/icon.ico` | exe、任务栏、开始菜单、安装/卸载程序（需多尺寸，含 256×256） |
| `branding/icon.png` | 窗口图标（512×512） |
| `branding/tray.png` | 系统托盘（32×32） |
| `electron/renderer/assets/logo.svg` | 主界面左上角 logo |

改完 `npm start` 看效果、`npm run dist` 重新出包。完整步骤与重新生成脚本见
[`docs/branding.md`](docs/branding.md) 和 [`branding/README.md`](branding/README.md)。

## 主题与插件（扩展）

左侧导航「扩展」页可以管理和切换扩展，文件放在用户数据目录，升级/重装不覆盖：

```
%APPDATA%\my-game-screen-studio\extensions\
├─ themes\*.json                 一个 json = 一个主题（一组 CSS 变量）
└─ plugins\<id>\{manifest.json, main.js}   一个文件夹 = 一个插件
```

- 内置主题只保留**深色 / 浅色**两套底座；其余主题用 json 写变量叠加（浅色/深色底座皆可）。
- 插件是主进程里运行的一小段 JS，可以注册按钮、调用程序自带的翻译/查词能力。
- 首次启动会自动放入可运行的示例（`theme-sakura.json`、`plugin-timestamp`），照抄即可。
- 完整格式、可用 API、安全边界见 [`docs/extensions-guide.md`](docs/extensions-guide.md)。

> ⚠️ 插件拥有主进程权限，只放你自己写的或信任的插件。

## 已知边界

- **HDCP**：主机开启 HDCP 时采集卡输出黑屏，OCR 无从下手，程序只能提示黑屏（见 `docs/hdcp-notice.md`）。
- **UIPI**：非管理员进程的低级钩子收不到发给「以管理员运行」的游戏窗口的按键；此时会回退 `globalShortcut`，或让本程序提权。
- **AltGr**：Windows 上等价 `Ctrl+Alt`，绑定 `Ctrl+Alt+X` 会被 `AltGr+X` 误触发。
- 游戏窗口被其它窗口遮挡时，窗口捕获抓到的是遮挡物（Electron 桌面捕获的固有限制）。
- 打包体积约 75 MB（Electron 运行时为主）。
