<template>
  <section class="ext">
    <header class="hd">
      <div>
        <h2>
          扩展
          <HelpTip
            text="主题和插件都放在用户数据目录里，升级/重装不会覆盖。改完点「重新加载」即可生效，不用重启。"
            :width="320"
          />
        </h2>
      </div>
      <div class="hd-actions">
        <button type="button" @click="reload">重新加载</button>
        <button type="button" @click="openFolder('root')">打开扩展文件夹</button>
      </div>
    </header>

    <p v-if="error" class="bad">{{ error }}</p>

    
    <section class="card">
      <div class="card-hd">
        <h3>
          主题
          <HelpTip
            text="内置只有深色 / 浅色两套底座。自定义主题是一个 json 文件：colors 写一组 CSS 变量（--bg、--text、--accent…）换颜色；css 字段还能改布局（隐藏/移动按钮、调整间距、改字号），放在 extensions/themes/ 下；点「应用」后所有窗口一起换。"
            :width="340"
          />
        </h3>
        <div class="card-actions">
          <button type="button" class="mini" @click="openFolder('themes')">打开主题文件夹</button>
        </div>
      </div>

      <div class="theme-grid">
        <button
          v-for="t in builtin"
          :key="t.id"
          type="button"
          class="theme-card"
          :class="{ active: !customThemeId && theme === t.id }"
          @click="applyBuiltin(t.id)"
        >
          <span class="swatch" :style="{ background: t.dot }" />
          <span class="t-name">{{ t.label }}</span>
          <span class="t-tag">内置</span>
          <span v-if="!customThemeId && theme === t.id" class="t-check">✓</span>
        </button>

        <button
          v-for="t in customThemes"
          :key="t.id"
          type="button"
          class="theme-card"
          :class="{ active: customThemeId === t.id }"
          :title="t.description || t.file"
          @click="applyCustom(t)"
          @contextmenu.prevent="removeTheme(t.id)"
        >
          <span class="swatch" :style="{ background: t.colors['--accent'] || '#888' }" />
          <span class="t-name">{{ t.name }}</span>
          <span class="t-tag" :class="{ dark: t.dark }">{{ t.dark ? "深" : "浅" }}</span>
          <span v-if="customThemeId === t.id" class="t-check">✓</span>
          <span class="t-del" title="删除这个主题">✕</span>
        </button>
      </div>

      <p v-if="!customThemes.length" class="empty">
        还没有自定义主题。打开主题文件夹会看到一个 <code>theme-sakura.json</code> 示例，照着改名字和颜色就行。
      </p>
      <p v-else class="hint">
        当前自定义主题：<b>{{ customThemeName || "无" }}</b>
        <button v-if="customThemeId" type="button" class="mini" @click="clearCustom">恢复内置主题</button>
      <button
        v-if="customThemeId"
        type="button"
        class="mini del"
        @click="removeTheme(customThemeId)"
      >
        删除当前自定义主题
      </button>
      </p>
    </section>

    
    <section class="card">
      <div class="card-hd">
        <h3>
          插件
          <HelpTip
            text="插件是 extensions/plugins/<id>/ 下的一个文件夹，含 manifest.json 和 main.js。插件在主进程里运行，能调用本程序的翻译/查词能力，也能注册按钮。只放你信任的插件。"
            :width="340"
          />
        </h3>
        <div class="card-actions">
          <button type="button" class="mini" @click="openFolder('plugins')">打开插件文件夹</button>
        </div>
      </div>
      <p class="hint">
        <b>只放你信任的插件</b>。
      </p>

      <div v-if="!plugins.length" class="empty">
        还没有插件。打开插件文件夹会看到一个 <code>plugin-timestamp</code> 示例：它会注册一个「插入时间戳」按钮。
      </div>

      <article
        v-for="(p, idx) in plugins"
        v-show="showAllPlugins || idx < 2"
        :key="p.id"
        class="plug"
        :class="{ bad: Boolean(p.error) }"
      >
        <div class="plug-hd">
          <b>{{ p.name }}</b>
          <span class="ver">v{{ p.version || "0.0.0" }}</span>
          <span v-if="p.author" class="author">by {{ p.author }}</span>
          <span class="grow" />
          <button
            type="button"
            class="sw"
            :class="{ on: p.enabled !== false }"
            :title="p.enabled === false ? '点一下启用（重启软件后生效）' : '点一下停用（重启软件后生效）'"
            @click="togglePlugin(p)"
          >
            <span class="knob" />{{ p.enabled === false ? "已停用" : "已启用" }}
          </button>
          <span class="pid">{{ p.id }}</span>
        </div>
        <p v-if="p.error" class="bad">加载失败：{{ p.error }}</p>
        <p v-else-if="p.description" class="desc">{{ p.description }}</p>
        <div v-if="p.commands && p.commands.length" class="cmds">
          <button
            v-for="c in p.commands"
            :key="c.id"
            type="button"
            class="mini"
            :disabled="running === `${p.id}:${c.id}`"
            :title="c.description || ''"
            @click="runCommand(p, c)"
          >
            {{ running === `${p.id}:${c.id}` ? "执行中…" : c.title }}
          </button>
        </div>
        <p v-if="pluginMsg[p.id]" class="hint">{{ pluginMsg[p.id] }}</p>
        <div class="plug-foot">
          <button type="button" class="mini del" @click="removePlugin(p)">删除插件</button>
        </div>
      </article>

      <div v-if="plugins.length > 2" class="fold">
        <button type="button" class="mini" @click="showAllPlugins = !showAllPlugins">
          {{ showAllPlugins ? "收起插件" : `展开全部插件（${plugins.length}）` }}
        </button>
      </div>
    </section>

    <section class="card">
        <h3>
          怎么写
          <HelpTip
            text="完整格式、可用的 API、最小示例都在项目里的 docs/extensions-guide.md；应用里也能通过「打开扩展文件夹」看到可以直接改的示例文件。改完点上面的「重新加载」。"
            :width="340"
          />
        </h3>
      <p class="hint">
        扩展目录：<code>{{ root || "（读取中…）" }}</code>
      </p>
    </section>

    <transition name="fade">
      <p v-if="toast" class="toast">{{ toast }}</p>
    </transition>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { BUILTIN_THEMES, applyTheme } from "../utils/theme.js";
