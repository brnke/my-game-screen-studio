"use strict";



const fs = require("fs");
const path = require("path");

const LEVEL_VALUE = { debug: 10, info: 20, warn: 30, error: 40 };
const MAX_ARG_CHARS = 2000;
const MAX_PENDING = 5000;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_FLUSH_MS = 250;

let exitHookBound = false;

function safeStringify(value) {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.stack || `${value.name}: ${value.message}`;
  if (typeof value === "bigint") return value.toString();
  if (value && typeof value === "object") {
    try {
      const seen = new WeakSet();
      return JSON.stringify(value, (_key, val) => {
        if (val && typeof val === "object") {
          if (seen.has(val)) return "[Circular]";
          seen.add(val);
        }
        if (typeof val === "bigint") return val.toString();
        if (val instanceof Error) return val.stack || val.message;
        return val;
      });
    } catch {
      return String(value);
    }
  }
  return String(value);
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
        fn(...args);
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

module.exports = { createLogger };
