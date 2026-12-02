# 改图标与 logo

所有品牌素材集中在项目根目录的 `branding/`。界面左上角 logo 默认直接复用
`branding/icon.png`（构建时同时复制为 `electron/renderer/assets/logo.png`），
所以**只换 icon.png 就能把应用图标和界面 logo 一起换掉**。

## 1. 文件清单

| 文件 | 作用 | 规格 |
|---|---|---|
| `branding/icon.ico` | exe 文件图标、任务栏、开始菜单、安装/卸载程序 | **真正的 ICO**，多尺寸：16/24/32/48/64/128/256，必须含 256 |
| `branding/icon.png` | 窗口图标 + 界面左上角 logo + 托盘兜底 | 512×512 PNG，透明背景 |
| `branding/tray.png` | 系统托盘图标 | 32×32 PNG，透明底 |
| `electron/renderer/assets/logo.png` | 只换界面 logo 时用（可选，优先级高于 icon.png） | 任意方图 |
| `branding/README.md` | 给维护者的同款说明 | — |

> ⚠️ 注意：`icon.ico` 必须是**真的 ICO 文件**——直接把 PNG 改名成 `.ico` 在资源管理器里
> 可能勉强能显示，但 electron-builder / NSIS 打进去的 exe 图标会异常。用第 3 节的脚本生成。

## 2. 改完怎么生效

```powershell
# 开发态（窗口图标 + 界面 logo + 托盘）
npm start

# 出安装包（图标会被打进 exe / 安装器 / 快捷方式）
node scripts\dist.mjs
```

> 打包后的 exe 图标会缓存到 Windows 图标缓存里，换图标后如果资源管理器还显示旧的：
> 关掉资源管理器重启，或给产物换个文件名（版本号变了就自然换了）。

## 3. 从一张原图生成全部素材

准备一张 1024×1024 的 PNG 原图，然后用 PowerShell + System.Drawing：

```powershell
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile("C:\path\source-1024.png")

# 生成各尺寸 PNG
foreach ($size in 16,24,32,48,64,128,256) {
  $bmp = New-Object System.Drawing.Bitmap $size,$size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.DrawImage($src, 0, 0, $size, $size)
  $g.Dispose()
  $bmp.Save("C:\path\icon-$size.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

# 512 的 icon.png、32 的 tray.png
Copy-Item C:\path\icon-256.png .\branding\icon.png   # 有 512 更好
Copy-Item C:\path\icon-32.png  .\branding\tray.png
$src.Dispose()
```

多尺寸 ICO 可以用 ImageMagick：

```powershell
magick icon-16.png icon-24.png icon-32.png icon-48.png icon-64.png icon-128.png icon-256.png icon.ico
```

放到 `branding/icon.ico` 覆盖即可。

## 4. 代码里的引用位置（排查用）

- `electron-builder.yml`
  - `win.icon` → `branding/icon.ico`
  - `nsis.installerIcon` / `uninstallerIcon` / `installerHeaderIcon` → `branding/icon.ico`
  - `files:` 里包含 `branding/**`（漏了会退回 Electron 默认图标）
- `electron/main/windows/main-window.js`：`new BrowserWindow({ icon: <branding/icon.png> })`
- `electron/main/index.js`：创建托盘时传 `iconPath`（`branding/tray.png`）
- `electron/main/tray.js`：`resolveIcon()` 的候选顺序（显式路径 → branding/tray.png → branding/icon.png → 内置 base64 兜底）
- `electron/renderer/App.vue`：`<img :src="logoUrl" />`，`logoUrl` 来自 `import logoUrl from "./assets/logo.svg"`
- `electron/renderer/assets/logo.svg`：界面内 logo，直接替换文件内容即可

## 5. 注意

- ICO 里若没有 256×256，Windows 会在大图标视图里糊。
- 托盘图标建议四周留 2px 透明边距，否则任务栏里显得过大。
- 应用内 logo 用 svg 是为了任意缩放不糊；如果只有 PNG，也可以直接把 `logo.svg` 换成 `logo.png`
  并改 `App.vue` 里的 import 路径。
