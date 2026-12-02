<template>
  <div class="wrap" :class="'layout-' + layout" :style="{ background: bgStyle, color: effectiveText, '--tx': effectiveText }" @contextmenu.prevent="openMenu">
    <header class="bar">
      <div class="bar-top">
        <span class="dot" :class="{ live: !waiting }" />
        <span class="title" title="双击切换置顶" @dblclick="toggleTop">翻译器</span>
        <span class="spacer" />
        <button class="ctrl" title="关闭" @click="close">✕</button>
      </div>
      <div class="bar-tools">
        <button class="ctrl" :class="{ on: autoEnabled }" :title="autoEnabled ? '自动翻译：开（点击关闭，只显示原文）' : '自动翻译：关（点字幕窗「强译」补单句）'" @click.stop="toggleAuto">自动</button>
        <button class="ctrl" :class="{ on: alwaysOnTop }" :title="alwaysOnTop ? '已置顶（点击取消）' : '点击置顶，浮在游戏上面'" @click.stop="toggleTop">置顶</button>
        <button class="ctrl" :class="{ on: passThrough }" :title="passThrough ? '穿透中：窗口不吃鼠标（Ctrl+Alt+L 或托盘菜单关回来）' : '鼠标穿透：让点击落到游戏上'" @click.stop="togglePassThrough">穿透</button>
        <button class="ctrl" title="在游戏画面上重新框选识别区域（不用回主界面）" @click.stop="pickRegion">选区</button>
        <button class="ctrl" :class="{ on: regionVisible }" :title="regionVisible ? '隐藏主界面上的选区框' : '显示主界面上的选区框'" @click.stop="toggleRegionVisible">选框</button>
        <button class="ctrl" :class="{ on: dictOpen }" title="查词（输入或选中原文）" @click.stop="toggleDict">查词</button>
        <button class="ctrl" title="强制重译这一句（跳过缓存、忽略自动翻译开关）" :disabled="!source" @click.stop="forceTranslate">强译</button>
        <button class="ctrl" title="复制原文 + 译文" @click.stop="copyText">复制</button>
        <button class="ctrl" :class="{ on: speaking }" title="朗读这句" @click.stop="speak">朗读</button>
        <button class="ctrl" :class="{ on: showRecent }" title="最近几句" @click.stop="showRecent = !showRecent">历史</button>
        <button class="ctrl" :class="{ on: opacityOpen }" title="窗口透明度" @click.stop="opacityOpen = !opacityOpen">透明</button>
        <button class="ctrl" title="字号 −" @click="bumpFont(-2)">A−</button>
        <button class="ctrl" title="字号 +" @click="bumpFont(2)">A+</button>
        <button class="ctrl" title="打开设置" @click.stop="openSettings">设置</button>
      </div>
    </header>

    <div v-if="opacityOpen" class="pop" @mousedown.stop>
      <span>透明度</span>
      <input type="range" min="0" max="1" step="0.05" :value="opacity" @input="setOpacity($event)" />
      <b>{{ Math.round(opacity * 100) }}%</b>
      <span class="sep">字色</span>
      <label class="color-pick" title="自定义文字颜色">
        <input type="color" :value="textColor" @input="setTextColor($event.target.value)" />
        <span class="color-dot" :style="{ background: textColor }" />
        <code>{{ textColor }}</code>
      </label>
    </div>

    <div v-if="dictOpen" class="dict" @mousedown.stop>
      <div class="dict-head">
        <input
          ref="dictInput"
          v-model="dictQuery"
          class="dict-input"
          placeholder="输入日语单词，回车查词"
          @keydown.enter.prevent="doLookup()"
          @keydown.esc.prevent="dictOpen = false"
        />
        <button class="mini" @click="doLookup()">查</button>
        <button class="mini" @click="dictOpen = false">×</button>
      </div>
      <p v-if="dictLoading" class="dim">查询中…</p>
      <template v-else-if="dictData">
        <p class="dict-word">
          <b>{{ dictData.word }}</b>
          <span v-if="dictData.reading" class="reading">{{ dictData.reading }}</span>
          <span v-for="p in (dictData.pos || []).slice(0, 3)" :key="p" class="chip">{{ p }}</span>
        </p>
        <p v-for="(m, i) in (dictData.meanings || []).slice(0, 4)" :key="i" class="dict-mean">{{ i + 1 }}. {{ m }}</p>
        <p v-if="!dictData.meanings || !dictData.meanings.length" class="dim">没有查到释义</p>
        <div v-if="dictData.meanings && dictData.meanings.length" class="dict-foot">
          <button v-if="dictData.source !== 'glossary'" class="mini" @click="addDictToGlossary">加入术语表</button>
          <span v-else class="dim">已在术语表</span>
          <span v-if="dictSaved" class="dim saved">已加入 ✓</span>
        </div>
      </template>
      <p v-else class="dim">输入一个词，或先在下方原文里划选再点「查词」</p>
    </div>

    <section v-if="layout === 'luna'" class="luna-body">
      <article v-for="(item, i) in lunaEntries" :key="item.id || ('cur' + i)" class="luna-item" :class="{ cur: i === 0 }">
        <p class="luna-tr" :style="{ fontSize: fontSize + 'px' }">{{ item.translation || item.source }}</p>
        <p v-if="item.source && item.source !== item.translation" class="luna-src">{{ item.source }}</p>
        <div class="luna-act">
          <button class="mini" type="button" @click.stop="copyOne(item)">复制</button>
        </div>
      </article>
      <p v-if="!lunaEntries.length" class="trans dim">等待识别…</p>
    </section>

    <section v-else class="body">
      <p v-if="translation" class="trans" :style="{ fontSize: fontSize + 'px' }">{{ translation }}</p>
      <p v-else-if="skipped" class="trans dim" :style="{ fontSize: fontSize + 'px' }">
        自动翻译已关 · 点上方「强译」翻这句
      </p>
      <p v-else-if="waiting" class="trans dim" :style="{ fontSize: fontSize + 'px' }">等待识别…</p>
      <p v-else class="trans warn" :style="{ fontSize: fontSize + 'px' }">
        翻译失败：到「设置 → 翻译」换个通道，或填一个 Key
      </p>

      <p
        v-if="source && source !== translation"
        class="src"
        :style="{ fontSize: Math.max(12, fontSize - 5) + 'px' }"
        @mouseup="lookupSelection"
      >
        {{ source }}
      </p>
    </section>

    <section v-if="showRecent" class="recent">
      <div class="recent-head">
        <span>最近 {{ recent.length }} 句</span>
        <span class="spacer" />
        <button class="mini" :disabled="!recent.length" @click.stop="clearRecent">清空</button>
      </div>
      <p v-if="!recent.length" class="empty">还没有历史，识别到字幕就会出现在这里</p>
      <p v-for="r in recent" :key="r.id" class="row" @click.stop="reuse(r)">
        <span class="r-trans">{{ r.translation || "…" }}</span>
        <span class="r-src">{{ r.source }}</span>
      </p>
    </section>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { applyCustomTheme } from "../utils/theme.js";

