import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.join(root, "electron/renderer"),
  // file:// 下加载，必须用相对路径
  base: "./",
  plugins: [vue()],
  build: {
    outDir: path.join(root, "electron/renderer/dist"),
    emptyOutDir: true,
    target: "chrome120",
    sourcemap: true,
  },
  server: {
    port: 5199,
    strictPort: true,
  },
});
