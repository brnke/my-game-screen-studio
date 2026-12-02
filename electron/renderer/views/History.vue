<template>
  <div class="history">
    <header class="page-head">
      <div>
        <h1>
          台词历史
          <HelpTip text="识别与翻译完成后自动入库；可搜索、导出，或清空重来。" :width="300" />
        </h1>
      </div>
    </header>
    <header class="head">
      <div class="search">
        <span class="ico">⌕</span>
        <input v-model="keyword" placeholder="搜索原文 / 译文" @input="debouncedSearch" />
      </div>
      <select v-model="format" class="fmt">
        <option value="json">JSON</option>
        <option value="txt">文本</option>
        <option value="csv">CSV</option>
      </select>
      <button class="btn" @click="download">导出</button>
      <button class="btn" @click="search">刷新</button>
      <span class="count">{{ records.length }} 条</span>
      <span class="spacer" />
      <template v-if="selectMode">
        <span class="count">已选 {{ selected.length }}</span>
        <button class="btn" @click="selectAll">全选</button>
        <button class="btn" :disabled="!selected.length" @click="copySelected">复制所选</button>
        <button class="btn danger" :disabled="!selected.length" @click="removeSelected">删除所选</button>
        <button class="btn" @click="exitSelect">取消</button>
      </template>
      <template v-else>
        <button class="btn" :disabled="!records.length" @click="selectMode = true">多选</button>
      </template>

      <template v-if="!confirmingClear">
        <button class="btn danger" :disabled="!records.length" @click="confirmingClear = true">清除记录</button>
      </template>
      <template v-else>
        <span class="confirm-tip">清除后不可恢复，确定？</span>
        <button class="btn danger solid" @click="clearAll">确认清除</button>
        <button class="btn" @click="confirmingClear = false">取消</button>
      </template>
    </header>

    <ul class="list">
      <li v-for="rec in records" :key="rec.id" class="item" :class="{ picked: isPicked(rec.id) }">
        <div class="item-head">
          <input v-if="selectMode" type="checkbox" class="pick" :checked="isPicked(rec.id)" @change="togglePick(rec.id)" />
          <time>{{ new Date(rec.timestamp).toLocaleString() }}</time>
          <span v-if="rec.sourceType" class="badge">{{ rec.sourceType }}</span>
          <span v-if="rec.qualityScore != null" class="badge">质量 {{ Math.round(rec.qualityScore * 100) }}</span>
          <span class="spacer" />
          <button class="copy" @click="copy(rec)">复制</button>
          <button class="copy del" :title="'删除这条（导出预翻译前清理错句）'" @click="removeRow(rec)">删除</button>
        </div>
        <p class="orig">{{ rec.originalText }}</p>
        <p class="trans" :class="{ missing: !rec.translatedText }">
          {{ rec.translatedText || "（未翻译）" }}
        </p>
      </li>
      <li v-if="!records.length" class="empty">
        <p v-if="listError" class="empty-ttl bad">{{ listError }}</p>
        <template v-else>
          <p class="empty-ttl">还没有记录</p>
          <p>捕获窗口后按热键识别，或手动点「识别选区」。</p>
        </template>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import HelpTip from "../components/HelpTip.vue";

const keyword = ref("");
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
  selected.value = records.value.map((one) => one.id).slice();
}

function exitSelect() {
  selectMode.value = false;
  selected.value = [];
}

async function copySelected() {
  const rows = records.value.filter((one) => selected.value.includes(one.id));
  const text = rows.map((one) => one.originalText + "\t" + (one.translatedText || "")).join("\n");
  if (!text) return;
  try {
    const res = await window.studio.clipboardWrite?.(text);
    msg.value = res && res.ok === false ? "复制失败" : `已复制 ${rows.length} 条`;
  } catch (err) {
    listError.value = "复制失败：" + (err && err.message ? err.message : err);
  }
}

async function removeSelected() {
  const rows = records.value.filter((one) => selected.value.includes(one.id));
  if (!rows.length) return;
  if (!window.confirm(`删除选中的 ${rows.length} 条记录？不可恢复。`)) return;
  let failed = 0;
  for (const one of rows) {
    try {
      const res = await window.studio.removeHistory?.({ id: one.id });
      if (!res || !res.ok) failed += 1;
    } catch {
      failed += 1;
    }
  }
  await search();
  if (failed) listError.value = `有 ${failed} 条没删掉`;
  exitSelect();
}
const format = ref("json");
const records = ref([]);
const confirmingClear = ref(false);
let timer = 0;
let offRecord = null;
let offExport = null;
let searchSeq = 0;
const listError = ref("");

async function search() {
  const seq = ++searchSeq;
  try {
    const rows = (await window.studio.queryHistory({ groupKey: "default", keyword: keyword.value, limit: 300 })) || [];
    if (seq === searchSeq) {
      records.value = rows;
      listError.value = "";
    }
  } catch (err) {
    if (seq === searchSeq) listError.value = `读取台词历史失败：${err.message || err}`;
  }
}