const source = ref("");
const translation = ref("");
const failed = ref(false);
const waiting = ref(true);
const skipped = ref(false);
const alwaysOnTop = ref(true);
const passThrough = ref(false);
const fontSize = ref(20);
const opacity = ref(0.92);
const opacityOpen = ref(false);
const textColor = ref("#ffffff");
const effectiveText = computed(() => {
  const raw = String(textColor.value || "");
  if (!/^#[0-9a-fA-F]{6}$/.test(raw)) return "#ffffff";
  const r = parseInt(raw.slice(1, 3), 16);
  const g = parseInt(raw.slice(3, 5), 16);
  const b = parseInt(raw.slice(5, 7), 16);
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (luma < 0.22 && Number(opacity.value) < 0.8) return "#ffffff";
  return raw;
});
const bgColor = ref("#0f1218");
const bgStyle = computed(() => {
  const hex = String(bgColor.value || "#0f1218");
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex);
  const [r, g, b] = m
    ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)]
    : [15, 18, 24];
  return `rgba(${r}, ${g}, ${b}, ${Math.min(Math.max(opacity.value, 0), 1)})`;
});
async function setTextColor(value) {
  if (!/^#[0-9a-fA-F]{6}$/.test(String(value || ""))) return;
  textColor.value = String(value).toLowerCase();
  await window.studio.translatorStyle({ textColor: textColor.value }).catch(() => {});
}
const regionVisible = ref(true);
const dictOpen = ref(false);
const dictQuery = ref("");
const dictData = ref(null);
const dictLoading = ref(false);
const dictInput = ref(null);
const dictSaved = ref(false);
let dictSeq = 0;
const recent = ref([]);
const layout = ref("bar");
const lunaEntries = computed(() => {
  const list = [];
  if (source.value || translation.value) list.push({ id: "cur", source: source.value, translation: translation.value });
  for (const one of recent.value) {
    if (one.source === source.value) continue;
    list.push(one);
  }
  return list.slice(0, 8);
});
const showRecent = ref(false);
const autoEnabled = ref(true);
const speaking = ref(false);

const offs = [];
let lastId = 0;

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme || "dark";
}

