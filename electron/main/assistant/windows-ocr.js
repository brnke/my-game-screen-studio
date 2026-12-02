"use strict";



const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");

const HOST_TIMEOUT_MS = 15_000;
const ONE_SHOT_TIMEOUT_MS = 20_000;
const MAX_HOST_RESTARTS = 3;

const WINRT_PRELUDE = String.raw`
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
try { [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false) } catch { }
Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*'
})[0]

function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
}

[Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataWriter, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null
[Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime] | Out-Null

function New-Engine([string]$Lang) {
    if (-not $Lang) { return [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
    try {
        $language = New-Object Windows.Globalization.Language($Lang)
        $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($language)
    } catch { }
    # 明确指定了语言却建不出引擎，绝不能悄悄退回"用户默认语言"：
    # 那样会用 en-US 之类的引擎去认日文，返回乱码却报 ok。
    # 返回 $null，Invoke-Ocr 会回 error = "no-ocr-engine"。
    return $engine
}

# PNG 字节 → SoftwareBitmap → OCR，返回 @{ ok; lang; text; lines }
function Invoke-Ocr([string]$InPath, [string]$Lang, $EngineCache) {
    # param 缺省时用 "auto" 当缓存键：Hashtable 不接受 null 键
    if (-not $Lang) { $Lang = "auto" }
    if (-not $EngineCache.ContainsKey($Lang)) { $EngineCache[$Lang] = New-Engine $(if ($Lang -eq "auto") { $null } else { $Lang }) }
    $engine = $EngineCache[$Lang]
    if ($null -eq $engine) { return [ordered]@{ ok = $false; error = "no-ocr-engine" } }

    $bytes = [IO.File]::ReadAllBytes($InPath)
    $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    $writer = New-Object Windows.Storage.Streams.DataWriter($stream)
    $writer.WriteBytes($bytes)
    [void](Await ($writer.StoreAsync()) ([uint32]))
    [void]$writer.DetachStream()
    $stream.Seek(0)

    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])

    $lines = @()
    # 带上每行的包围盒：Windows OCR 在复杂背景下返回的行顺序是乱的
    # （不是从上到下，而是按识别块分组），必须靠 top/left 自己重新排。
    foreach ($line in $result.Lines) {
        $top = [double]::MaxValue
        $left = [double]::MaxValue
        $right = 0.0
        $bottom = 0.0
        foreach ($word in $line.Words) {
            $r = $word.BoundingRect
            if ($r.Top -lt $top) { $top = $r.Top }
            if ($r.Left -lt $left) { $left = $r.Left }
            if (($r.Left + $r.Width) -gt $right) { $right = $r.Left + $r.Width }
            if (($r.Top + $r.Height) -gt $bottom) { $bottom = $r.Top + $r.Height }
        }
        if ($top -eq [double]::MaxValue) { $top = 0.0; $left = 0.0; $right = 0.0; $bottom = 0.0 }
        $lines += [ordered]@{
            text   = $line.Text
            top    = [int]$top
            left   = [int]$left
            width  = [int]($right - $left)
            height = [int]($bottom - $top)
        }
    }
    return [ordered]@{
        ok    = $true
        lang  = $engine.RecognizerLanguage.LanguageTag
        text  = $result.Text
        lines = $lines
    }
}
`;

