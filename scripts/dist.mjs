// 产出 Windows NSIS 图形化安装包（release/*-setup.exe）
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

// 不能用 npx.cmd：Node 20+ 在 Windows 上禁止不带 shell 直接 spawn .cmd（EINVAL）
const cli = require.resolve("electron-builder/out/cli/cli.js");

try {
  console.log("[dist] electron-builder --win …（按 electron-builder.yml 的 target 列表：NSIS 安装包 + 绿色版 zip）");
  execFileSync(process.execPath, [cli, "--win", "--config", "electron-builder.yml"], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  console.log("[dist] 完成：release/MyGameScreenStudio-<version>-x64.exe（安装包）");
  console.log("[dist]       release/MyGameScreenStudio-<version>-x64.zip（绿色版，解压即用）");
} catch (err) {
  console.error("[dist] 打包失败：", err.message);
  process.exit(1);
}
