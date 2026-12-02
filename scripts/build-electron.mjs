// 主进程打包：产出免安装目录（release/win-unpacked），用于快速验证 asar 与原生模块
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const cli = require.resolve("electron-builder/out/cli/cli.js");

try {
  console.log("[build-electron] electron-builder --dir …");
  execFileSync(process.execPath, [cli, "--dir", "--config", "electron-builder.yml"], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  console.log("[build-electron] 完成：release/win-unpacked");
} catch (err) {
  console.error("[build-electron] 失败：", err.message);
  process.exit(1);
}