function pushRecent() {
  if (!source.value) return;
  const list = recent.value.filter((r) => r.id !== lastId);
  recent.value = [{ id: lastId, source: source.value, translation: translation.value }, ...list].slice(0, 6);
}

function onUpdate(entry) {
  if (!entry) return;
  lastId = entry.entryId || Date.now();
  if (entry.text) source.value = entry.text;
  if (entry.phase === "translated") {
    translation.value = entry.translatedText || "";
    failed.value = false;
    waiting.value = false;
    skipped.value = false;
    pushRecent();
  } else if (entry.phase === "failed") {
    translation.value = "";
    failed.value = true;
    waiting.value = false;
  } else if (entry.phase === "skipped") {
    translation.value = "";
    failed.value = false;
    waiting.value = true;
    skipped.value = true;
  } else {
    failed.value = false;
    waiting.value = true;
    skipped.value = false;
    translation.value = "";
  }
}

async function toggleTop() {
  const next = !alwaysOnTop.value;
  alwaysOnTop.value = next;
  try {
    await window.studio.translatorSetTop(next);
  } catch {
    alwaysOnTop.value = !next;
  }
}

async function togglePassThrough() {
  const next = !passThrough.value;
  try {
    await window.studio.translatorSetPassThrough?.(next);
    passThrough.value = next;
  } catch {
    passThrough.value = !next;
  }
}

async function bumpFont(delta) {
  const next = Math.min(Math.max(fontSize.value + delta, 12), 48);
  fontSize.value = next;
  try {
    await window.studio.translatorStyle({ fontSize: next, opacity: opacity.value });
  } catch {
  }
}

async function setOpacity(ev) {
  const next = Math.min(Math.max(Number(ev.target.value) || 0.92, 0.35), 1);
  opacity.value = next;
  try {
    await window.studio.translatorStyle({ fontSize: fontSize.value, opacity: next });
  } catch {
  }
}

async function openMenu() {
  try {
    await window.studio.translatorMenu();
  } catch {
  }
}

async function toggleAuto() {
  const next = !autoEnabled.value;
  autoEnabled.value = next;
  try {
    await window.studio.translateAuto?.(next);
  } catch {
    autoEnabled.value = !next;
  }
}

async function copyOne(item) {
  const text = [item.source, item.translation].filter(Boolean).join("\n");
  try {
    await window.studio.clipboardWrite?.(text);
  } catch {}
}

async function copyText() {
  const text = [source.value, translation.value].filter(Boolean).join("\n");
  if (!text) return;
  try {
    await window.studio.clipboardWrite?.(text);
  } catch {
  }
}

function speak() {
  const text = [translation.value, source.value].filter(Boolean).join("。");
  if (!text || typeof speechSynthesis === "undefined") return;
  if (speaking.value) {
    speechSynthesis.cancel();
    speaking.value = false;
    return;
  }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = /[\u3040-\u30ff]/.test(source.value) ? "ja-JP" : "zh-CN";
  u.onend = () => (speaking.value = false);
  u.onerror = () => (speaking.value = false);
  speaking.value = true;
  speechSynthesis.speak(u);
}

