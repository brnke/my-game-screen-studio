# 主题与插件开发指南

本程序的「扩展」页（左侧导航 ⧉）管理两类东西：**主题**和**插件**。
它们都在用户数据目录里，升级或重装不会覆盖。

```
%APPDATA%\my-game-screen-studio\extensions\
├─ themes\
│   └─ theme-sakura.json          ← 一个 json 文件就是一个主题
└─ plugins\
    └─ plugin-timestamp\          ← 一个文件夹就是一个插件
        ├─ manifest.json
        ├─ main.js
        └─ settings.json          （插件自己写的设置，可删）
```

打开方式：左侧导航「扩展」→ 右上角「打开扩展文件夹」（或分别打开 themes / plugins）。
改完文件点「重新加载」即可生效，**不需要重启程序**。

> 首次启动会自动放入示例：`theme-sakura.json`、`theme-mint-choco.json` 和几个插件目录，照抄改最省事。升级版本时带 `version` 的主题会自动更新。

---

## 一、主题

主题就是一组 CSS 变量，程序把它们注入 `:root`，覆盖内置的深色 / 浅色底座。

### 文件格式

`themes/<任意文件名>.json`：

```json
{
  "id": "sakura",
  "name": "樱花",
  "version": "1.0.0",
  "author": "你的名字",
  "dark": false,
  "description": "浅色底 + 樱花粉强调色",
  "colors": {
    "--bg": "#fdf7f9",
    "--text": "#3d2b33",
    "--accent": "#e05a86"
  }
}
```

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 否 | 唯一标识，只允许字母数字和 `. _ -`；不写就用文件名 |
| `name` | 否 | 扩展页显示的名字，不写就用 `id` |
| `dark` | 否 | `true`（默认）= 深色底座，`false` = 浅色底座。决定未覆盖变量的默认值 |
| `colors` | **是** | CSS 变量表，键必须以 `--` 开头，值必须是长度 ≤120 的字符串 |
| `description` / `author` / `version` | 否 | 只用于展示 |

约束：单个主题文件 ≤ 200 KB；`colors` 里不合法的键会被静默忽略；一个合法变量都没有的主题不会被加载。

### 可用的变量

照着内置主题写最稳（在 `electron/renderer/App.vue` 的 `:root` 里有全集）：

| 变量 | 用途 |
|---|---|
| `--bg` / `--bg-1` / `--bg-2` | 三级背景（最底 / 卡片 / 下沉块） |
| `--panel` / `--panel-hover` | 弹层与悬停背景 |
| `--border` / `--line` | 边框（重 / 轻） |
| `--text` / `--muted` / `--dim` | 正文 / 次要 / 更弱文字 |
| `--accent` / `--accent-2` / `--accent-soft` | 强调色、深一档的强调色、半透明强调底 |
| `--ok` / `--warn` / `--danger` | 状态色 |
| `--stage` | 画面预览区的底色（深色系最好保持深色） |
| `--shadow` | 卡片/弹层阴影 |

只写你关心的变量即可，其余继承底座。**建议至少覆盖 `--bg` `--bg-1` `--text` `--muted` `--accent`**，否则某些区域会和底座撞色。

### 生效范围

点「应用」后，主界面、字幕窗、翻译器小窗、术语表窗口、投屏窗会一起换（通过 `ui:theme-vars` 广播）。
主题既能改颜色（`colors`），也能改布局（`css` 字段，见下文「主题也能改布局」）。

---

## 二、插件

插件是一个文件夹，含 `manifest.json` 和入口 JS。**入口在主进程里运行**，
拥有本程序全部 Node 能力（读写文件、网络、子进程……），所以：

> ⚠️ 只把你自己写的、或者你完全信任的插件放进 `plugins/`。
> 程序不会联网下载插件，也不会自动更新插件。

### manifest.json

```json
{
  "id": "plugin-timestamp",
  "name": "时间戳",
  "version": "1.0.0",
  "author": "你的名字",
  "description": "点一下返回当前时间",
  "main": "main.js"
}
```

`id` 只允许字母数字和 `. _ -`；`main` 默认 `main.js`；入口文件 ≤ 1 MB。

### main.js

两种导出写法都支持：

```js
// 写法一：直接导出函数
module.exports = (api) => {
  api.command({
    id: "insert-timestamp",
    title: "插入时间戳",
    description: "返回当前时间",
    run: () => ({ at: new Date().toISOString() }),
  });
};

// 写法二：导出 activate
module.exports = {
  activate(api) {
    api.log("hello");
  },
};
```

### API

| 方法 | 说明 |
|---|---|
| `api.plugin` | `{ id, name, version }` 只读信息 |
| `api.log(...args)` / `api.warn(...args)` | 写进程序日志（`%APPDATA%\...\logs\app.log`） |
| `api.notify(message)` | 在主界面右下角弹一条提示（扩展页/主窗都能收到） |
| `api.command({ id, title, description?, run })` | 注册一个按钮；`run(args)` 可 async，返回值会显示在扩展页 |
| `api.getSetting(key, fallback)` / `api.setSetting(key, value)` | 插件自己的设置，存 `plugins/<id>/settings.json` |
| `api.translate(text, options?)` | 调本程序翻译链路（含术语表/预翻译/缓存），返回 `{ ok, translatedText, … }` |
| `api.lookup(word, options?)` | 调查词（术语表 → 词典 → 翻译兜底），返回 `{ ok, word, meanings, … }` |
| `api.history.recent(limit?, groupKey?)` | 读最近的台词记录数组（默认 200 条，最多 5000），字段同台词历史页 |
| `api.glossary.list(groupKey?)` | 读术语表数组，字段同术语表面板（含 `category` / `note`） |
| `api.exportFile(name, text)` | 写到「文档\MyGameScreenStudio\name」，返回绝对路径；不能写别的目录 |
| `api.clipboard.read()` / `api.clipboard.write(text)` | 读写系统剪贴板（插件在主进程，有权限） |


