"use strict";

const fs = require("fs");
const path = require("path");

const LEVEL_VALUE = { debug: 10, info: 20, warn: 30, error: 40 };
const MAX_ARG_CHARS = 2000;
const MAX_PENDING = 5000;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_FLUSH_MS = 250;

let exitHookBound = false;

// ---------------------------------------------------------------------------
// 脱敏
// 日志是给人看、也会被用户贴进反馈里，所以凡是「凭据类」的值一律打码：
//   1) URL / 表单里的敏感参数（百度 appid+sign、有道 appKey+sign、Google key=、OpenAI/DeepSeek 的 Authorization 等）
//   2) 常见密钥形态（sk-xxx、AIzaxxx、32 位 MD5 签名）
//   3) 本机用户名路径（C:\Users\<名字>\... 只保留目录名）
// 规则刻意保守：宁可多打一点码，也不要漏。
// ---------------------------------------------------------------------------

// 敏感参数名（不区分大小写）。注意 appid / appId 这类是账号标识而非密钥，
// 单独出现时无害，但和 sign 一起就是凭据的一部分，所以一并打码。
const SECRET_KEYS =
  "key|api_key|apikey|api-key|appkey|app_key|app-id|appid|app_id|sign|signature|salt|token|access_token|refresh_token|secret|client_secret|clientsecret|password|passwd|pwd|authorization|auth|session|sessionid|cookie|credential|sig|nonce";

const RE_QUERY_SECRET = new RegExp(`([?&;]\\s*(?:${SECRET_KEYS})\\s*=)[^&\\s"'\`]*`, "gi");
// 主流翻译 / 大模型服务的 key 有固定前缀（DeepL 的 dfl-、OpenAI/DeepSeek 的 sk-…），
// 即使日志里没写 "xxxKey=" 这种参数名，也能认出来
const RE_DEEPL = /\bdfl-[A-Za-z0-9-]{10,}/g;
const RE_JSON_SECRET = new RegExp(`("(?:${SECRET_KEYS})"\\s*:\\s*)"(?:[^"\\\\]|\\\\.)*"`, "gi");
const RE_BEARER = /\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{6,}/gi;
const RE_SK = /\bsk-[A-Za-z0-9_-]{8,}/g;
const RE_AIZA = /\bAIza[0-9A-Za-z_-]{20,}/g;
const RE_MD5 = /\b[0-9a-f]{32}\b/gi;
const RE_USERPATH = /([A-Za-z]:[\\/]+Users[\\/]+)([^\\/\s"']+)/gi;

const REDACTED = "***";

function redact(text) {
  let s = String(text);
  // 顺序有讲究：先处理带名字的参数，再兜底处理裸密钥形态，最后处理路径
  s = s.replace(RE_JSON_SECRET, `$1"${REDACTED}"`);
  s = s.replace(RE_QUERY_SECRET, `$1${REDACTED}`);
  s = s.replace(RE_BEARER, `$1 ${REDACTED}`);
  s = s.replace(RE_SK, `sk-${REDACTED}`);
  s = s.replace(RE_DEEPL, `dfl-${REDACTED}`);
  s = s.replace(RE_AIZA, `AIza${REDACTED}`);
  s = s.replace(RE_MD5, REDACTED);
  s = s.replace(RE_USERPATH, (m, head, name) => (name.toLowerCase() === "public" ? m : `${head}${REDACTED}`));
  // URL 里的 userinfo（https://user:pass@host）只保留用户名
  s = s.replace(/\/\/([^/\s:@]+):[^/\s@]+@/g, `//$1:${REDACTED}@`);
  return s;
}

function safeStringify(value) {
  if (typeof value === "string") return redact(value);
  if (value instanceof Error) return redact(value.stack || `${value.name}: ${value.message}`);
  if (typeof value === "bigint") return value.toString();
  if (value && typeof value === "object") {
    try {
      const seen = new WeakSet();
      return redact(
        JSON.stringify(value, (key, val) => {
          // 对象的键本身也带语义（{ apiKey: "..." }），先按名字打码
          if (key && new RegExp(`^(?:${SECRET_KEYS})$`, "i").test(key) && val != null) return REDACTED;
          if (val && typeof val === "object") {
            if (seen.has(val)) return "[Circular]";
            seen.add(val);
          }
          if (typeof val === "bigint") return val.toString();
          if (val instanceof Error) return val.stack || val.message;
          return val;
        })
      );
    } catch {
      return redact(String(value));
    }
  }
  return redact(String(value));
}

function formatLine(level, tag, args) {
  const body = args
    .map((a) => {
      const s = safeStringify(a);
      return s.length > MAX_ARG_CHARS ? `${s.slice(0, MAX_ARG_CHARS)}…` : s;
    })
    .join(" ");
  return `${new Date().toISOString()} [${level.toUpperCase()}]${tag ? ` [${tag}]` : ""} ${body}\n`;
}

function createLogger(logDir, options = {}) {
  const configured = options.level || process.env.MGS_LOG_LEVEL || "info";
  const minLevel = LEVEL_VALUE[configured] ?? LEVEL_VALUE.info;
  const maxBytes = Number.isFinite(options.maxBytes) ? options.maxBytes : DEFAULT_MAX_BYTES;
  const flushMs = Number.isFinite(options.flushMs) ? options.flushMs : DEFAULT_FLUSH_MS;
  const echo = options.console !== false;

  const file = path.join(logDir, "app.log");
  let pending = [];
  let timer = null;
  let size = 0;

  try {
    fs.mkdirSync(logDir, { recursive: true });
  } catch {
  }
  try {
    size = fs.statSync(file).size;
  } catch {
    size = 0;
  }

  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (pending.length === 0) return;
    const chunk = pending.join("");
    pending = [];
    const bytes = Buffer.byteLength(chunk, "utf8");
    try {
      fs.appendFileSync(file, chunk, "utf8");
      size += bytes;
    } catch {
      return;
    }

    if (size >= maxBytes) {
      try {
        fs.renameSync(file, path.join(logDir, "app.1.log"));
        size = 0;
      } catch {
      }
    }
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      flush();
    }, flushMs);
    if (typeof timer.unref === "function") timer.unref();
  }

  function emit(level, tag, args) {
    if ((LEVEL_VALUE[level] || 0) < minLevel) return;

    if (echo) {
      const fn =
        level === "error" ? console.error : level === "warn" ? console.warn : level === "debug" ? console.debug : console.log;
      try {
        // 控制台也走脱敏，避免调试时把凭据打到开发者工具的截图里
        fn(...args.map((a) => (typeof a === "string" ? redact(a) : a)));
      } catch {
      }
    }

    pending.push(formatLine(level, tag, args));
    if (pending.length >= MAX_PENDING) flush();
    else schedule();
  }

  function make(tag) {
    const log = {
      debug: (...a) => emit("debug", tag, a),
      info: (...a) => emit("info", tag, a),
      warn: (...a) => emit("warn", tag, a),
      error: (...a) => emit("error", tag, a),
      child: (sub) => make(tag ? `${tag}:${sub}` : sub),
      flush,
      close: flush,
    };
    return log;
  }

  if (!exitHookBound) {
    exitHookBound = true;
    process.once("exit", () => {
      try {
        flush();
      } catch {
      }
    });
  }

  return make("");
}

module.exports = { createLogger, redact };