const HOST_SCRIPT = `${WINRT_PRELUDE}
# 关键：重定向的 stdin/stdout 必须显式按 UTF-8 读写。
# 走 [Console]::In 时 PowerShell 会用控制台代码页（中文系统是 GBK）解码，
# 用户名里带中文时路径会被拆成乱码，ConvertFrom-Json 直接失败。
$ocrUtf8 = [System.Text.UTF8Encoding]::new($false)
$ocrIn = [System.IO.StreamReader]::new([Console]::OpenStandardInput(), $ocrUtf8)
$ocrOut = [System.IO.StreamWriter]::new([Console]::OpenStandardOutput(), $ocrUtf8)
$ocrOut.AutoFlush = $true

$engines = @{}
while ($true) {
    $line = $ocrIn.ReadLine()
    if ($null -eq $line) { break }
    $line = $line.Trim()
    if (-not $line) { continue }

    $id = $null
    $resp = $null
    try {
        $req = $line | ConvertFrom-Json
        $id = $req.id
        if ($req.cmd -eq "list") {
            $tags = @()
            foreach ($l in [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages) { $tags += $l.LanguageTag }
            $resp = [ordered]@{ id = $id; ok = $true; langs = $tags }
        }
        elseif ($req.cmd -eq "warm") {
            # 只建引擎不做识别：把 WinRT OCR 的首次冷启动挪到启动阶段
            $warmLang = $req.lang
            if (-not $warmLang) { $warmLang = "auto" }
            if (-not $engines.ContainsKey($warmLang)) {
                $engines[$warmLang] = New-Engine $(if ($warmLang -eq "auto") { $null } else { $warmLang })
            }
            $resp = [ordered]@{ id = $id; ok = ($null -ne $engines[$warmLang]) }
        }
        elseif ($req.cmd -eq "recognize") {
            $r = Invoke-Ocr $req.path $req.lang $engines
            if ($r.ok) {
                $resp = [ordered]@{ id = $id; ok = $true; lang = $r.lang; text = $r.text; lines = $r.lines }
            } else {
                $resp = [ordered]@{ id = $id; ok = $false; error = $r.error }
            }
        }
        else {
            $resp = [ordered]@{ id = $id; ok = $false; error = "unknown-cmd" }
        }
    }
    catch {
        $msg = $_.Exception.Message
        if ($_.Exception.InnerException) { $msg = $_.Exception.InnerException.Message }
        $resp = [ordered]@{ id = $id; ok = $false; error = $msg }
    }

    $ocrOut.WriteLine(($resp | ConvertTo-Json -Compress -Depth 6))
}
`;

const ONE_SHOT_SCRIPT = `param([string]$InPath, [string]$OutPath, [string]$Lang, [string]$ListPath)
${WINRT_PRELUDE}

function Write-Json($Path, $Text) {
    [IO.File]::WriteAllText($Path, $Text, [Text.Encoding]::UTF8)
}

if ($ListPath) {
    $tags = @()
    foreach ($l in [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages) { $tags += $l.LanguageTag }
    Write-Json $ListPath ('[' + (($tags | ForEach-Object { '"' + $_ + '"' }) -join ',') + ']')
    exit 0
}

try {
    $cache = @{}
    $payload = Invoke-Ocr $InPath $Lang $cache
    Write-Json $OutPath ($payload | ConvertTo-Json -Compress -Depth 5)
} catch {
    $msg = $_.Exception.Message
    if ($_.Exception.InnerException) { $msg = $_.Exception.InnerException.Message }
    Write-Json $OutPath (ConvertTo-Json -Compress -InputObject ([ordered]@{ ok = $false; error = $msg }))
    exit 0
}
`;

const CJK = "\\u3000-\\u30ff\\u3400-\\u9fff\\uff00-\\uffef";
const CJK_SPACE = new RegExp(`(?<=[${CJK}])\\s+(?=[${CJK}])`, "g");
const SPACE_BEFORE_PUNCT = /[ \t]+(?=[、。，．！？：；「」『』（）])/g;

function cleanLine(text) {
  return String(text || "")
    .replace(CJK_SPACE, "")
    .replace(SPACE_BEFORE_PUNCT, "")
    .replace(/\s+/g, " ")
    .trim();
}

const HAS_WORD = /[\p{L}\p{N}]/u;
const EDGE_NOISE = /^[|丨丶/\\~〜\-—–_=+*#<>^`'"]+|[|丨丶/\\~〜\-—–_=+*#<>^`'"]+$/g;
const SENTENCE_END = /[。．！？!?…‥」』）)]$/;
const LATIN_OR_DIGIT_END = /[A-Za-z0-9]$/;
const LATIN_OR_DIGIT_START = /^[A-Za-z0-9]/;
const CJK_INNER_SYMBOL = new RegExp(
  `(?<=[${CJK}])[ \\t]*[=|｜\\-–—_~～+*^\`'"]+[ \\t]*(?=[${CJK}])`,
  "g"
);

function isNoiseLine(text) {
  if (/[□■▪▫]/.test(text)) return true;
  const zeros = (text.match(/[0Oo]/g) || []).length;
  const cjk = (text.match(/[\u3040-\u30ff\u3400-\u9fff]/g) || []).length;
  return zeros >= 3 && cjk <= 1 && zeros / Math.max(1, text.length) > 0.45;
}

