const os = require("os");
const { app } = require("electron");

function safe(fn, fallback = null) {
  try { return fn(); } catch (e) {
    return { error: e?.message ? String(e.message) : String(e) };
  }
}

function collectDiagnostics({ perf, sourceManager, store, preflight }) {
  return {
    schema: 1,
    generatedAt: new Date().toISOString(),
    env: {
      appVersion: app.getVersion(),
      isPackaged: app.isPackaged,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release(),
    },
    source: safe(() => sourceManager.status()),   // 含 sourceType / windowState / hdcp
    preflight: safe(() => preflight?.status?.()), // OCR 语言包 / DPI
    groups: safe(() => store.listGroups(), []),
    perf: safe(() => perf.summary()),             // 纯读、不 reset
  };
}

module.exports = { collectDiagnostics };