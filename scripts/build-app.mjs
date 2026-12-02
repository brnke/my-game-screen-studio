// 渲染层构建：真实调用 vite（Vue SFC → dist），不再空转
// 用法：node scripts/build-app.mjs [--dev]
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isDev = process.argv.includes("--dev");

try {
  await build({
    configFile: path.join(root, "vite.config.mjs"),
    mode: isDev ? "development" : "production",
    logLevel: "info",
    build: {
      minify: !isDev,
      sourcemap: isDev ? "inline" : true,
    },
  });
  console.log(`[build-app] 渲染层已构建 → electron/renderer/dist（${isDev ? "dev" : "prod"}）`);
} catch (err) {
  console.error("[build-app] 构建失败：", err && err.message ? err.message : err);
  process.exit(1);
}
