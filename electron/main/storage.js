"use strict";



const fs = require("fs");
const path = require("path");

const KINDS = ["screenshotDir", "recordDir", "dataDir"];

class StoragePaths {
  constructor({ store, userData, logger }) {
    this.store = store;
    this.userData = userData;
    this.logger = logger || null;
  }

  defaults() {
    return {
      screenshotDir: path.join(this.userData, "screenshots"),
      recordDir: path.join(this.userData, "recordings"),
      dataDir: path.join(this.userData, "data"),
    };
  }

  current() {
    const cfg = ((this.store.get("default") || {}).storage) || {};
    const d = this.defaults();
    return {
      screenshotDir: cfg.screenshotDir || d.screenshotDir,
      recordDir: cfg.recordDir || d.recordDir,
      dataDir: cfg.dataDir || d.dataDir,
    };
  }

  historyFile() {
    return path.join(this.current().dataDir, "line-history.json");
  }

  pretransFile() {
    return path.join(this.current().dataDir, "pretrans.json");
  }

  ensure() {
    for (const dir of Object.values(this.current())) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch (err) {
        this.logger?.warn?.(`[storage] 创建目录失败 ${dir}：${err.message}`);
      }
    }
  }

  isWritable(dir) {
    if (!dir || typeof dir !== "string") return false;
    try {
      fs.mkdirSync(dir, { recursive: true });
      const probe = path.join(dir, `.mgs-write-test-${Date.now()}`);
      fs.writeFileSync(probe, "ok");
      fs.unlinkSync(probe);
      return true;
    } catch {
      return false;
    }
  }

  set(kind, dir) {
    if (!KINDS.includes(kind)) return { ok: false, reason: "unknown-kind" };
    if (!dir || typeof dir !== "string") return { ok: false, reason: "empty-path" };
    if (!this.isWritable(dir)) return { ok: false, reason: "not-writable", dir };

    this.store.set("default", { storage: { [kind]: dir } });
    this.ensure();
    return { ok: true, paths: this.current() };
  }

  reset(kind) {
    if (!KINDS.includes(kind)) return { ok: false, reason: "unknown-kind" };
    this.store.set("default", { storage: { [kind]: "" } });
    this.ensure();
    return { ok: true, paths: this.current() };
  }
}

module.exports = { StoragePaths, KINDS };
