<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import HelpTip from "../components/HelpTip.vue";

const items = ref([]);
const auto = ref(true);
const autoTranslate = ref(true);
const search = ref("");
const msg = ref("");
const busyId = ref("");
const selectMode = ref(false);
const selected = ref([]);

function isPicked(id) {
  return selected.value.includes(id);
}

function togglePick(id) {
  const list = selected.value.slice();
  const idx = list.indexOf(id);
  if (idx >= 0) list.splice(idx, 1);
  else list.push(id);
  selected.value = list;
}

function selectAll() {
  selected.value = filtered.value.map((one) => one.id).slice();
}

function exitSelect() {
  selectMode.value = false;
  selected.value = [];
}

async function copySelected() {
  const rows = items.value.filter((one) => selected.value.includes(one.id));
  const text = rows.map((one) => one.text).join("\n");
  if (!text) return;
  try {
    const res = await window.studio.clipboardWrite?.(text);
    msg.value = res && res.ok === false ? "复制失败" : `已复制 ${rows.length} 条`;
  } catch (err) {
    msg.value = "复制失败：" + (err && err.message ? err.message : err);
  }
}

async function removeSelected() {
  const rows = items.value.filter((one) => selected.value.includes(one.id));
  if (!rows.length) return;
  if (!window.confirm(`删除选中的 ${rows.length} 条？`)) return;
  for (const one of rows) {
    try {
      await window.studio.clipRemove(one.id);
    } catch {
    }
  }
  await load();
  exitSelect();
}
const results = ref({});

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  if (!q) return items.value;
  return items.value.filter((one) => one.text.toLowerCase().includes(q));
});

function fmt(at) {
  const d = new Date(at || Date.now());
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function sourceLabel(src) {
  if (src === "ocr") return "识别";
  if (src === "text") return "文本";
  if (src === "panel") return "面板";
  return "手动";
}

async function load() {
  try {
    const st = await window.studio.clipState();
    if (!st) return;
    items.value = Array.isArray(st.items) ? st.items : [];
    auto.value = st.auto !== false;
    autoTranslate.value = st.autoTranslate !== false;
    if (!items.value.length) msg.value = "还没有记录：开始识别后原文会自动写进这里，也可以用插件（如「剪贴板工具箱」）导入文本。";
  } catch (err) {
    msg.value = "读取失败：" + (err && err.message ? err.message : err);
  }
}

async function setAuto(next) {
  auto.value = next;
  await window.studio.clipSet({ auto: next, autoTranslate: autoTranslate.value });
}

async function copy(one) {
  const res = await window.studio.clipCopy(one.text);
  msg.value = res && res.ok ? "已复制到系统剪贴板" : "复制失败";
}

async function remove(one) {
  await window.studio.clipRemove(one.id);
  items.value = items.value.filter((it) => it.id !== one.id);
}

async function clearAll() {
  if (!window.confirm("清空全部剪贴板记录？（不影响系统剪贴板）")) return;
  const res = await window.studio.clipClear();
  items.value = [];
  msg.value = `已清空 ${res && res.removed ? res.removed : 0} 条`;
}

async function translate(one) {
  busyId.value = one.id;
  try {
    const res = await window.studio.clipTranslate(one.text);
    if (!res || !res.ok) {
      results.value = { ...results.value, [one.id]: "翻译失败：" + ((res && (res.hint || res.error || res.reason)) || "未知原因") };
      return;
    }
    results.value = { ...results.value, [one.id]: res.translatedText };
  } catch (err) {
    results.value = { ...results.value, [one.id]: "翻译失败：" + (err && err.message ? err.message : err) };
  } finally {
    busyId.value = "";
  }
}

let off = null;
onMounted(() => {
  load();
  off = window.studio.onClipState?.((st) => {
    if (!st) return;
    items.value = Array.isArray(st.items) ? st.items : items.value;
    auto.value = st.auto !== false;
  });
});
onBeforeUnmount(() => {
  if (typeof off === "function") off();
});

</script>

<template>
  <section class="clip-page">
    <header class="page-head">
      <h1>
        剪贴板
        <HelpTip
          text="识别到的原文、插件送入的文本都会自动复制进系统剪贴板，并在这里留一条记录。\n可以直接复制回剪贴板、翻译、查词，或者删掉不要的。"
          :width="340"
        />
      </h1>
      <div class="head-actions">
        <label class="auto">
          <input type="checkbox" :checked="auto" @change="setAuto($event.target.checked)" />
          自动记录
        </label>
        <button v-if="!selectMode" :disabled="!items.length" @click="selectMode = true">多选</button>
        <button v-else :disabled="!selected.length" @click="copySelected">复制所选</button>
        <button v-if="selectMode" :disabled="!selected.length" @click="removeSelected">删除所选</button>
        <button v-if="selectMode" @click="exitSelect">取消</button>
        <button v-else :disabled="!items.length" @click="clearAll">清空记录</button>
      </div>
    </header>

    <div class="toolbar">
      <input v-model="search" class="search" type="search" placeholder="搜索记录…" />
      <span class="count">{{ filtered.length }} / {{ items.length }} 条</span>
      <template v-if="selectMode">
        <button class="mini" @click="selectAll">全选</button>
        <span class="count">已选 {{ selected.length }}</span>
      </template>
      <span class="msg">{{ msg }}</span>
    </div>

    <ul class="list">
      <li v-for="one in filtered" :key="one.id" class="item" :class="{ picked: isPicked(one.id) }">
        <div class="meta">
          <input v-if="selectMode" type="checkbox" class="pick" :checked="isPicked(one.id)" @change="togglePick(one.id)" />
          <span class="badge">{{ sourceLabel(one.source) }}</span>
          <span class="time">{{ fmt(one.at) }}</span>
          <span class="spacer" />
          <button class="mini" @click="copy(one)">复制</button>
          <button class="mini" :disabled="busyId === one.id" @click="translate(one)">
            {{ busyId === one.id ? "翻译中…" : "翻译" }}
          </button>
          <button class="mini" @click="remove(one)">删除</button>
        </div>
        <p class="text">{{ one.text }}</p>
        <p v-if="results[one.id]" class="result">{{ results[one.id] }}</p>
      </li>
      <li v-if="!filtered.length" class="empty">{{ search ? "没有匹配的记录" : msg || "还没有记录" }}</li>
    </ul>
  </section>
</template>

<style scoped>
.clip-page {
  padding: 22px 26px 26px;
  overflow-y: auto;
  height: 100%;
  box-sizing: border-box;
}
.page-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.page-head h1 {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 6px;
}
.head-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
}
.auto {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.search {
  width: 260px;
}
.count {
  font-size: 11.5px;
  color: var(--dim);
}
.msg {
  font-size: 11.5px;
  color: var(--muted);
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
  max-width: 1180px;
}
.item.picked { border-color: var(--accent); background: var(--accent-soft); }
.pick { width: 15px; height: 15px; accent-color: var(--accent); }
.item {
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--panel);
  padding: 10px 12px;
}
.meta {
  display: flex;
  align-items: center;
  gap: 8px;
}
.badge {
  font-size: 10.5px;
  color: var(--accent-2);
  background: var(--accent-soft);
  border-radius: 999px;
  padding: 1px 8px;
}
.time {
  font-size: 11px;
  color: var(--dim);
}
.spacer {
  flex: 1;
}
.text {
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text);
  white-space: pre-wrap;
  word-break: break-word;
}
.result {
  margin: 6px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--accent-2);
  white-space: pre-wrap;
}
.empty {
  color: var(--dim);
  font-size: 12.5px;
  padding: 26px 0;
  text-align: center;
}
</style>