async function forceTranslate() {
  if (!source.value) return;
  try {
    await window.studio.translateForce?.({ text: source.value });
  } catch {
  }
}

async function pickRegion() {
  try {
    await window.studio.selectorOpen?.();
  } catch {
  }
}

async function toggleRegionVisible() {
  const next = !regionVisible.value;
  try {
    const res = await window.studio.setOcrRegionVisible?.(next);
    regionVisible.value = res && typeof res.visible === "boolean" ? res.visible : next;
  } catch {
  }
}

async function toggleDict() {
  dictOpen.value = !dictOpen.value;
  if (!dictOpen.value) return;
  await nextTick();
  dictInput.value?.focus();
}

function lookupSelection() {
  const sel = String(window.getSelection?.() || "").trim();
  if (!sel || sel.length > 24) return;
  dictQuery.value = sel;
  dictOpen.value = true;
  doLookup(sel);
}

async function doLookup(word) {
  const q = String(word || dictQuery.value || "").trim();
  if (!q) return;
  const seq = ++dictSeq;
  dictQuery.value = q;
  dictLoading.value = true;
  dictData.value = null;
  try {
    const res = await window.studio.dictLookup({ word: q, groupKey: "default" });
    if (seq !== dictSeq) return;
    dictData.value = res && res.ok ? res : null;
  } catch {
    if (seq !== dictSeq) return;
    dictData.value = null;
  } finally {
    if (seq === dictSeq) dictLoading.value = false;
  }
}

async function addDictToGlossary() {
  const d = dictData.value;
  if (!d) return;
  const source = String(d.word || dictQuery.value || "").trim();
  if (!source) return;
  const target = d.meanings && d.meanings.length ? d.meanings[0] : source;
  try {
    const res = await window.studio.upsertGlossary({
      groupKey: "default",
      entry: { source, target, note: "", category: "" },
    });
    if (res && res.ok === false) throw new Error(res.reason || "unknown");
    dictSaved.value = true;
    setTimeout(() => { dictSaved.value = false; }, 2000);
  } catch (err) {
    window.alert?.("加入术语表失败：" + (err && err.message ? err.message : err));
  }
}

function clearRecent() {
  recent.value = [];
}

function reuse(row) {
  if (!row) return;
  source.value = row.source;
  translation.value = row.translation || "";
  waiting.value = false;
  skipped.value = false;
  failed.value = false;
}

async function openSettings() {
  try {
    await window.studio.navigate?.("settings");
  } catch {
  }
}

function close() {
  window.studio.translatorClose?.();
}

onMounted(async () => {
  document.documentElement.classList.add("translator-mode");
  offs.push(window.studio.onTranslatorUpdate?.(onUpdate));
  offs.push(
    window.studio.onTranslatorState?.((s) => {
      if (s && s.layout) layout.value = s.layout === "luna" ? "luna" : "bar";
      if (!s) return;
      if (typeof s.alwaysOnTop === "boolean") alwaysOnTop.value = s.alwaysOnTop;
      if (typeof s.passThrough === "boolean") passThrough.value = s.passThrough;
      if (Number.isFinite(s.fontSize)) fontSize.value = s.fontSize;
      if (Number.isFinite(s.opacity)) opacity.value = s.opacity;
      if (typeof s.textColor === "string") textColor.value = s.textColor;
    })
  );
  offs.push(window.studio.onTheme?.(applyTheme));
  offs.push(
    window.studio.onThemeVars?.((payload) => {
      if (!payload) return;
      applyTheme(payload.theme || "dark");
      applyCustomTheme(payload.custom || null);
    })
  );
  offs.push(
    window.studio.onTranslateState?.((payload) => {
      if (payload && typeof payload.auto === "boolean") autoEnabled.value = payload.auto;
    })
  );

  try {
    const cfg = await window.studio.getSettings("default");
    applyTheme(cfg.ui?.theme || "dark");
    autoEnabled.value = cfg.translate ? cfg.translate.auto !== false : true;
    if (cfg.ocr && cfg.ocr.showRegion === false) regionVisible.value = false;
    try {
      const current = await window.studio.themeCurrent?.();
      applyCustomTheme(current?.custom || null);
    } catch {
    }
    const state = await window.studio.translatorStatus?.();
    if (state && state.layout) layout.value = state.layout === "luna" ? "luna" : "bar";
    if (state) {
      alwaysOnTop.value = state.alwaysOnTop !== false;
      passThrough.value = Boolean(state.passThrough);
      fontSize.value = state.fontSize || 20;
      opacity.value = state.opacity || 0.92;
    if (typeof state.textColor === "string") textColor.value = state.textColor;
    }
  } catch {
    applyTheme("dark");
  }
});

