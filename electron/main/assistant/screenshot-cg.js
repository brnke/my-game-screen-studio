"use strict";



const fs = require("fs");
const path = require("path");

function stamp(date = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return (
    `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-` +
    `${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}-${p(date.getMilliseconds(), 3)}`
  );
}

class ScreenshotCg {
  constructor(outputDir, options = {}) {
    this.dir = outputDir;
    this.logger = options.logger || null;
  }

  _ensureDir() {
    if (!fs.existsSync(this.dir)) fs.mkdirSync(this.dir, { recursive: true });
  }

  setDir(dir) {
    if (!dir || dir === this.dir) return;
    this.dir = dir;
    try {
      this._ensureDir();
    } catch (err) {
      this.logger?.error?.(`[screenshot] 切换目录失败：${err.message}`);
    }
  }


  save(png, options = {}) {
    if (!Buffer.isBuffer(png) || png.length === 0) return { ok: false, reason: "empty-image" };

    const isPng = png.length > 8 && png[0] === 0x89 && png[1] === 0x50 && png[2] === 0x4e && png[3] === 0x47;
    if (!isPng) return { ok: false, reason: "not-png" };

    try {
      this._ensureDir();
      const suffix = options.enhance ? "-enh" : "";
      const tag = options.tag ? `-${String(options.tag).replace(/[^\w-]/g, "")}` : "";
      const file = path.join(this.dir, `cg-${stamp()}${tag}${suffix}.png`);
      fs.writeFileSync(file, png);
      const bytes = fs.statSync(file).size;
      if (bytes !== png.length) return { ok: false, reason: "write-truncated" };
      return { ok: true, path: file, bytes };
    } catch (err) {
      this.logger?.error?.(`[screenshot] 写入失败：${err.message}`);
      return { ok: false, reason: err.message };
    }
  }

  list(limit = 50) {
    try {
      this._ensureDir();
      return fs
        .readdirSync(this.dir)
        .filter((f) => f.endsWith(".png"))
        .sort()
        .reverse()
        .slice(0, limit)
        .map((f) => path.join(this.dir, f));
    } catch {
      return [];
    }
  }
}

module.exports = { ScreenshotCg };
