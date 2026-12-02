<template>
  <Projector v-if="isProjector" />
  <Overlay v-else-if="isOverlay" />
  <Translator v-else-if="isTranslator" />
  <Selector v-else-if="isSelector" />
  <OverlayMenu v-else-if="isOverlayMenu" />
  <Glossary v-else-if="isGlossary" />
  <div v-else class="app">
    
    <aside class="rail">
      
      <div class="logo" title="MyGameScreenStudio">
        <img :src="logoUrl" alt="logo" />
      </div>

      <nav class="rail-nav">
        <button
          v-for="t in tabs"
          :key="t.id"
          :class="{ active: route === t.id }"
          :title="t.label"
          @click="go(t.id)"
        >
          <span class="ico">{{ t.icon }}</span>
          <span class="lbl">{{ t.label }}</span>
        </button>
        <button
          v-for="v in pluginViews"
          :key="v.key"
          :class="{ active: route === v.key }"
          :title="`${v.pluginName} · ${v.name}`"
          @click="go(v.key)"
        >
          <span class="ico">{{ v.icon }}</span>
          <span class="lbl">{{ v.name }}</span>
        </button>
      </nav>

      <div class="rail-tools">
        <button class="tool-btn" title="翻译器小窗（可置顶 / 穿透）" @click="toggleTranslator">
          <span class="ico">▤</span>
          <span class="lbl">翻译</span>
        </button>
      </div>

      <div class="rail-foot">
        <button class="theme-btn" :title="`主题：${themeLabel}`" @click.stop="themeOpen = !themeOpen">
          {{ themeIcon }}
        </button>
        <div v-if="themeOpen" class="theme-pop" @click.stop>
          <p class="pop-ttl">界面主题</p>
          <button
            v-for="t in themeOptions"
            :key="t.key"
            :class="{ active: themeKey === t.key }"
            :title="t.title || ''"
            @click="pickTheme(t)"
          >
            <span class="dot" :style="{ background: t.dot }" />
            <span class="pop-lbl">{{ t.label }}</span>
            <span v-if="themeKey === t.key" class="check">✓</span>
          </button>
          <button class="pop-more" @click="go('extensions')">更多主题…</button>
        </div>
        <span class="ver" :title="versionTitle">v{{ version }}</span>
      </div>
    </aside>

    <main>
      
      <Preview v-show="route === 'preview'" />
      <History v-show="route === 'history'" />
      <Settings v-show="route === 'settings'" />
      <Clipboard v-show="route === 'clipboard'" />
      <Extensions v-show="route === 'extensions'" />
      <PluginView
        v-if="pluginRoute"
        :key="pluginRoute.pluginId + '/' + pluginRoute.viewId"
        :plugin-id="pluginRoute.pluginId"
        :view-id="pluginRoute.viewId"
      />
    </main>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import Preview from "./views/Preview.vue";
import History from "./views/History.vue";
import Settings from "./views/Settings.vue";
import Overlay from "./views/Overlay.vue";
import Translator from "./views/Translator.vue";
import Projector from "./views/Projector.vue";
import Glossary from "./views/Glossary.vue";
import Selector from "./views/Selector.vue";
import OverlayMenu from "./views/OverlayMenu.vue";
import Extensions from "./views/Extensions.vue";
import Clipboard from "./views/Clipboard.vue";
import PluginView from "./views/PluginView.vue";
import logoUrl from "./assets/logo.png";
import { BUILTIN_THEMES, applyTheme as applyThemeVars } from "./utils/theme.js";

const tabs = [
  { id: "preview", label: "预览", icon: "▶" },
  { id: "history", label: "历史", icon: "☰" },
  { id: "settings", label: "设置", icon: "⚙" },
  { id: "clipboard", label: "剪贴板", icon: "❐" },
  { id: "extensions", label: "扩展", icon: "⧉" },
];


const customThemes = ref([]);
const pluginViews = ref([]);

