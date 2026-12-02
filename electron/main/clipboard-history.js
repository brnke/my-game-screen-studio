"use strict";

const fs = require("fs");
const path = require("path");

const MAX_ITEMS = 200;

class ClipboardHistory {
  constructor({ logger, file } = {}) {
    this.logger = logger || null;
    this.file = file || "";
    this.items = [];
    this._timer = null;
    this._load();
  }

  _load() {
    if (!this.file || !fs.existsSync(this.file)) return;
    try {
      const data = JSON.parse(fs.readFileSync(this.file, "utf8"));
      const list = Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : [];
      this.items = list
        .filter((one) => one && typeof one.text === "string" && one.text.trim())
        .slice(0, MAX_ITEMS)
        .map((one, i) => ({
          id: String(one.id || `c-${Date.now()}-${i}`),
          text: String(one.text),
          at: Number(one.at) || Date.now(),
          source: String(one.source || "clipboard"),
        }));
    } catch (err) {
      this.logger?.warn?.("[clip] 读取剪贴板历史失败：" + (err && err.message ? err.message : err));
      this.items = [];
    }
  }

  _schedule() {
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, 600);
    this._timer.unref?.();
  }

  flush() {
    if (!this.file) return { ok: false };
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(this.items, null, 2), "utf8");
      fs.renameSync(tmp, this.file);
      return { ok: true };
    } catch (err) {
      this.logger?.warn?.("[clip] 写入剪贴板历史失败：" + (err && err.message ? err.message : err));
      return { ok: false };
    }
  }

  add(text, { source = "clipboard", at = Date.now() } = {}) {
    const clean = String(text == null ? "" : text).trim();
    if (!clean) return null;
    if (this.items.length && this.items[0].text === clean) return this.items[0];
    const item = { id: `c-${at}-${Math.random().toString(36).slice(2, 7)}`, text: clean, at, source };
    this.items.unshift(item);
    if (this.items.length > MAX_ITEMS) this.items.length = MAX_ITEMS;
    this._schedule();
    return item;
  }

  list(limit = 100) {
    const n = Math.max(1, Math.min(Number(limit) || 100, MAX_ITEMS));
    return this.items.slice(0, n);
  }

  remove(id) {
    const before = this.items.length;
    this.items = this.items.filter((one) => one.id !== id);
    if (this.items.length !== before) this._schedule();
    return { ok: true, removed: before - this.items.length, total: this.items.length };
  }

  clear() {
    const removed = this.items.length;
    this.items = [];
    this._schedule();
    return { ok: true, removed, total: 0 };
  }

  destroy() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    this.flush();
  }
}

module.exports = { ClipboardHistory, MAX_ITEMS };