import HelpTip from "../components/HelpTip.vue";

const builtin = BUILTIN_THEMES;
const themes = ref([]);
const plugins = ref([]);
const root = ref("");
const theme = ref("dark");
const customThemeId = ref("");
const error = ref("");
const toast = ref("");
const running = ref("");
const showAllPlugins = ref(false);
const pluginMsg = reactive({});

let toastTimer = 0;
let offs = [];

const customThemes = computed(() => themes.value);

const customThemeName = computed(() => {
  const found = themes.value.find((t) => t.id === customThemeId.value);
  return found ? found.name : "";
});

function flash(msg) {
  toast.value = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.value = "";
  }, 1800);
}

async function load() {
  error.value = "";
  try {
    const [list, current] = await Promise.all([
      window.studio.extList?.(),
      window.studio.themeCurrent?.().catch(() => null),
    ]);
    if (list) {
      root.value = list.root || "";
      themes.value = Array.isArray(list.themes) ? list.themes : [];
      plugins.value = Array.isArray(list.plugins) ? list.plugins : [];
    }
    if (current) {
      theme.value = current.theme === "light" ? "light" : "dark";
      customThemeId.value = current.custom ? current.custom.id : "";
    } else {
      const cfg = await window.studio.getSettings?.("default");
      theme.value = cfg?.ui?.theme === "light" ? "light" : "dark";
      customThemeId.value = cfg?.ui?.customTheme || "";
    }
  } catch (err) {
    error.value = `读取扩展失败：${err.message || err}`;
  }
}

async function saveTheme(patch) {
  try {
    await window.studio.setSettings({ groupKey: "default", patch: { ui: patch } });
  } catch (err) {
    error.value = `保存主题失败：${err.message || err}`;
  }
}

