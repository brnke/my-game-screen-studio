<template>
  <div class="om" @mousedown.stop>
    <label class="mrow">
      <span>不透明度</span>
      <input
        type="range"
        min="0.15"
        max="1"
        step="0.05"
        :value="s.opacity"
        @input="setOpacity($event)"
      />
      <b>{{ Math.round(s.opacity * 100) }}%</b>
    </label>

    <label class="mrow">
      <span>底色</span>
      <input type="color" :value="s.bgColor" @input="setBgColor($event)" />
      <button class="mini" @click="resetBg">透明</button>
    </label>

    <div class="mrow">
      <span>字号</span>
      <button class="mini" @click="bump(-2)">A−</button>
      <b>{{ s.fontSize }}</b>
      <button class="mini" @click="bump(2)">A+</button>
    </div>

    <div class="mrow">
      <span>窗口</span>
      <button class="mini" @click="resize(-140, -70)">缩小</button>
      <button class="mini" @click="resize(140, 70)">放大</button>
      <button class="mini" @click="reset">重置</button>
    </div>

    <label class="mrow">
      <span>显示原文</span>
      <input type="checkbox" :checked="s.showSource" @change="toggleSource" />
    </label>

    <label class="mrow">
      <span>自动翻译</span>
      <input type="checkbox" :checked="auto" @change="toggleAuto" />
    </label>

    <div class="mrow nav">
      <button class="mini" @click="openSettings">打开设置</button>
      <button class="mini" @click="openHistory">台词历史</button>
    </div>
    <div class="mrow nav">
      <button class="mini" @click="hideOverlay">隐藏字幕窗</button>
      <button class="mini ghost" @click="close">关闭</button>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, reactive, ref } from "vue";

const s = reactive({ opacity: 0.62, bgColor: "#000000", fontSize: 20, showSource: true });
const auto = ref(true);
let offMenu = null;

function apply(payload) {
  if (!payload) return;
  const src = payload.settings || payload;
  if (src) {
    if (Number.isFinite(src.opacity)) s.opacity = src.opacity;
    if (typeof src.bgColor === "string") s.bgColor = src.bgColor;
    if (Number.isFinite(src.fontSize)) s.fontSize = src.fontSize;
    if (typeof src.showSource === "boolean") s.showSource = src.showSource;
  }
  if (typeof payload.auto === "boolean") auto.value = payload.auto;
}

async function setOpacity(ev) {
  s.opacity = Number(ev.target.value);
  await window.studio.overlaySetStyle?.({ opacity: s.opacity }).catch(() => {});
}

async function setBgColor(ev) {
  s.bgColor = ev.target.value;
  await window.studio.overlaySetStyle?.({ bgColor: s.bgColor }).catch(() => {});
}

async function resetBg() {
  s.bgColor = "#000000";
  await window.studio.overlaySetStyle?.({ bgColor: s.bgColor }).catch(() => {});
}

async function bump(delta) {
  s.fontSize = Math.min(Math.max(s.fontSize + delta, 12), 48);
  await window.studio.overlaySetStyle?.({ fontSize: s.fontSize }).catch(() => {});
}

async function resize(dw, dh) {
  await window.studio
    .overlayResize?.({ width: Math.max(360, window.innerWidth + dw), height: Math.max(120, window.innerHeight + dh) })
    .catch(() => {});
}

async function reset() {
  await window.studio.overlayResize?.({ width: 1000, height: 220 }).catch(() => {});
}

async function toggleSource(ev) {
  s.showSource = ev.target.checked;
  await window.studio.overlaySetStyle?.({ showSource: s.showSource }).catch(() => {});
}

async function toggleAuto(ev) {
  auto.value = ev.target.checked;
  await window.studio.translateAuto?.(auto.value).catch(() => {});
}

function close() {
  window.studio.overlayMenuClose?.();
}

function openSettings() {
  window.studio.navigate?.("settings");
  close();
}

function openHistory() {
  window.studio.navigate?.("history");
  close();
}

async function hideOverlay() {
  await window.studio.toggleOverlay?.().catch(() => {});
  close();
}

onMounted(async () => {
  document.documentElement.classList.add("overlay-mode");
  offMenu = window.studio.onOverlayMenu?.(apply);
  try {
    const st = await window.studio.translateState?.();
    if (st) auto.value = st.auto !== false;
  } catch {
  }
  const snap = await window.studio.overlaySnapshot?.().catch(() => null);
  if (snap && snap.settings) apply({ settings: snap.settings });
  window.addEventListener("keydown", onKey);
});

function onKey(ev) {
  if (ev.key === "Escape") close();
}

onBeforeUnmount(() => {
  offMenu?.();
  window.removeEventListener("keydown", onKey);
});

</script>

<style scoped>
.om {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow: auto;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--bg-1) 96%, transparent);
  color: var(--text);
  font-size: 12.5px;
  user-select: none;
}

.mrow {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
}

.mrow > span {
  width: 62px;
  flex: none;
  color: var(--muted);
}

.mrow input[type="range"] {
  flex: 1;
  min-width: 60px;
}

.mrow input[type="color"] {
  width: 34px;
  height: 24px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: transparent;
}

.mrow b {
  min-width: 34px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.mrow.nav {
  gap: 6px;
}

.mini {
  height: 26px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--bg-2);
  color: var(--text);
  font-size: 12px;
  cursor: pointer;
}

.mini:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.mini.ghost {
  margin-left: auto;
  background: transparent;
  color: var(--muted);
}
</style>