function debouncedSearch() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(search, 200);
}

async function download() {
  try {
    const text = await window.studio.exportHistory({ groupKey: "default", format: format.value });
    if (!text || text === "[]") {
      alert("还没有可导出的台词记录");
      return;
    }
    const mime = format.value === "json" ? "application/json" : "text/plain";
    const blob = new Blob([text], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `line-history.${format.value === "txt" ? "txt" : format.value}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    alert(`导出失败：${err.message}`);
  }
}

async function clearAll() {
  try {
    await window.studio.clearHistory({ groupKey: "default" });
  } catch (err) {
    listError.value = `清除失败：${err.message || err}`;
    return;
  }
  confirmingClear.value = false;
  await search();
}

async function copy(rec) {
  const text = `${rec.originalText}\n${rec.translatedText || ""}`;
  try {
    const res = await window.studio.clipboardWrite?.(text);
    if (res && res.ok) return;
  } catch {
  }
  try {
    await navigator.clipboard?.writeText(text);
  } catch (err) {
    listError.value = `复制失败：${err.message || err}`;
  }
}

async function removeRow(rec) {
  const preview = String(rec.originalText || "").slice(0, 40);
  if (!window.confirm(`删除这条记录？\n\n${preview}${preview.length >= 40 ? "…" : ""}\n\n删除后不能恢复，但已导出的文件不受影响。`)) {
    return;
  }
  try {
    const res = await window.studio.removeHistory?.({ id: rec.id });
    if (res && res.ok) {
      records.value = records.value.filter((r) => r.id !== rec.id);
      listError.value = "";
      return;
    }
    listError.value = "删除失败：记录不存在或已删除";
  } catch (err) {
    listError.value = `删除失败：${err.message || err}`;
  }
}

onMounted(async () => {
  await search();
  offRecord = window.studio.onHistoryRecord?.(() => search());
  offExport = window.studio.onMenuExportHistory?.(() => download());
});

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
  if (typeof offRecord === "function") offRecord();
  if (typeof offExport === "function") offExport();
});

</script>

<style scoped>
.history {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 18px 22px 22px;
  gap: 14px;
  overflow: hidden;
}

.head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  flex-wrap: wrap;
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 260px;
  max-width: 420px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-1);
}
.search:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}
.search .ico {
  color: var(--dim);
  font-size: 14px;
}
.search input {
  flex: 1;
  height: 100%;
  border: none;
  background: none;
  padding: 0;
  outline: none;
  font-size: 13px;
}

.fmt {
  height: 34px;
  width: 92px;
}

.btn {
  height: 34px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-1);
  color: var(--text);
  font-size: 12.5px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.btn:hover {
  background: var(--panel-hover);
  border-color: var(--accent);
}
.btn.danger {
  color: var(--danger);
  border-color: color-mix(in srgb, var(--danger) 45%, transparent);
}
.btn.danger.solid {
  background: var(--danger);
  border-color: var(--danger);
  color: #fff;
}
.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.count {
  font-size: 12px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.confirm-tip {
  font-size: 12px;
  color: var(--warn);
}
.spacer {
  flex: 1;
}

.list {
  list-style: none;
  margin: 0;
  padding: 0 4px 0 0;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.item.picked { border-color: var(--accent); background: var(--accent-soft); }
.pick { width: 15px; height: 15px; margin-right: 2px; accent-color: var(--accent); }
.item {
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--bg-1);
  padding: 12px 14px;
  transition: border-color 0.15s, background 0.15s;
}
.item:hover {
  border-color: var(--border);
  background: var(--bg-2);
}

.item-head {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--dim);
  font-size: 11.5px;
}
.item-head time {
  font-variant-numeric: tabular-nums;
}

.badge {
  background: var(--line);
  color: var(--muted);
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 10.5px;
}

.copy {
  height: 24px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font-size: 11px;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s, color 0.15s, border-color 0.15s;
}
.item:hover .copy {
  opacity: 1;
}
.copy:hover {
  color: var(--text);
  border-color: var(--accent);
}
.copy.del {
  margin-left: 6px;
}
.copy.del:hover {
  color: var(--danger);
  border-color: var(--danger);
}

.orig {
  margin: 8px 0 4px;
  color: var(--text);
  font-size: 14px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.trans {
  margin: 0;
  color: var(--ok);
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.trans.missing {
  color: var(--dim);
  font-style: italic;
}

.empty {
  color: var(--dim);
  padding: 56px 12px;
  text-align: center;
  font-size: 13px;
}
.empty-ttl {
  font-size: 15px;
  color: var(--muted);
  margin-bottom: 6px;
}

</style>
