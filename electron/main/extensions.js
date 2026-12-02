"use strict";



const fs = require("fs");
const { pathToFileURL } = require("url");
const path = require("path");

const THEME_MAX_BYTES = 200 * 1024;
const PLUGIN_MAIN_MAX_BYTES = 1024 * 1024;
const COLOR_KEY = /^--[a-zA-Z0-9-]{1,40}$/;
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

function isObj(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function safeId(raw, fallback = "") {
  const id = String(raw == null ? "" : raw).trim();
  return ID_RE.test(id) ? id : fallback;
}

class ExtensionHost {

  constructor({ logger, root, seedDir, services } = {}) {
    this.logger = logger;
    this.root = root;
    this.seedDir = seedDir;
    this.services = typeof services === "function" ? services : () => ({});
    this.themesDir = path.join(root, "themes");
    this.pluginsDir = path.join(root, "plugins");
    this.stateFile = path.join(root, "plugins-state.json");
    this.disabled = new Set();
    this._loadState();

    this.themes = new Map();
    this.plugins = new Map();
    this.commands = new Map();
    this._seeded = false;
    this._listeners = new Map();
    this._disposers = new Map();
  }

  ensureDirs() {
    for (const dir of [this.root, this.themesDir, this.pluginsDir]) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch (err) {
        this.logger?.warn?.(`[ext] 创建目录失败 ${dir}：${err.message}`);
      }
    }
  }

  seedExamples() {
    if (this._seeded || !this.seedDir) return;
    this._seeded = true;
    const copy = (from, to) => {
      try {
        if (!fs.existsSync(from) || fs.existsSync(to)) return;
        this._copyTree(from, to);
        this.logger?.info?.(`[ext] 已放入示例：${path.basename(to)}`);
      } catch (err) {
        this.logger?.warn?.(`[ext] 拷示例失败：${err.message}`);
      }
    };
    const each = (dir, target, pick) => {
      try {
        if (!fs.existsSync(dir)) return;
        for (const name of fs.readdirSync(dir)) {
          if (!pick(name)) continue;
          copy(path.join(dir, name), path.join(target, name));
        }
      } catch (err) {
        this.logger?.warn?.(`[ext] 扫描示例失败：${err.message}`);
      }
    };
    each(path.join(this.seedDir, "themes"), this.themesDir, (n) => n.endsWith(".json"));
    each(path.join(this.seedDir, "plugins"), this.pluginsDir, (n) => !n.startsWith("."));
    copy(path.join(this.seedDir, "theme-sakura.json"), path.join(this.themesDir, "theme-sakura.json"));
    copy(path.join(this.seedDir, "plugin-timestamp"), path.join(this.pluginsDir, "plugin-timestamp"));
    this._upgradeSeededThemes();
  }

  _upgradeSeededThemes() {
    const roots = [path.join(this.seedDir, "themes"), this.seedDir];
    try {
      const shipped = [];
      for (const root of roots) {
        if (!fs.existsSync(root)) continue;
        for (const name of fs.readdirSync(root)) {
          if (!name.endsWith(".json")) continue;
          shipped.push(path.join(root, name));
        }
      }
      for (const src of shipped) {
        try {
          const data = JSON.parse(fs.readFileSync(src, "utf8"));
          const version = Number(data.version) || 0;
          if (!data.id || version <= 0) continue;
          const dst = path.join(this.themesDir, `${data.id}.json`);
          const alt = path.join(this.themesDir, path.basename(src));
          const target = fs.existsSync(dst) ? dst : fs.existsSync(alt) ? alt : null;
          if (!target) continue;
          const old = JSON.parse(fs.readFileSync(target, "utf8"));
          if ((Number(old.version) || 0) >= version) continue;
          fs.copyFileSync(src, target);
          this.logger?.info?.(`[ext] 主题已升级：${data.id} → v${version}`);
        } catch (err) {
          this.logger?.warn?.(`[ext] 主题升级失败：${path.basename(src)} ${err.message}`);
        }
      }
    } catch (err) {
      this.logger?.warn?.(`[ext] 扫描主题升级失败：${err.message}`);
    }
  }


  _copyTree(from, to) {
    if (fs.statSync(from).isDirectory()) {
      fs.mkdirSync(to, { recursive: true });
      for (const name of fs.readdirSync(from)) {
        this._copyTree(path.join(from, name), path.join(to, name));
      }
      return;
    }
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, fs.readFileSync(from));
  }


  loadThemes() {
    this.themes.clear();
    let files = [];
    try {
      files = fs.readdirSync(this.themesDir).filter((f) => f.toLowerCase().endsWith(".json"));
    } catch {
      return [];
    }
    for (const name of files) {
      const file = path.join(this.themesDir, name);
      try {
        const stat = fs.statSync(file);
        if (stat.size > THEME_MAX_BYTES) {
          this.logger?.warn?.(`[ext] 主题过大，已跳过：${name}`);
          continue;
        }
        const raw = JSON.parse(fs.readFileSync(file, "utf8"));
        if (!isObj(raw) || !isObj(raw.colors)) {
          this.logger?.warn?.(`[ext] 主题缺少 colors 对象：${name}`);
          continue;
        }
        const id = safeId(raw.id, path.basename(name, path.extname(name)));
        const colors = {};
        for (const [key, value] of Object.entries(raw.colors)) {
          if (!COLOR_KEY.test(key)) continue;
          if (typeof value !== "string" || value.length > 120) continue;
          colors[key] = value;
        }
        if (!Object.keys(colors).length) {
          this.logger?.warn?.(`[ext] 主题没有任何合法的 CSS 变量：${name}`);
          continue;
        }
        this.themes.set(id, {
          id,
          name: String(raw.name || id),
          description: String(raw.description || ""),
          author: String(raw.author || ""),
          version: String(raw.version || ""),
          dark: raw.dark !== false,
          colors,
          css: typeof raw.css === "string" ? raw.css.slice(0, THEME_MAX_BYTES) : "",
          file,
        });
      } catch (err) {
        this.logger?.warn?.(`[ext] 主题解析失败 ${name}：${err.message}`);
      }
    }
    return this.listThemes();
  }

  listThemes() {
    return [...this.themes.values()].map(({ file, ...rest }) => ({ ...rest, file }));
  }

  getTheme(id) {
    return this.themes.get(safeId(id)) || null;
  }


  loadPlugins() {
    this.commands.clear();
    this.plugins.clear();
    for (const id of [...this._disposers.keys()]) {
      const fns = this._disposers.get(id) || [];
      this._disposers.delete(id);
      for (const fn of fns) {
        try {
          fn();
        } catch (err) {
          this.logger?.warn?.(`[ext] 插件 ${id} 清理异常：${err && err.message ? err.message : err}`);
        }
      }
    }
    this._listeners.clear();

    let dirs = [];
    try {
      dirs = fs
        .readdirSync(this.pluginsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name);
    } catch {
      return [];
    }

    for (const dirName of dirs) {
      const dir = path.join(this.pluginsDir, dirName);
      const manifestFile = path.join(dir, "manifest.json");
      const entry = {
        id: safeId(dirName, dirName),
        name: dirName,
        version: "",
        description: "",
        author: "",
        dir,
        commands: [],
        error: "",
      };
      try {
        if (!fs.existsSync(manifestFile)) {
          entry.error = "缺少 manifest.json";
          this.plugins.set(entry.id, entry);
          continue;
        }
        const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
        if (!isObj(manifest)) throw new Error("manifest.json 不是对象");
        entry.id = safeId(manifest.id, entry.id);
        entry.name = String(manifest.name || entry.id);
        entry.version = String(manifest.version || "");
        entry.description = String(manifest.description || "");
        entry.author = String(manifest.author || "");
        entry.views = Array.isArray(manifest.views)
          ? manifest.views
              .filter((one) => isObj(one))
              .map((one) => ({
                id: safeId(one.id, ""),
                name: String(one.name || one.id || ""),
                icon: String(one.icon || "▣"),
                entry: String(one.entry || "ui.html"),
              }))
              .filter((one) => one.id && one.name)
              .slice(0, 8)
          : [];

        const mainFile = path.join(dir, String(manifest.main || "main.js"));
        if (!fs.existsSync(mainFile)) throw new Error("缺少入口文件 main.js");
        if (fs.statSync(mainFile).size > PLUGIN_MAIN_MAX_BYTES) throw new Error("插件入口文件过大");

        if (this.disabled.has(entry.id)) {
          entry.enabled = false;
          this.plugins.set(entry.id, entry);
          continue;
        }
        this.plugins.set(entry.id, entry);
        this._activate(entry, mainFile);
      } catch (err) {
        entry.error = err.message;
        this.plugins.set(entry.id, entry);
        this.logger?.warn?.(`[ext] 插件加载失败 ${dirName}：${err.message}`);
      }
    }
    return this.listPlugins();
  }

  _loadState() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.stateFile, "utf8"));
      const list = raw && Array.isArray(raw.disabled) ? raw.disabled : [];
      this.disabled = new Set(list.map((one) => safeId(one, "")).filter(Boolean));
    } catch {
      this.disabled = new Set();
    }
  }

  _saveState() {
    try {
      fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
      fs.writeFileSync(this.stateFile, JSON.stringify({ disabled: [...this.disabled] }, null, 2), "utf8");
      return true;
    } catch (err) {
      this.logger?.warn?.(`[ext] 保存插件状态失败：${err.message}`);
      return false;
    }
  }

  on(event, handler) {
    if (typeof handler !== "function") return () => {};
    const key = String(event);
    if (!this._listeners.has(key)) this._listeners.set(key, new Set());
    const set = this._listeners.get(key);
    set.add(handler);
    return () => set.delete(handler);
  }

  emit(event, ...args) {
    const set = this._listeners.get(String(event));
    if (!set || !set.size) return;
    for (const fn of [...set]) {
      try {
        fn(...args);
      } catch (err) {
        this.logger?.warn?.(`[ext] 事件 ${event} 处理器异常：${err && err.message ? err.message : err}`);
      }
    }
  }

  _trackDispose(entry, fn) {
    if (typeof fn !== "function") return false;
    if (!this._disposers.has(entry.id)) this._disposers.set(entry.id, []);
    this._disposers.get(entry.id).push(fn);
    return true;
  }

  _disposeEntry(entry) {
    const id = entry.id;
    for (const set of this._listeners.values()) {
      for (const fn of [...set]) {
        if (fn.__mgsPluginId === id) set.delete(fn);
      }
    }
    const fns = this._disposers.get(id) || [];
    this._disposers.delete(id);
    for (const fn of fns) {
      try {
        fn();
      } catch (err) {
        this.logger?.warn?.(`[ext] 插件 ${id} 清理异常：${err && err.message ? err.message : err}`);
      }
    }
  }

  listViews() {
    const out = [];
    for (const entry of this.plugins.values()) {
      if (entry.enabled === false) continue;
      for (const view of entry.views || []) {
        out.push({
          key: `plugin/${entry.id}/${view.id}`,
          pluginId: entry.id,
          pluginName: entry.name,
          id: view.id,
          name: view.name,
          icon: view.icon,
        });
      }
    }
    return out;
  }

  resolveView(rawPlugin, rawView) {
    const pluginId = safeId(rawPlugin, "");
    const viewId = safeId(rawView, "");
    const entry = this.plugins.get(pluginId);
    if (!entry) return { ok: false, reason: "插件不存在或未启用" };
    if (entry.enabled === false) return { ok: false, reason: "插件已停用（重启后生效）" };
    const view = (entry.views || []).find((one) => one.id === viewId);
    if (!view) return { ok: false, reason: "插件没有这个页面" };
    const file = path.resolve(entry.dir, view.entry);
    if (!file.startsWith(path.resolve(entry.dir) + path.sep)) return { ok: false, reason: "页面路径不合法" };
    if (!fs.existsSync(file)) return { ok: false, reason: "页面文件不存在：" + view.entry };
    return {
      ok: true,
      url: pathToFileURL(file).href,
      plugin: { id: entry.id, name: entry.name },
      view: { id: view.id, name: view.name },
    };
  }

  setPluginEnabled(rawId, enabled) {
    const id = safeId(rawId, "");
    if (!id) return { ok: false, reason: "插件 id 不合法" };
    if (enabled) this.disabled.delete(id);
    else this.disabled.add(id);
    this._saveState();
    const entry = this.plugins.get(id);
    if (entry) entry.enabled = Boolean(enabled);
    this.logger?.info?.(`[ext] 插件 ${id} 已${enabled ? "启用" : "停用"}（重启后生效）`);
    return { ok: true, id, enabled: Boolean(enabled), ...this.list() };
  }

  _apiFor(entry, settingsFile) {
    const host = this;
    const readSettings = () => {
      try {
        return JSON.parse(fs.readFileSync(settingsFile, "utf8")) || {};
      } catch {
        return {};
      }
    };
    return {
      plugin: { id: entry.id, name: entry.name, version: entry.version },
      log: (...args) => host.logger?.info?.(`[plugin:${entry.id}] ${args.map(String).join(" ")}`),
      warn: (...args) => host.logger?.warn?.(`[plugin:${entry.id}] ${args.map(String).join(" ")}`),
      notify: (message) => host._notify(entry, String(message == null ? "" : message)),
      command: (spec = {}) => host._registerCommand(entry, spec),
      getSetting: (key, fallback) => {
        const all = readSettings();
        return Object.prototype.hasOwnProperty.call(all, key) ? all[key] : fallback;
      },
      setSetting: (key, value) => {
        try {
          const all = readSettings();
          all[String(key)] = value;
          fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
          fs.writeFileSync(settingsFile, JSON.stringify(all, null, 2), "utf8");
          return true;
        } catch (err) {
          host.logger?.warn?.(`[plugin:${entry.id}] 保存设置失败：${err.message}`);
          return false;
        }
      },
      translate: async (text, options = {}) => {
        const { translation } = host.services() || {};
        if (!translation) return { ok: false, error: "translator-unavailable" };
        return translation.translate({ text: String(text || ""), groupKey: "default", ...options });
      },
      lookup: async (word, options = {}) => {
        const { dictionary } = host.services() || {};
        if (!dictionary) return { ok: false, error: "dict-unavailable" };
        return dictionary.lookup(String(word || ""), { groupKey: "default", ...options });
      },
      history: {
        recent: (limit = 200, groupKey = "default") => {
          const { history } = host.services() || {};
          if (!history) return [];
          try {
            return history.query({ groupKey, limit: Math.min(Math.max(Number(limit) || 200, 1), 5000) }) || [];
          } catch {
            return [];
          }
        },
        add: (entry2 = {}) => {
          const { history } = host.services() || {};
          if (!history) return null;
          try {
            return history.add(entry2);
          } catch {
            return null;
          }
        },
      },
      glossary: {
        list: (groupKey = "default") => {
          const { glossary } = host.services() || {};
          if (!glossary) return [];
          try {
            return glossary.list(groupKey) || [];
          } catch {
            return [];
          }
        },
      },
      exportFile: (name, text) => {
        const { documentsDir } = host.services() || {};
        const safe = String(name || "export.txt").replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
        const dir = path.join(documentsDir || entry.dir, "MyGameScreenStudio");
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, safe);
        fs.writeFileSync(file, String(text == null ? "" : text), "utf8");
        return file;
      },
      clipboard: {
        read: () => {
          const { clipboard } = host.services() || {};
          try {
            return clipboard ? clipboard.readText() : "";
          } catch {
            return "";
          }
        },
        write: (value) => {
          const { clipboard } = host.services() || {};
          try {
            if (clipboard) clipboard.writeText(String(value == null ? "" : value));
            return true;
          } catch {
            return false;
          }
        },
      },
      on: (event, handler) => {
        const off = host.on(event, handler);
        if (typeof handler === "function") handler.__mgsPluginId = entry.id;
        return off;
      },
      onDisable: (fn) => host._trackDispose(entry, fn),
      process: {
        foreground: () => {
          const { process: proc } = host.services() || {};
          try { return proc && proc.foreground ? proc.foreground() : ""; } catch { return ""; }
        },
        listWindowed: () => {
          const { process: proc } = host.services() || {};
          try { return proc && proc.listWindowed ? proc.listWindowed() : []; } catch { return []; }
        },
      },
      capture: {
        autoTarget: (opts = {}) => {
          const { capture } = host.services() || {};
          try { return capture && capture.autoTarget ? capture.autoTarget(opts) : { ok: false }; } catch { return { ok: false }; }
        },
      },
      enqueueTranslate: (job = {}) => {
        const { enqueueTranslate } = host.services() || {};
        try { return enqueueTranslate ? enqueueTranslate(job) : { ok: false }; } catch { return { ok: false }; }
      },
      overlay: {
        push: (entry2 = {}) => {
          const { overlayPush } = host.services() || {};
          try { return overlayPush ? overlayPush(entry2) : null; } catch { return null; }
        },
      },
      translator: {
        push: (entry2 = {}) => {
          const { translatorPush } = host.services() || {};
          try { return translatorPush ? translatorPush(entry2) : null; } catch { return null; }
        },
      },
      text: {
        push: (text2, opts = {}) => {
          const { textReceived } = host.services() || {};
          try { return textReceived ? textReceived(text2, opts) : { ok: false, error: "text-unavailable" }; } catch { return { ok: false, error: "text-unavailable" }; }
        },
      },
    };
  }

  _activate(entry, mainFile) {
    const mod = require(mainFile);
    const activate = typeof mod === "function" ? mod : mod && typeof mod.activate === "function" ? mod.activate : null;
    if (!activate) throw new Error("main.js 需要导出函数 activate(api)");
    const settingsFile = path.join(entry.dir, "settings.json");
    activate(this._apiFor(entry, settingsFile));
  }

  _registerCommand(entry, spec) {
    if (!isObj(spec)) throw new Error("api.command 需要一个对象");
    const id = safeId(spec.id, "");
    if (!id) throw new Error("命令缺少合法 id");
    if (typeof spec.run !== "function") throw new Error(`命令 ${id} 缺少 run 函数`);
    this.commands.set(`${entry.id}:${id}`, {
      pluginId: entry.id,
      id,
      title: String(spec.title || id),
      description: String(spec.description || ""),
      run: spec.run,
    });
    entry.commands.push({ id, title: String(spec.title || id), description: String(spec.description || "") });
  }

  _notify(entry, message) {
    this.logger?.info?.(`[plugin:${entry.id}] ${message}`);
    this.onNotify?.(entry, message);
  }

  listPlugins() {
    return [...this.plugins.values()].map(({ dir, ...rest }) => ({ ...rest, dir }));
  }

  async runCommand(pluginId, commandId, args = {}) {
    const key = `${safeId(pluginId)}:${safeId(commandId)}`;
    const cmd = this.commands.get(key);
    if (!cmd) return { ok: false, error: "command-not-found", key };
    try {
      const result = await cmd.run(args);
      return { ok: true, result: result === undefined ? null : result, pluginId: cmd.pluginId, commandId: cmd.id };
    } catch (err) {
      this.logger?.error?.(`[plugin:${cmd.pluginId}] 命令 ${cmd.id} 执行失败：${err && err.stack ? err.stack : err}`);
      return { ok: false, error: err.message, pluginId: cmd.pluginId, commandId: cmd.id };
    }
  }

  removeTheme(rawId) {
    const id = safeId(rawId, "");
    if (!id) return { ok: false, error: "invalid-id" };
    const file = path.join(this.themesDir, `${id}.json`);
    if (!fs.existsSync(file)) return { ok: false, error: "not-found" };
    try {
      fs.unlinkSync(file);
      this.loadThemes();
      this.logger?.info?.(`[ext] 已删除主题：${id}`);
      return { ok: true, id, ...this.list() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  removePlugin(rawId) {
    const id = safeId(rawId, "");
    if (!id) return { ok: false, error: "invalid-id" };
    const entry = this.plugins.get(id);
    if (!entry) return { ok: false, error: "not-found" };
    try {
      fs.rmSync(entry.dir, { recursive: true, force: true });
    } catch (err) {
      return { ok: false, error: err.message };
    }
    for (const key of [...this.commands.keys()]) {
      if (key.startsWith(`${id}:`)) this.commands.delete(key);
    }
    this._disposeEntry(entry);
    this.plugins.delete(id);
    this.logger?.info?.(`[ext] 已删除插件：${id}`);
    return { ok: true, id, ...this.list() };
  }

  reload() {
    return { themes: this.loadThemes(), plugins: this.loadPlugins() };
  }

  list() {
    return {
      root: this.root,
      themesDir: this.themesDir,
      pluginsDir: this.pluginsDir,
      themes: this.listThemes(),
      plugins: this.listPlugins(),
      views: this.listViews(),
    };
  }
}

module.exports = { ExtensionHost, safeId };