onBeforeUnmount(() => {
  document.documentElement.classList.remove("translator-mode");
  for (const off of offs) {
    try {
      off && off();
    } catch {
    }
  }
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
});

</script>

<style>
/* 翻译器是透明窗口：html/body 必须真的透明，否则主题底色会盖住 "透明" */
html.translator-mode,
html.translator-mode body {
  background: transparent !important;
  margin: 0;
  overflow: hidden;
}
</style>

<style scoped>
.wrap {
  height: 100vh;
  display: flex;
  flex-direction: column;
  /* 文字颜色由设置控制（--tx），背景由 bgStyle 动态生成 rgba，透明度只压背景 */
  color: var(--tx, #f2f5f9);
  overflow: hidden;
  background: #0f1218;
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-sizing: border-box;
  position: relative;
}

/* 工具栏两段式：标题行固定在上，按钮区在下方自动换行 */
.bar {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  height: auto;
  min-height: 36px;
  flex: 0 0 auto;
  padding: 0;
  /* 工具栏固定实色，不随透明度滑块变化 */
  background: #161b23;
  border-bottom: 1px solid var(--line);
  -webkit-app-region: drag;
  user-select: none;
}
.bar .ctrl {
  -webkit-app-region: no-drag;
  height: 22px;
  padding: 0 6px;
  font-size: 11px;
  line-height: 20px;
  white-space: nowrap;
  color: rgba(255, 255, 255, 0.72);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px;
  cursor: pointer;
}
.bar .ctrl:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.12);
}
.bar .ctrl.on {
  color: #ffd479;
  border-color: rgba(255, 212, 121, 0.4);
  background: rgba(255, 212, 121, 0.12);
}
.bar .ctrl:disabled {
  opacity: 0.4;
  cursor: default;
}
.spacer {
  flex: 1;
}
.title {
  font-size: 12px;
  letter-spacing: 0.04em;
  color: var(--muted);
  -webkit-app-region: no-drag;   /* 新增 */
  cursor: pointer;                /* 新增 */
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #e2b25f;
}
.dot.live {
  background: #45c98a;
}

.pop {
  position: absolute;
  right: 10px;
  top: 36px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 240px;
  padding: 8px 10px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.66);
  background: #161b23;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 9px;
}
.pop input[type="range"] {
  flex: 1;
  min-width: 0;
  accent-color: #4c8dff;
}
.pop b {
  min-width: 34px;
  text-align: right;
  color: #fff;
  font-weight: 500;
}

.dict {
  position: absolute;
  left: 8px;
  right: 8px;
  top: 38px;
  z-index: 15;
  max-height: calc(100% - 46px);
  overflow: auto;
  padding: 10px 12px;
  background: #161b23;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
}
.dict-head {
  display: flex;
  gap: 6px;
  margin-bottom: 8px;
}
.dict-input {
  flex: 1;
  height: 30px;
  padding: 0 9px;
  font-size: 12.5px;
  color: #fff;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 7px;
  outline: none;
}
.dict-input:focus {
  border-color: #4c8dff;
}
.dict-word {
  margin: 0 0 6px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
}
.reading {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.5);
}
.chip {
  padding: 1px 6px;
  font-size: 10.5px;
  border-radius: 999px;
  color: #9cc0ff;
  background: rgba(76, 141, 255, 0.14);
}
.dict-mean {
  margin: 2px 0;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.82);
}
.dict-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
.dict-foot .saved {
  color: #6fd98a;
}
.dim {
  color: rgba(255, 255, 255, 0.5);
  font-size: 12px;
}
.mini {
  height: 24px;
  padding: 0 9px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.75);
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 6px;
  cursor: pointer;
}
.mini:hover {
  color: #fff;
  border-color: rgba(255, 255, 255, 0.32);
}