async function applyBuiltin(id) {
  theme.value = id;
  customThemeId.value = "";
  applyTheme(id, null);
  await saveTheme({ theme: id, customTheme: "" });
  flash(`已切换到${id === "light" ? "浅色" : "深色"}主题`);
}

async function applyCustom(t) {
  theme.value = t.dark === false ? "light" : "dark";
  customThemeId.value = t.id;
  applyTheme(theme.value, t);
  await saveTheme({ theme: theme.value, customTheme: t.id });
  flash(`已应用主题：${t.name}`);
}

async function clearCustom() {
  await applyBuiltin(theme.value);
}

async function togglePlugin(plugin) {
  const next = plugin.enabled === false;
  try {
    const res = await window.studio.extPluginEnable?.({ id: plugin.id, enabled: next });
    if (!res || !res.ok) {
      pluginMsg[plugin.id] = `切换失败：${(res && (res.reason || res.error)) || "未知原因"}`;
      return;
    }
    plugins.value = res.plugins || [];
    pluginMsg[plugin.id] = next ? "已启用，重启软件后生效" : "已停用，重启软件后生效";
  } catch (err) {
    pluginMsg[plugin.id] = `切换失败：${err.message || err}`;
  }
}

async function removePlugin(plugin) {
  if (!window.confirm(`删除插件「${plugin.name}」？\n会连同它所在的文件夹一起删掉，之后可以从扩展文件夹重新放回来。`)) return;
  try {
    const res = await window.studio.extPluginRemove?.({ id: plugin.id });
    if (!res || !res.ok) {
      flash(`删除失败：${(res && res.error) || "未知原因"}`);
      return;
    }
    await reload();
    flash("插件已删除");
  } catch (err) {
    flash(`删除失败：${err.message || err}`);
  }
}

async function removeTheme(id) {
  if (!window.confirm("删除这个自定义主题？内置的深色/浅色不受影响。")) return;
  try {
    const res = await window.studio.extThemeRemove?.({ id });
    if (!res || !res.ok) {
      flash(`删除失败：${(res && res.error) || "未知原因"}`);
      return;
    }
    if (customThemeId.value === id) await clearCustom();
    await reload();
    flash("主题已删除");
  } catch (err) {
    flash(`删除失败：${err.message || err}`);
  }
}

async function reload() {
  try {
    const res = await window.studio.extReload?.();
    if (res) {
      themes.value = res.themes || [];
      plugins.value = res.plugins || [];
      if (res.current) {
        theme.value = res.current.theme;
        customThemeId.value = res.current.custom ? res.current.custom.id : "";
      }
    }
    flash("已重新加载主题与插件");
    window.dispatchEvent(new CustomEvent("mgs:themes-changed"));
  } catch (err) {
    error.value = `重新加载失败：${err.message || err}`;
  }
}

async function openFolder(which) {
  try {
    const res = await window.studio.extOpenFolder?.(which);
    if (res && res.ok === false) error.value = `打开文件夹失败：${res.reason}`;
  } catch (err) {
    error.value = `打开文件夹失败：${err.message || err}`;
  }
}

async function runCommand(plugin, command) {
  const key = `${plugin.id}:${command.id}`;
  if (running.value) return;
  running.value = key;
  try {
    const res = await window.studio.extCommand?.({ pluginId: plugin.id, commandId: command.id, args: {} });
    if (res && res.ok) {
      pluginMsg[plugin.id] = res.result == null ? "已执行" : `返回：${JSON.stringify(res.result)}`;
    } else {
      pluginMsg[plugin.id] = `执行失败：${(res && res.error) || "未知原因"}`;
    }
  } catch (err) {
    pluginMsg[plugin.id] = `执行失败：${err.message || err}`;
  } finally {
    running.value = "";
  }
}