const isProjector = /(^|#\/?)projector\b/i.test(location.hash || "");
const isOverlay = /(^|#\/?)overlay\b/i.test(location.hash || "");
const isTranslator = /(^|#\/?)translator\b/i.test(location.hash || "");
const isGlossary = /(^|#\/?)glossary\b/i.test(location.hash || "");
const isSelector = /(^|#\/?)selector\b/i.test(location.hash || "");
const isOverlayMenu = /(^|#\/?)overlaymenu\b/i.test(location.hash || "");

const offs = [];
const route = ref(normalize(location.hash));
const theme = ref("dark");
const customThemeId = ref("");
const themeOpen = ref(false);
const version = ref("0.0.0");
const versionTitle = ref("");

const themeOptions = computed(() => {
  const list = BUILTIN_THEMES.map((t) => ({
    key: t.id,
    id: t.id,
    label: t.label,
    dot: t.dot,
    custom: null,
    title: t.dark ? "深色底座" : "浅色底座",
  }));
  for (const t of customThemes.value) {
    list.push({
      key: `custom:${t.id}`,
      id: t.id,
      label: t.name,
      dot: (t.colors && t.colors["--accent"]) || "#888",
      custom: t,
      title: t.description || `${t.name}（自定义主题）`,
    });
  }
  return list;
});

const themeKey = computed(() => (customThemeId.value ? `custom:${customThemeId.value}` : theme.value));

const themeIcon = computed(() => {
  const found = themeOptions.value.find((t) => t.key === themeKey.value);
  if (found) return found.custom ? "✦" : found.id === "light" ? "☀" : "☾";
  return "☾";
});
const themeLabel = computed(() => {
  const found = themeOptions.value.find((t) => t.key === themeKey.value);
  return found ? found.label : "深色";
});

function normalize(hash) {
  const id = String(hash || "").replace(/^#\/?/, "");
  if (/^plugin\/[^/]+\/[^/]+$/.test(id)) return id;
  return tabs.some((t) => t.id === id) ? id : "preview";
}

const pluginRoute = computed(() => {
  const found = /^plugin\/([^/]+)\/([^/]+)$/.exec(route.value || "");
  return found ? { pluginId: found[1], viewId: found[2] } : null;
});

async function toggleTranslator() {
  try {
    await window.studio.translatorToggle?.();
  } catch { /* ignore */ }
}

function go(id) {
  location.hash = `#${id}`;
  themeOpen.value = false;
}

function applyTheme(next, custom = null) {
  theme.value = applyThemeVars(next, custom);
  customThemeId.value = custom ? custom.id : "";
}

async function saveTheme(nextTheme, nextCustomId) {
  try {
    await window.studio.setSettings({
      groupKey: "default",
      patch: { ui: { theme: nextTheme, customTheme: nextCustomId || "" } },
    });
  } catch {
  }
}

function pickTheme(option) {
  if (!option) return;
  if (option.custom) {
    const base = option.custom.dark === false ? "light" : "dark";
    applyTheme(base, option.custom);
    saveTheme(base, option.custom.id);
  } else {
    applyTheme(option.id, null);
    saveTheme(option.id, "");
  }
  themeOpen.value = false;
}

function closePop(evt) {
  if (!themeOpen.value) return;
  const el = evt.target;
  if (el && el.closest && el.closest(".rail-foot")) return;
  themeOpen.value = false;
}

onMounted(async () => {
  try {
    const cfg = await window.studio.getSettings("default");
    const nextTheme = cfg.ui?.theme === "light" ? "light" : "dark";
    applyTheme(nextTheme, null);
    customThemeId.value = cfg.ui?.customTheme || "";
  } catch {
    applyTheme("dark", null);
  }

  try {
    const list = await window.studio.extList?.();
    if (list && Array.isArray(list.themes)) customThemes.value = list.themes;
    if (list && Array.isArray(list.views)) pluginViews.value = list.views;
  } catch {
  }
  if (customThemeId.value) {
    const found = customThemes.value.find((t) => t.id === customThemeId.value);
    if (found) applyTheme(found.dark === false ? "light" : "dark", found);
  }

  try {
    const info = await window.studio.appInfo?.();
    if (info?.version) {
      version.value = info.version;
      versionTitle.value = `${info.name || "MyGameScreenStudio"} ${info.version}\nElectron ${info.electron} · Chromium ${info.chrome} · Node ${info.node}`;
    }
  } catch {
  }

  offs.push(
    window.studio.onTheme?.((next) => {
      const found = customThemeId.value
        ? customThemes.value.find((t) => t.id === customThemeId.value) || null
        : null;
      applyTheme(next, found);
    })
  );
  offs.push(window.studio.onThemeVars?.((payload) => {
    if (!payload) return;
    applyTheme(payload.theme, payload.custom || null);
    if (payload.custom) {
      const i = customThemes.value.findIndex((t) => t.id === payload.custom.id);
      if (i >= 0) customThemes.value.splice(i, 1, payload.custom);
      else customThemes.value.push(payload.custom);
    }
  }));
  offs.push(window.studio.onNavigate?.((target) => {
    route.value = normalize(`#${target}`);
    if (location.hash !== `#${route.value}`) location.hash = `#${route.value}`;
  }));

  const onThemesChanged = async () => {
    try {
      const list = await window.studio.extList?.();
      if (list && Array.isArray(list.themes)) customThemes.value = list.themes;
    if (list && Array.isArray(list.views)) pluginViews.value = list.views;
    } catch {
    }
  };
  window.addEventListener("mgs:themes-changed", onThemesChanged);
  offs.push(() => window.removeEventListener("mgs:themes-changed", onThemesChanged));

  if (isOverlay || isProjector || isGlossary || isTranslator || isSelector || isOverlayMenu) return;
  const onHash = () => {
    route.value = normalize(location.hash);
  };
  window.addEventListener("hashchange", onHash);
  offs.push(watch(route, (next) => {
    if (next === "settings") window.dispatchEvent(new CustomEvent("mgs:settings-enter"));
    if (next === "extensions") window.dispatchEvent(new CustomEvent("mgs:extensions-enter"));
  }));
  document.addEventListener("mousedown", closePop);
  offs.push(() => {
    window.removeEventListener("hashchange", onHash);
    document.removeEventListener("mousedown", closePop);
  });
});

onBeforeUnmount(() => {
  for (const off of offs.splice(0)) {
    try {
      off?.();
    } catch {
    }
  }
});

</script>

<style>
/* ================= 主题变量 =================
   内置只有 dark / light 两个底座（用户要"只留浅色跟深色"）。
   自定义主题由 扩展页 → 主题 管理，通过 ui:theme-vars 注入同名 CSS 变量覆盖这里。
   --accent-2 是"强调文字色"（译文、链接），两套底座都保证对比度。 */
:root,
html[data-theme="dark"] {
  color-scheme: dark;
  /* 中性黑灰：不带蓝调，避免大面积蓝黑发闷 */
  --bg: #0c0c0d;
  --bg-1: #131314;
  --bg-2: #1a1a1b;
  --panel: #141415;
  --panel-hover: #1e1e1f;
  --border: #2b2b2d;
  --line: #212122;
  --text: #ececec;
  --muted: #9c9c9e;
  --dim: #6f6f71;
  --accent: #5b8def;
  --accent-2: #a8bce8;
  --accent-soft: rgba(91, 141, 239, 0.14);
  --ok: #4cc38a;
  --warn: #d9b46a;
  --danger: #e5625f;
  --stage: #050506;
  --shadow: none;
  --shadow-sm: none;
  --radius: 10px;
  --radius-sm: 8px;
  --radius-lg: 12px;
}

html[data-theme="light"] {
  color-scheme: light;
  --bg: #f3f5f8;
  --bg-1: #ffffff;
  --bg-2: #f7f9fc;
  --panel: #ffffff;
  --panel-hover: #eef2f8;
  --border: #e1e6ee;
  --line: #ecf0f5;
  --text: #141a24;
  --muted: #586475;
  --dim: #8b95a4;
  --accent: #2f6bff;
  --accent-2: #1b4fd8;
  --accent-soft: rgba(47, 107, 255, 0.1);
  --ok: #10895a;
  --warn: #a86f13;
  --danger: #c9363b;
  --stage: #e9edf3;
  --shadow: none;
  --shadow-sm: none;
  --radius: 10px;
  --radius-sm: 8px;
  --radius-lg: 12px;
}

/* ================= 基础 ================= */
* {
  box-sizing: border-box;
}

html,
body,
#app {
  height: 100%;
}

body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: "Microsoft YaHei UI", "Segoe UI", system-ui, -apple-system, sans-serif;
  font-size: 13.5px;
  -webkit-font-smoothing: antialiased;
}

/* ================= 外壳：左侧 rail + 内容 ================= */
.app {
  height: 100%;
  display: flex;
  min-width: 0;
}

.rail {
  position: relative;
  flex: none;
  width: 78px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 14px 8px 12px;
  background: var(--bg-1);
  border-right: 1px solid var(--line);
  user-select: none;
}

.logo {
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  margin-bottom: 6px;
  overflow: hidden;
}

/* 应用内 logo 就是这张 svg；换掉 assets/logo.svg 即可（也可以直接改 <img> 的 src） */
.logo img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: contain;
}

.logo:hover img {
  transform: scale(1.04);
  transition: transform 0.15s ease;
}

.rail-nav {
  flex: 1;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.rail-nav button {
  width: 100%;
  height: 54px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 0;
  color: var(--muted);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.rail-nav button:hover {
  color: var(--text);
  background: var(--panel-hover);
}
.rail-nav button.active {
  color: var(--accent-2);
  background: var(--accent-soft);
  border-color: color-mix(in srgb, var(--accent) 30%, transparent);
}
.rail-nav .ico {
  font-size: 15px;
  line-height: 1;
}
.rail-nav .lbl {
  font-size: 11px;
  letter-spacing: 0.02em;
}

.rail-tools {
  display: grid;
  gap: 2px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--line);
}

.rail-tools .tool-btn {
  display: grid;
  justify-items: center;
  gap: 3px;
  height: 54px;
  width: 100%;
  border: 0;
  border-radius: var(--radius);
  background: transparent;
  color: var(--muted);
  font-size: 11px;
  cursor: pointer;
}

.rail-tools .tool-btn:hover {
  background: var(--panel-hover);
  color: var(--text);
}

.rail-tools .tool-btn .ico {
  font-size: 16px;
  line-height: 1;
}

.rail-foot {
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

/* 主题弹层底部：去扩展页管理更多主题 */
.pop-more {
  margin-top: 4px;
  padding-top: 8px !important;
  border-top: 1px solid var(--line) !important;
  color: var(--dim) !important;
  font-size: 11px;
}
.pop-more:hover {
  color: var(--accent) !important;
}


.ver {
  font-size: 10px;
  color: var(--dim);
  letter-spacing: 0.02em;
  cursor: default;
}

.theme-btn {
  width: 40px;
  height: 40px;
  font-size: 16px;
  color: var(--muted);
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: 10px;
  cursor: pointer;
}
.theme-btn:hover {
  color: var(--text);
  background: var(--panel-hover);
}

.theme-pop {
  position: absolute;
  left: calc(100% + 10px);
  bottom: 0;
  width: 170px;
  padding: 8px;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow);
  z-index: 80;
}
.pop-ttl {
  margin: 2px 4px 6px;
  font-size: 11px;
  color: var(--dim);
  letter-spacing: 0.06em;
}
.theme-pop button {
  width: 100%;
  height: 32px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px;
  color: var(--text);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
}
.theme-pop button:hover {
  background: var(--panel-hover);
}
.theme-pop button.active {
  border-color: color-mix(in srgb, var(--accent) 40%, transparent);
  background: var(--accent-soft);
}
.theme-pop .dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  flex: none;
  box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.25);
}
.pop-lbl {
  flex: 1;
  text-align: left;
  font-size: 12.5px;
}
.check {
  color: var(--accent-2);
  font-size: 12px;
}

main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

/* ================= 全局控件 ================= */
button {
  font-family: inherit;
  font-size: 12.5px;
  height: 30px;
  padding: 0 12px;
  color: var(--text);
  background: var(--bg-2);
  border: 1px solid var(--border);
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, transform 0.06s;
}
button:hover:not(:disabled) {
  background: var(--panel-hover);
}
button:active:not(:disabled) {
  transform: translateY(1px);
}
button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
button:focus-visible,
input:focus-visible,
select:focus-visible,
textarea:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--accent-soft);
  border-color: var(--accent);
}
button.primary {
  color: #fff;
  background: var(--accent);
  border-color: transparent;
}
button.danger {
  color: #fff;
  background: var(--danger);
  border-color: transparent;
}

input,
select,
textarea {
  font-family: inherit;
  font-size: 12.5px;
  color: var(--text);
  background: var(--bg-2);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 6px 9px;
  outline: none;
}
input[type="checkbox"],
input[type="range"] {
  padding: 0;
  accent-color: var(--accent);
}
input[type="range"] {
  height: auto;
  border: none;
  background: transparent;
}

::-webkit-scrollbar {
  width: 10px;
  height: 10px;
}
::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--border) 70%, transparent);
  border-radius: 6px;
  border: 3px solid transparent;
  background-clip: padding-box;
}
::-webkit-scrollbar-thumb:hover {
  background: var(--border);
  border: 3px solid transparent;
  background-clip: padding-box;
}
::-webkit-scrollbar-track {
  background: transparent;
}

</style>