.body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  padding: 12px 18px;
  overflow-y: auto;
}
.trans {
  margin: 0;
  line-height: 1.5;
  font-weight: 500;
  letter-spacing: 0.01em;
  text-shadow: none;
  color: inherit;
}
.trans.dim {
  color: inherit;
  opacity: 0.5;
  font-weight: 400;
}
.trans.warn {
  color: #ffb4a8;
  font-weight: 400;
}
.src {
  text-shadow: none;
  margin: 0;
  color: inherit;
  opacity: 0.72;
  line-height: 1.45;
  user-select: text;
  cursor: text;
}

.recent {
  flex: 0 0 auto;
  max-height: 34%;
  overflow-y: auto;
  padding: 6px 12px 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(0, 0, 0, 0.16);
}
.recent-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.45);
  padding: 2px 0 6px;
}
.recent .empty {
  margin: 4px 0 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
}
.recent .row {
  cursor: pointer;
  border-radius: 6px;
  padding: 4px 6px;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.recent .row:hover {
  background: rgba(255, 255, 255, 0.06);
}
.recent .r-trans {
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.8);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.recent .r-src {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.42);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

:global(html[data-theme="light"]) .wrap {
  background: rgba(250, 251, 253, 0.95);
  color: #1a1f26;
}
:global(html[data-theme="light"]) .trans {
  text-shadow: none;
}
:global(html[data-theme="light"]) .src {
  text-shadow: none;
  color: #596373;
}
:global(html[data-theme="light"]) .bar {
  /* 工具栏固定实色（浅色主题），不随透明度滑块变化 */
  background: #eef1f5;
}
:global(html[data-theme="light"]) .bar .ctrl {
  color: rgba(71, 80, 96, 0.62);
}
:global(html[data-theme="light"]) .title {
  color: #596373;
}
:global(html[data-theme="light"]) .recent {
  background: rgba(0, 0, 0, 0.03);
}
:global(html[data-theme="light"]) .recent .r-trans {
  color: #333b47;
}
:global(html[data-theme="light"]) .recent .r-src {
  color: #8a94a2;
}
:global(html[data-theme="light"]) .dict {
  background: #fff;
  border-color: #e1e6ee;
}
:global(html[data-theme="light"]) .dict-input {
  color: #141a24;
  background: #f7f9fc;
  border-color: #e1e6ee;
}
:global(html[data-theme="light"]) .dict-word,
:global(html[data-theme="light"]) .dict-mean {
  color: #141a24;
}

/* 文字颜色色块（透明度只压背景，字始终保持不透明） */
.pop .sep {
  margin-left: 6px;
  color: var(--muted, #97a3b4);
  font-size: 11px;
}

.pop .color-pick {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px 2px 4px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--panel-hover);
  cursor: pointer;
}
.color-pick input[type="color"] {
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
}
.color-pick .color-dot {
  display: none;
}
.color-pick code {
  font-size: 11px;
  color: var(--muted);
}
.swatch {
  width: 18px;
  height: 18px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.35);
  cursor: pointer;
}

.pop .swatch.on {
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.7);
}

.pop input[type="color"] {
  width: 26px;
  height: 20px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 5px;
  background: transparent;
}



.bar {
  /* 工具栏固定实色，不随透明度滑块变化 */
  background: #161b23;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.bar-top {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 8px;
  border-bottom: 1px solid var(--line);
}
.bar-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px;
  padding: 4px 6px;
}
.bar-top .spacer,
.bar-tools .spacer {
  flex: 1;
}

