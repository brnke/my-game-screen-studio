<template>
  <div
    class="pick"
    @mousedown.prevent="onDown"
    @mousemove="onMove"
    @mouseup="onUp"
    @contextmenu.prevent="cancel"
  >
    <div class="dim" :style="dimStyle" />
    <div v-if="dragging || rect.w > 0" class="box" :style="boxStyle">
      <span class="size">{{ Math.round(rect.w) }} × {{ Math.round(rect.h) }}</span>
    </div>
    <div class="tips">
      <b>拖出一个框</b> 框住游戏里的字幕区域
      <span>· 松开鼠标生效 · Esc / 右键取消</span>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";

const rect = reactive({ x: 0, y: 0, w: 0, h: 0 });
const dragging = ref(false);
let start = { x: 0, y: 0 };

function clampPoint(ev) {
  const x = Math.min(Math.max(ev.clientX, 0), window.innerWidth);
  const y = Math.min(Math.max(ev.clientY, 0), window.innerHeight);
  return { x, y };
}

function onDown(ev) {
  if (ev.button !== 0) return;
  const p = clampPoint(ev);
  start = p;
  dragging.value = true;
  rect.x = p.x;
  rect.y = p.y;
  rect.w = 0;
  rect.h = 0;
}

function onMove(ev) {
  if (!dragging.value) return;
  const p = clampPoint(ev);
  rect.x = Math.min(start.x, p.x);
  rect.y = Math.min(start.y, p.y);
  rect.w = Math.abs(p.x - start.x);
  rect.h = Math.abs(p.y - start.y);
}

async function onUp(ev) {
  if (!dragging.value) return;
  onMove(ev);
  dragging.value = false;
  if (rect.w < 8 || rect.h < 8) {
    rect.w = 0;
    rect.h = 0;
    return;
  }
  try {
    await window.studio.selectorResult({ x: rect.x, y: rect.y, width: rect.w, height: rect.h });
  } catch {
  }
}

function cancel() {
  Promise.resolve(window.studio.selectorCancel?.()).catch(() => {});
}

function onKey(ev) {
  if (ev.key === "Escape") cancel();
}

const boxStyle = computed(() => ({
  left: rect.x + "px",
  top: rect.y + "px",
  width: Math.max(rect.w, 1) + "px",
  height: Math.max(rect.h, 1) + "px",
}));

const dimStyle = computed(() => ({ background: "transparent" }));

onMounted(() => {
  document.documentElement.classList.add("overlay-mode");
  window.addEventListener("keydown", onKey);
  document.body.style.cursor = "crosshair";
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKey);
  document.body.style.cursor = "";
});

</script>

<style>
html.overlay-mode,
html.overlay-mode body {
  background: transparent !important;
  margin: 0;
  overflow: hidden;
}
</style>

<style scoped>
* {
  box-sizing: border-box;
}

.pick {
  position: fixed;
  inset: 0;
  cursor: crosshair;
  user-select: none;
  font-family: "Microsoft YaHei UI", "Segoe UI", system-ui, sans-serif;
}

.dim {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.box {
  position: absolute;
  border: 2px solid #4c8dff;
  border-radius: 4px;
  background: rgba(76, 141, 255, 0.12);
  pointer-events: none;
}

.size {
  position: absolute;
  left: 0;
  top: -22px;
  padding: 2px 7px;
  font-size: 11px;
  border-radius: 5px;
  color: #fff;
  background: rgba(16, 20, 28, 0.86);
  white-space: nowrap;
}

.tips {
  position: absolute;
  left: 50%;
  top: 18px;
  transform: translateX(-50%);
  padding: 8px 14px;
  font-size: 12.5px;
  color: #eef2f8;
  background: rgba(16, 20, 28, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 999px;
  pointer-events: none;
}
.tips b {
  color: #7fb0ff;
  font-weight: 600;
}
.tips span {
  color: #9aa4b2;
  margin-left: 6px;
}
</style>