function normalizeItem(item) {
  if (item && typeof item === "object") {
    return {
      text: String(item.text || ""),
      top: Number(item.top) || 0,
      left: Number(item.left) || 0,
      height: Number(item.height) || 0,
    };
  }
  return { text: String(item || ""), top: 0, left: 0, height: 0 };
}

function joinSegments(left, right) {
  if (!left) return right;
  return left + (LATIN_OR_DIGIT_END.test(left) && LATIN_OR_DIGIT_START.test(right) ? " " : "") + right;
}

function dedupeAdjacent(list) {
  const out = [];
  for (const text of list) {
    if (out.length && out[out.length - 1] === text) continue;
    out.push(text);
  }
  return out;
}


function postprocessLines(raw) {
  const items = [];
  for (const rawItem of raw || []) {
    const item = normalizeItem(rawItem);
    let text = cleanLine(item.text).replace(EDGE_NOISE, "").trim();
    text = text.replace(CJK_INNER_SYMBOL, "");
    if (!text) continue;
    if (!HAS_WORD.test(text)) continue;
    if (isNoiseLine(text)) continue;
    items.push({ ...item, text });
  }
  if (!items.length) return [];

  if (!items.some((i) => i.top || i.left || i.height)) {
    return dedupeAdjacent(items.map((i) => i.text));
  }

  items.sort((a, b) => a.top - b.top || a.left - b.left);

  const rows = [];
  for (const item of items) {
    const row = rows[rows.length - 1];
    const tol = Math.max(6, (row ? Math.max(row.height, item.height) : item.height) * 0.6);
    if (row && Math.abs(item.top - row.top) <= tol) {
      row.items.push(item);
      row.top = Math.min(row.top, item.top);
      row.height = Math.max(row.height, item.height);
    } else {
      rows.push({ top: item.top, height: item.height, items: [item] });
    }
  }

  const rowTexts = rows.map((row) => {
    const sorted = row.items.sort((a, b) => a.left - b.left);
    return sorted.map((i) => i.text).reduce(joinSegments, "");
  });

  const out = [];
  let cur = "";
  for (const text of rowTexts) {
    if (!cur) {
      cur = text;
    } else if (SENTENCE_END.test(cur)) {
      out.push(cur);
      cur = text;
    } else {
      cur = joinSegments(cur, text);
    }
  }
  if (cur) out.push(cur);
  return dedupeAdjacent(out);
}