.bar .title { letter-spacing: 0.02em;
  flex: 0 0 auto;
  white-space: nowrap;
}
.bar .dot {
  flex: 0 0 auto;
}
.trans.dim,
.body .empty {
  color: var(--muted);
}
/* 统一主题层：与主界面共用设计变量，窗口自身的透明度只作用在 .wrap 的 background 上 */
.wrap {
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #0f1218;
}
.bar .ctrl {
  height: 24px;
  padding: 0 7px;
  font-size: 11.5px;
  line-height: 22px;
  letter-spacing: 0.02em;
  color: var(--muted);
  border: 1px solid transparent;
  border-radius: 6px;
}
.bar .ctrl:hover {
  color: var(--text);
  background: var(--panel-hover);
}
.bar .ctrl.on {
  color: var(--accent-2, var(--accent));
  border-color: color-mix(in srgb, var(--accent) 42%, transparent);
  background: var(--accent-soft);
}
.title {
  font-size: 12px;
  letter-spacing: 0.04em;
  color: var(--muted);
}
.dot {
  width: 6px;
  height: 6px;
  background: var(--dim);
}
.dot.live {
  background: var(--ok);
}
.pop,
.dict {
  background: color-mix(in srgb, var(--panel) 97%, transparent);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--muted);
}
.pop input[type="range"] {
  accent-color: var(--accent);
}
.pop b {
  color: var(--text);
  font-weight: 550;
}
.pop input[type="color"] {
  border: 1px solid var(--border);
  border-radius: 6px;
}
.pop .swatch.on {
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 60%, transparent);
}
.dict-input {
  height: 30px;
  color: var(--text);
  background: var(--bg-1);
  border: 1px solid var(--border);
  border-radius: 8px;
}
.dict-input:focus {
  border-color: var(--accent);
}
.dict-word,
.dict-mean {
  color: var(--text);
}
.reading,
.dict .dim {
  color: var(--dim);
}
.chip {
  color: var(--accent-2, var(--accent));
  background: var(--accent-soft);
}
.mini {
  height: 26px;
  padding: 0 10px;
  font-size: 11.5px;
  color: var(--muted);
  border: 1px solid var(--border);
  border-radius: 8px;
}
.mini:hover {
  color: var(--text);
  background: var(--panel-hover);
  border-color: var(--border);
}
.body {
  padding: 12px 16px;
}
.recent {
  border-top: 1px solid var(--line);
  background: color-mix(in srgb, var(--bg-2) 52%, transparent);
}
.recent-head {
  font-size: 11px;
  color: var(--dim);
}
.recent .empty {
  color: var(--dim);
}
.recent .row {
  border-radius: 8px;
  padding: 5px 7px;
}
.recent .row:hover {
  background: var(--panel-hover);
}
.recent .r-trans {
  color: var(--text);
}
.recent .r-src {
  color: var(--dim);
}
.layout-luna .bar-top {
  height: 24px;
}

.layout-luna .bar-tools {
  gap: 2px;
  padding-bottom: 4px;
}

.layout-luna .bar-tools .ctrl {
  height: 22px;
  padding: 0 6px;
  border: none;
  background: transparent;
  color: var(--muted);
}

.layout-luna .bar-tools .ctrl:hover {
  background: var(--panel-hover);
  color: var(--text);
}

.layout-luna .bar-tools .ctrl.on {
  background: var(--accent-soft);
  color: var(--accent-2);
}

.luna-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 10px 10px;
  display: grid;
  gap: 6px;
  align-content: start;
}

.luna-item {
  position: relative;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: color-mix(in srgb, var(--panel) 55%, transparent);
}

.luna-item.cur {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.luna-tr {
  margin: 0;
  line-height: 1.55;
  color: var(--tx);
}

.luna-src {
  margin: 4px 0 0;
  font-size: 0.78em;
  line-height: 1.5;
  color: var(--tx);
  opacity: 0.68;
}

.luna-act {
  position: absolute;
  right: 6px;
  top: 6px;
  opacity: 0;
  transition: opacity 0.14s ease;
}

.luna-item:hover .luna-act {
  opacity: 1;
}
.luna-body .trans {
  margin: 6px 4px;
  color: var(--tx);
  opacity: 0.62;
}
</style>