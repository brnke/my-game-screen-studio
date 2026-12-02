
// 冒烟测试：校验目录结构 / 入口文件 / 关键常量可加载
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, "..");

const required = [
  "package.json",
  "electron/main/index.js",
  "electron/preload/preload.js",
  "shared/constants.js",
  "electron/renderer/views/Preview.vue",
];

let failed = false;
for (const rel of required) {
  const ok = existsSync(path.join(root, rel));
  console.log(ok ? "✓" : "✗", rel);
  if (!ok) failed = true;
}

const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
if (pkg.main !== "electron/main/index.js") {
  console.warn("✗ package.json main 入口不符");
  failed = true;
}

process.exit(failed ? 1 : 0);