### 生命周期

- 程序启动时加载所有 `plugins/*/manifest.json` 并 `require` 入口、执行一次 `activate`。
- 扩展页「重新加载」会清空命令表后重新加载（Node 的 `require` 缓存不会卸载旧模块，
  但重新加载拿到的是新注册表；插件状态请放在自己的闭包/设置文件里）。
- 命令执行抛异常不会影响主进程：错误会回给扩展页并写日志。

### 调试建议

1. 先复制 `plugin-timestamp` 改个 id，改完点「重新加载」。
2. `api.log` 的内容在日志里搜 `[plugin:你的id]`。
3. 加载失败会直接在扩展页插件卡片上显示原因（缺 manifest / 缺入口 / 语法错误 / 命令 id 非法等）。

### 自带示例

安装包会把 `extras/examples/` 里的示例拷到你的扩展目录（已存在则跳过）：

| 示例 | 类型 | 演示什么 |
|---|---|---|
| `theme-sakura.json` | 主题 | 浅色底 + 樱花粉色，最小主题写法 |
| `themes/theme-mint-choco.json` | 主题 | 「薄巧」：低饱和绿 + 巧克力棕，含 `--accent-2`/`--shadow` 等完整变量 |
| `plugin-timestamp` | 插件 | 注册命令、读写插件设置 |
| `plugins/plugin-clip-translate` | 插件 | 剪贴板翻译：复制任意文本 → 译文写回剪贴板（游戏里选不了字时最顺手） |
| `plugins/plugin-clip-lookup` | 插件 | 剪贴板查词：复制一个词 → 读音/词性/中文释义写回剪贴板 |

> 想加自己的主题：把 json 放进 `extensions/themes/`，扩展页点「重新加载」即可看到；
> 想加插件：`extensions/plugins/<id>/manifest.json` + 入口文件，同样重新加载。

---

## 三、安全边界（必读）

- 插件在主进程 `require`，等于本程序的一部分：**不要运行来源不明的插件**。
- 程序不提供远程安装、不自动更新、不扫描网络。
- 主题只处理 `--` 开头的颜色变量与字符串值，不执行任意 CSS/JS。
- 扩展目录在用户数据区，卸载程序默认不会删除（想彻底清掉手动删 `extensions\`）。

## 主题也能改布局（css 字段）

主题 json 除 `colors` 外，还支持一个 `css` 字符串，它会被原样注入到主界面样式表后面，
所以除了换颜色，也能改布局、移动按钮、隐藏文字：

```json
{
  "id": "luna",
  "name": "卢娜风格",
  "dark": true,
  "colors": { "--accent": "#4c8dff", "--bg": "#12161c" },
  "css": ".rail-nav button .lbl { display: none; }\n.bar-tools { justify-content: flex-end; }"
}
```

可用的稳定选择器（不随版本改名）：

| 选择器 | 作用 |
|---|---|
| `.rail` / `.rail-nav button` / `.rail-nav .lbl` / `.rail-tools` | 左侧导航 |
| `.page` / `.page-head` / `.card` / `.section` | 页面骨架与卡片 |
| `.side` / `.side-tabs` / `.side .card` | 预览页侧栏 |
| `.bar` / `.bar-tools` / `.ctrl` / `.mini` / `.primary` | 按钮与工具栏（主界面、翻译器通用） |
| `html[data-theme]` | 根节点，主题变量挂在这里 |

注意：`css` 是全局样式，写得太宽会影响所有页面；建议都以 `html[data-theme]` 或具体容器开头。

## 插件页面（views）

插件可以在 `manifest.json` 里声明页面，声明后会出现在左侧导航：

```json
{
  "id": "plugin-luna-panel",
  "name": "卢娜面板",
  "version": "1.0.0",
  "main": "main.js",
  "views": [
    { "id": "panel", "name": "卢娜面板", "icon": "◧", "entry": "ui.html" }
  ]
}
```

`entry` 是插件目录里的 HTML 文件（普通网页，可以写任意 HTML/CSS/JS，不需要 Vue）。
它在隔离的 iframe 里运行，通过 `postMessage` 调用主程序能力：

```js
let seq = 0;
const waiters = new Map();
function call(method, args) {
  const id = "req-" + ++seq;
  return new Promise((resolve, reject) => {
    waiters.set(id, { resolve, reject });
    parent.postMessage({ __mgs: 1, id, method, args }, "*");
    setTimeout(() => waiters.has(id) && (waiters.delete(id), reject(new Error("超时"))), 8000);
  });
}
window.addEventListener("message", (e) => {
  const d = e.data;
  if (!d || d.__mgs !== 1 || !d.id) return;
  const w = waiters.get(d.id);
  if (!w) return;
  waiters.delete(d.id);
  d.ok ? w.resolve(d.result) : w.reject(new Error(d.error));
});
```

可用的 `method`：

| method | args | 返回 |
|---|---|---|
| `state` | — | `{ settings, version, recent }` |
| `translate` | `{ text }` | `{ ok, text, provider }` |
| `lookup` | `{ word }` | 词典结果（word/reading/pos/meanings） |
| `clipboard.read` | — | `{ text }` |
| `clipboard.write` | `{ text }` | `{ ok }` |
| `history.recent` | `{ limit }` | `{ rows }` |
| `settings.get` | — | 当前配置 |
| `toast` | `{ message }` | `{ ok }` |

完整可运行的例子见 `extras/examples/plugins/plugin-luna-panel/`（首次启动会复制到用户扩展目录）。