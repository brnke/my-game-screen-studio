# 自己打包与更新

这份文档说明怎么在本机出一版新的安装包（Windows）。

## 0. 一次性准备

- 安装 Node.js 20 或更高版本（`node -v` 能看到版本号即可）
- 在项目根目录执行一次：

```powershell
npm install
```

只在第一次或依赖变更后需要。

## 1. 改版本号

打开根目录的 `package.json`，改这一行：

```json
"version": "0.5.9"
```

安装包文件名会自动跟着变（`MyGameScreenStudio-0.5.9-x64.exe`），不需要改别处。
注意用 UTF-8 **无 BOM** 保存；用 PowerShell 写文件时用：

```powershell
$t = [System.IO.File]::ReadAllText("package.json")
$t = [regex]::Replace($t, '"version"\s*:\s*"[^"]*"', '"version": "0.5.9"')
[System.IO.File]::WriteAllText("package.json", $t, (New-Object System.Text.UTF8Encoding($false)))
```

带 BOM 会让 vite 报 `Unexpected token '\uFEFF'`。

## 2. 先跑起来看一眼

```powershell
npm start
```

改完界面/功能建议先这样验证，比直接打包快很多。

## 3. 构建界面

```powershell
npm run build
```

等价于 `node node_modules/vite/bin/vite.js build`，产物在 `electron/renderer/dist`。

## 4. 生成安装包

```powershell
node scripts/dist.mjs
```

会依次做：构建界面 → electron-builder 打 NSIS 安装包和 zip 绿色版。

产物在 `release/`：

- `MyGameScreenStudio-<版本>-x64.exe` —— 安装程序（可以选安装目录）
- `MyGameScreenStudio-<版本>-x64.zip` —— 绿色版，解压即用
- `*.blockmap` —— 增量更新用的分块索引，手动分发不需要，可删

## 5. 打包前的常见坑

- **先把正在运行的软件关掉**，否则文件被占用会报 `Access denied`（`taskkill /F /IM MyGameScreenStudio.exe`）
- `release/` 里旧版本可以随时删，只留最新一版
- 改图标：只替换 `branding/icon.png`（512×512 或 1024×1024），重打包即可；`branding/icon.ico` 必须是**真正的 ICO**，把 png 改后缀会让 NSIS 出错（生成方法见 `docs/branding.md`）
- 某些环境里 esbuild 子进程会被拦，直接跑 vite 可绕过：

```powershell
node node_modules/vite/bin/vite.js build
```

## 6. 分发

把 `release/` 里的 `.exe`（或 `.zip`）发给别人就行：

- 安装包：双击 → 选目录 → 安装 → 桌面/开始菜单快捷方式
- 绿色版：解压后运行 `MyGameScreenStudio.exe`
- 用户配置与台词/剪贴板数据在 `%APPDATA%\my-game-screen-studio`，覆盖安装不会丢

## 7. 想接自动更新（可选）

electron-builder 已经能生成 `.blockmap`。要在应用里做「检查更新」，需要：

1. 把 `release/` 里的 `latest.yml`（安装包同目录会生成）和 `.exe` 一起放到一个可访问的地址
2. 引入 `electron-updater`，指向那个地址

目前软件**没有**内置自动更新，只做手动分发；上面的 blockmap 因此也可以删掉。