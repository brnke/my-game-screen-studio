
// 环境版本自检：Node / Electron / 原生依赖 ABI
import { execSync } from "node:child_process";

function safe(cmd) {
  try {
    return execSync(cmd, { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "未检测到";
  }
}

console.log("node:", process.version);
console.log("npm:", safe("npm -v"));
console.log("electron:", safe("npx electron --version"));
console.log("[check-versions] 提示：uiohook-napi 需与 Electron ABI 匹配，必要时执行 electron-rebuild。");