onMounted(async () => {
  await load();
  const onEnter = () => load();
  window.addEventListener("mgs:extensions-enter", onEnter);
  offs.push(() => window.removeEventListener("mgs:extensions-enter", onEnter));
  offs.push(window.studio.onExtNotify?.((payload) => flash(`${payload.plugin || "插件"}：${payload.message}`)) || (() => {}));
  offs.push(window.studio.onThemeVars?.((payload) => {
    if (!payload) return;
    theme.value = payload.theme === "light" ? "light" : "dark";
    customThemeId.value = payload.custom ? payload.custom.id : "";
    applyTheme(theme.value, payload.custom || null);
  }) || (() => {}));
});

onBeforeUnmount(() => {
  clearTimeout(toastTimer);
  for (const off of offs.splice(0)) {
    try {
      off?.();
    } catch {
    }
  }
});

</script>

<style scoped>
.ext {
  padding: 22px 26px 40px;
  overflow-y: auto;
  height: 100%;
  position: relative;
}
.hd {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 14px;
}
.hd h2 {
  margin: 0 0 4px;
  font-size: 17px;
  letter-spacing: 0.02em;
}
.sub {
  margin: 0;
  color: var(--muted);
  font-size: 12.5px;
}
.hd-actions {
  margin-left: auto;
  display: flex;
  gap: 8px;
}
.card {
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 16px 18px;
  margin-bottom: 14px;
}
.card-hd {
  display: flex;
  align-items: center;
  gap: 12px;
}
.card-hd h3,
.card h3 {
  margin: 0 0 6px;
  font-size: 13.5px;
  letter-spacing: 0.04em;
  color: var(--text);
}
.card-actions {
  margin-left: auto;
}
.hint {
  margin: 6px 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}
.hint code,
.empty code {
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 0 4px;
  font-size: 11.5px;
}
.bad {
  color: var(--danger);
  font-size: 12px;
  margin: 6px 0;
}
.empty {
  margin: 10px 0 0;
  color: var(--dim);
  font-size: 12px;
  line-height: 1.7;
}
.theme-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
  margin-top: 10px;
}
.t-del {
  margin-left: 2px;
  font-size: 11px;
  color: var(--dim);
  opacity: 0;
  transition: opacity 0.12s;
}
.theme-card:hover .t-del {
  opacity: 0.75;
}
.theme-card .t-del:hover {
  opacity: 1;
  color: var(--danger);
}

.theme-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: 10px;
  color: var(--text);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.15s, background 0.15s;
}
.theme-card:hover {
  border-color: var(--border);
  background: var(--panel-hover);
}
.theme-card.active {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent-soft) inset;
}
.swatch {
  width: 16px;
  height: 16px;
  border-radius: 5px;
  flex: none;
}
.t-name {
  font-size: 12.5px;
}
.t-tag {
  font-size: 10.5px;
  color: var(--dim);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 0 6px;
}
.t-check {
  margin-left: auto;
  color: var(--accent);
}
.plug {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 10px 12px;
  margin-top: 10px;
  background: var(--bg-2);
}
.plug.bad {
  border-color: color-mix(in srgb, var(--danger) 55%, var(--line));
}
.plug-hd {
  display: flex;
  align-items: center;
  gap: 8px;
}
.plug-hd b {
  font-size: 12.5px;
}
.ver {
  font-size: 10.5px;
  color: var(--dim);
}
.author {
  font-size: 10.5px;
  color: var(--dim);
}
.grow {
  flex: 1;
}
.pid {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10.5px;
  color: var(--dim);
}
.desc {
  margin: 6px 0 0;
  color: var(--muted);
  font-size: 12px;
}
.cmds {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}
.mini {
  font-size: 11.5px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--line);
  background: var(--bg-1);
  color: var(--text);
  cursor: pointer;
}
.mini:hover {
  border-color: var(--border);
  background: var(--panel-hover);
}
.mini:disabled {
  opacity: 0.55;
  cursor: default;
}
.toast {
  position: fixed;
  left: 50%;
  bottom: 26px;
  transform: translateX(-50%);
  background: var(--panel);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px 14px;
  font-size: 12px;
  box-shadow: var(--shadow);
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.18s;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

</style>