function sniffExt(buf, format) {
  if (Buffer.isBuffer(buf)) {
    if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ".jpg";
    if (buf.length > 7 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return ".png";
    if (buf.length > 1 && buf[0] === 0x42 && buf[1] === 0x4d) return ".bmp";
  }
  if (/jpe?g/i.test(String(format || ""))) return ".jpg";
  return ".png";
}


const OCR_LANG_PACKS = [
  { tag: "ja-JP", lang: "ja", label: "日本語（日语）" },
  { tag: "zh-CN", lang: "zh-Hans-CN", label: "简体中文" },
  { tag: "zh-TW", lang: "zh-Hant-TW", label: "繁體中文" },
  { tag: "en-US", lang: "en", label: "English（英语）" },
  { tag: "ko-KR", lang: "ko", label: "한국어（韩语）" },
  { tag: "fr-FR", lang: "fr", label: "Français（法语）" },
  { tag: "de-DE", lang: "de", label: "Deutsch（德语）" },
  { tag: "es-ES", lang: "es", label: "Español（西班牙语）" },
  { tag: "ru-RU", lang: "ru", label: "Русский（俄语）" },
  { tag: "it-IT", lang: "it", label: "Italiano（意大利语）" },
  { tag: "pt-BR", lang: "pt", label: "Português（葡萄牙语）" },
];

class WindowsOcr {
  constructor(options = {}) {
    this.logger = options.logger || null;
    this.tmpDir = options.tmpDir || path.join(os.tmpdir(), "mgs-ocr");
    this.hostScriptPath = path.join(this.tmpDir, "ocr-host.ps1");
    this.oneShotPath = path.join(this.tmpDir, "ocr-winrt.ps1");
    this.langsPath = path.join(this.tmpDir, "ocr-langs.json");
    this._scriptsReady = false;
    this._queue = Promise.resolve();
    this._languages = null;
    this._available = null;

    this._host = null;
    this._hostBroken = false;
    this._restarts = 0;
    this._seq = 0;
    this._pending = new Map();
    this._stats = { host: 0, oneShot: 0, lastMs: 0, avgMs: 0 };
  }

  get platformSupported() {
    return process.platform === "win32";
  }

  get stats() {
    return { ...this._stats, hostRunning: Boolean(this._host) };
  }

  _ensureScripts() {
    if (this._scriptsReady) return;
    fs.mkdirSync(this.tmpDir, { recursive: true });
    fs.writeFileSync(this.hostScriptPath, "\uFEFF" + HOST_SCRIPT, "utf8");
    fs.writeFileSync(this.oneShotPath, "\uFEFF" + ONE_SHOT_SCRIPT, "utf8");
    this._scriptsReady = true;
  }


  _ensureHost() {
    if (this._host) return this._host;
    if (this._hostBroken || !this.platformSupported) return null;
    this._ensureScripts();

    let child;
    try {
      child = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", this.hostScriptPath],
        { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] }
      );
    } catch (err) {
      this.logger?.warn?.(`[ocr] 常驻宿主启动失败，改用一次性进程：${err.message}`);
      this._hostBroken = true;
      return null;
    }

    const rl = readline.createInterface({ input: child.stdout });
    const host = { child, rl, startedAt: Date.now(), alive: true };
    this._host = host;

    rl.on("line", (line) => this._onHostLine(line));
    child.on("error", (err) => {
      this.logger?.warn?.(`[ocr] 宿主异常：${err.message}`);
      this._hostBroken = true;
      this._dropHost(err);
    });
    child.on("exit", (code) => {
      if (this._host !== host) {
        host.alive = false;
        return;
      }
      this._host = null;
      if (code !== 0) this.logger?.warn?.(`[ocr] 宿主退出：code=${code}`);
      this._failPending(new Error(`ocr-host-exit-${code}`));
    });

    return host;
  }

  _dropHost(err) {
    const host = this._host;
    this._host = null;
    if (host) {
      host.alive = false;
      try {
        host.rl.close();
      } catch {
      }
      try {
        host.child.kill();
      } catch {
      }
    }
    this._failPending(err || new Error("ocr-host-dropped"));
  }

  _failPending(err) {
    for (const [, entry] of this._pending) {
      clearTimeout(entry.timer);
      entry.reject(err);
    }
    this._pending.clear();
  }

  _onHostLine(line) {
    const raw = String(line || "").trim();
    if (!raw) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      this.logger?.warn?.(`[ocr] 宿主输出无法解析：${raw.slice(0, 120)}`);
      this._dropHost(new Error("ocr-host-bad-line"));
      return;
    }
    const entry = this._pending.get(msg.id);
    if (!entry) {
      if (msg && msg.ok === false && msg.error) {
        this.logger?.warn?.(`[ocr] 宿主返回未匹配结果：${msg.error}`);
        this._dropHost(new Error(`ocr-host-desync:${msg.error}`));
      }
      return;
    }
    this._pending.delete(msg.id);
    clearTimeout(entry.timer);
    entry.resolve(msg);
  }

  _request(payload, timeoutMs = HOST_TIMEOUT_MS) {
    const host = this._ensureHost();
    if (!host) return Promise.reject(new Error("ocr-host-unavailable"));

    const id = ++this._seq;
    payload.id = id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const entry = this._pending.get(id);
        if (!entry) return;
        this._pending.delete(id);
        clearTimeout(entry.timer);
        entry.reject(new Error("ocr-host-timeout"));
        this._dropHost(new Error("ocr-host-timeout"));
      }, timeoutMs);
      this._pending.set(id, { resolve, reject, timer });
      try {
        host.child.stdin.write(JSON.stringify(payload) + "\n");
      } catch (err) {
        clearTimeout(timer);
        this._pending.delete(id);
        reject(err);
      }
    });
  }


  _runOneShot(args, timeoutMs = ONE_SHOT_TIMEOUT_MS) {
    return new Promise((resolve) => {
      let child;
      try {
        child = spawn(
          "powershell.exe",
          ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", this.oneShotPath, ...args],
          { windowsHide: true, stdio: "ignore" }
        );
      } catch (err) {
        resolve({ code: -1, stderr: err.message });
        return;
      }

      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
        }
        resolve({ code: -2, stderr: "timeout" });
      }, timeoutMs);

      child.on("error", (err) => {
        clearTimeout(timer);
        resolve({ code: -1, stderr: err.message });
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ code, stderr: "" });
      });
    });
  }


  async listLanguages() {
    if (!this.platformSupported) return [];
    if (this._languages) return this._languages;

    let tags = null;
    try {
      const res = await this._request({ cmd: "list" }, 12_000);
      if (res && res.ok && Array.isArray(res.langs)) tags = res.langs;
    } catch {
    }

    if (!tags) {
      const res = await this._runOneShot(["-ListPath", this.langsPath]);
      if (res.code !== 0) {
        this.logger?.warn?.(`[ocr] 语言包枚举失败：${res.stderr}`);
        this._enumFailed = true;
        return [];
      }
      try {
        const raw = JSON.parse(fs.readFileSync(this.langsPath, "utf8").replace(/^\uFEFF/, ""));
        tags = (Array.isArray(raw) ? raw : [raw]).flat(2).filter((t) => typeof t === "string" && t);
      } catch (err) {
        this.logger?.warn?.(`[ocr] 语言包列表解析失败：${err.message}`);
        this._enumFailed = true;
        return [];
      }
    }

    this._enumFailed = false;
    this._languages = tags.map((t) => String(t)).filter(Boolean);
    return this._languages;
  }

  async isAvailable() {
    if (this._available !== null) return this._available;
    const langs = await this.listLanguages();
    this._available = langs.length > 0;
    return this._available;
  }


  async packStatus({ refresh = true } = {}) {
    if (refresh) this._languages = null;
    const installed = await this.listLanguages();

    const variants = (tag) => {
      const t = String(tag || "").toLowerCase();
      const out = new Set([t]);
      const parts = t.split("-").filter(Boolean);
      const base = parts[0] || "";
      if (base) out.add(base);
      const rest = parts.slice(1);
      const script = rest.find((p) => /^[a-z]{4}$/.test(p));
      const region = [...rest].reverse().find((p) => /^[a-z]{2}$/.test(p) || /^\d{3}$/.test(p));
      if (script === "hans") out.add(`${base}-cn`);
      if (script === "hant") out.add(`${base}-tw`);
      if (region) out.add(`${base}-${region}`);
      return out;
    };
    const primary = (tag) => String(tag || "").toLowerCase().split("-")[0];
    const hasRegion = (tag) => String(tag || "").toLowerCase().split("-").length > 1;

    const isInstalled = (packTag) => {
      const pv = variants(packTag);
      return installed.some((it) => {
        const a = String(it || "").toLowerCase();
        if (!a) return false;
        if (a === String(packTag).toLowerCase()) return true;
        const av = variants(a);
        for (const v of pv) if (v.includes("-") && av.has(v)) return true;
        if (!hasRegion(a)) return primary(a) === primary(packTag);
        return false;
      });
    };

    return {
      installed,
      packs: OCR_LANG_PACKS.map((p) => ({
        ...p,
        capability: `Language.OCR~~~${p.tag}~0.0.1.0`,
        installed: isInstalled(p.tag),
      })),
    };
  }

  async resolveLanguage(requested) {
    const langs = await this.listLanguages();
    if (!langs.length) return null;
    const want = String(requested || "ja").toLowerCase();
    const exact = langs.find((t) => t.toLowerCase() === want);
    if (exact) return exact;

    if (want.startsWith("zh")) {
      const hant = want.includes("hant") || want === "zh-tw" || want === "zh-hk" || want === "zh-mo";
      const pick = langs.find((t) => {
        const x = t.toLowerCase();
        return hant ? /hant|-tw$|-hk$|-mo$/.test(x) : /hans|-cn$|-sg$|-my$/.test(x);
      });
      if (pick) return pick;
      if (hant) return null;
      return langs.find((t) => /^zh$/i.test(t)) || null;
    }

    const prefix = langs.find((t) => t.toLowerCase().split("-")[0] === want.slice(0, 2));
    return prefix || null;
  }



  recognize(png, options = {}) {
    const task = this._queue.then(() => this._recognizeOnce(png, options));
    this._queue = task.catch(() => {});
    return task;
  }

  async _recognizeOnce(png, options) {
    if (!this.platformSupported) {
      return { ok: false, text: "", lines: [], lang: null, error: "platform-unsupported" };
    }
    if (!Buffer.isBuffer(png) || png.length === 0) {
      return { ok: false, text: "", lines: [], lang: null, error: "empty-image" };
    }

    this._ensureScripts();
    const startedAt = Date.now();
    const lang = await this.resolveLanguage(options.lang);
    if (!lang) {
      const error = this._enumFailed ? "ocr-unavailable" : "language-not-installed";
      this.logger?.warn?.(`[ocr] 无法识别 ${options.lang || "ja"}：${error}`);
      return {
        ok: false,
        text: "",
        lines: [],
        lang: null,
        error,
        requested: options.lang || "ja",
      };
    }

    try {
      let parsed = null;
      let used = "host";
      const ext = sniffExt(png, options.format);
      try {
        const stamp = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
        const inPath = path.join(this.tmpDir, `in-${stamp}${ext}`);
        fs.mkdirSync(this.tmpDir, { recursive: true });
        fs.writeFileSync(inPath, png);
        try {
          const res = await this._request({ cmd: "recognize", path: inPath, lang });
          parsed = res;
        } finally {
          try {
            fs.unlinkSync(inPath);
          } catch {
          }
        }
      } catch (err) {
        if (++this._restarts > MAX_HOST_RESTARTS) this._hostBroken = true;
        this.logger?.warn?.(`[ocr] 常驻宿主失败（${err && err.message}），改用一次性进程`);
        used = "one-shot";
        parsed = await this._recognizeOneShot(png, lang, ext);
      }

      if (!parsed || !parsed.ok) {
        const error = (parsed && parsed.error) || "ocr-failed";
        this.logger?.warn?.(`[ocr] 识别失败（${used}）：${error}`);
        return { ok: false, text: "", lines: [], lang, error, ms: Date.now() - startedAt };
      }

      const lines = postprocessLines(parsed.lines || []);
      const text = (lines.length ? lines.join("\n") : cleanLine(parsed.text)).trim();
      const ms = Date.now() - startedAt;
      this._restarts = 0;

      const actual = String(parsed.lang || lang || "");
      const baseOf = (tag) => String(tag || "").toLowerCase().split("-")[0];
      if (lang && actual && baseOf(actual) !== baseOf(lang)) {
        this.logger?.warn?.(`[ocr] 实际引擎语言 ${actual} 与请求 ${lang} 不一致，按失败处理`);
        return {
          ok: false,
          text: "",
          lines: [],
          lang: actual,
          error: "lang-mismatch",
          requested: lang,
          ms,
        };
      }

      this._stats[used === "host" ? "host" : "oneShot"] += 1;
      this._stats.lastMs = ms;
      this._stats.avgMs = this._stats.avgMs ? Math.round((this._stats.avgMs * 4 + ms) / 5) : ms;

      return { ok: true, text, lines, lang: parsed.lang || lang, ms, via: used };
    } catch (err) {
      this.logger?.error?.(`[ocr] 识别异常：${err.message}`);
      return { ok: false, text: "", lines: [], lang: null, error: err.message, ms: Date.now() - startedAt };
    }
  }

  async _recognizeOneShot(png, lang, ext = ".png") {
    fs.mkdirSync(this.tmpDir, { recursive: true });
    const stamp = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    const inPath = path.join(this.tmpDir, `in-${stamp}${ext}`);
    const outPath = path.join(this.tmpDir, `out-${stamp}.json`);

    try {
      fs.writeFileSync(inPath, png);
      const res = await this._runOneShot(["-InPath", inPath, "-OutPath", outPath, "-Lang", lang]);
      if (res.code !== 0) return { ok: false, error: `powershell-exit-${res.code}:${String(res.stderr || "").slice(0, 200)}` };
      const raw = fs.readFileSync(outPath, "utf8");
      return JSON.parse(raw.replace(/^\uFEFF/, ""));
    } catch (err) {
      return { ok: false, error: err.message };
    } finally {
      for (const file of [inPath, outPath]) {
        try {
          fs.unlinkSync(file);
        } catch {
        }
      }
    }
  }

  async warmup(lang = "ja") {
    if (!this.platformSupported) return false;
    try {
      await this._request({ cmd: "list" }, 15_000);
      const res = await this._request({ cmd: "warm", lang }, 15_000);
      return Boolean(res && res.ok);
    } catch {
      return false;
    }
  }

  dispose() {
    this._dropHost(new Error("ocr-disposed"));
    this._hostBroken = true;
  }
}

module.exports = {
  WindowsOcr,
  OCR_LANG_PACKS,
  cleanLine,
  postprocessLines,
  sniffExt,
  HOST_SCRIPT,
  ONE_SHOT_SCRIPT,
  PS_SCRIPT: ONE_SHOT_SCRIPT,
};
