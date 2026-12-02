<template>
  <div class="gp">
    
    <div class="gp-top">
      <div class="gp-search">
        <span class="ico">⌕</span>
        <input v-model="query" placeholder="搜索原文 / 译文 / 备注" />
        <button v-if="query" class="clr" title="清空" @click="query = ''">✕</button>
      </div>
      <button class="gp-add" :disabled="!editingNew" @click="startNew">＋ 新增</button>
    </div>

    
    <div class="gp-cats">
      <button class="chip" :class="{ on: activeCat === '' }" @click="activeCat = ''">全部</button>
      <button class="chip" :class="{ on: activeCat === '__none__' }" @click="activeCat = '__none__'">未分类</button>
      <span v-for="c in categories" :key="c" class="chip-wrap">
        <button class="chip" :class="{ on: activeCat === c }" @click="activeCat = c">{{ c }}</button>
        <button class="chip-x" title="重命名分类" @click.stop="startRenameCat(c)">✎</button>
        <button class="chip-x" title="删除分类（词条保留）" @click.stop="removeCat(c)">✕</button>
      </span>
      <button v-if="!addingCat" class="chip ghost" title="新建分类" @click="addingCat = true">＋ 分类</button>
      <input
        v-else
        ref="catInput"
        v-model="catDraft"
        class="chip-input"
        placeholder="分类名，回车确认"
        @keydown.enter.prevent="addCat"
        @keydown.esc.prevent="cancelCat"
        @blur="addCat"
      />
    </div>

    
    <div v-if="form.open" class="gp-form">
      <label class="f-src">
        <span>原文</span>
        <input v-model="form.source" :disabled="form.mode === 'edit'" placeholder="日文原文" />
      </label>
      <label class="f-tgt">
        <span>译文</span>
        <input v-model="form.target" placeholder="中文释义" @keydown.enter.prevent="save" />
      </label>
      <label class="f-cat">
        <span>分类</span>
        <select v-model="form.category">
          <option value="">未分类</option>
          <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
        </select>
      </label>
      <label class="f-note">
        <span>备注</span>
        <input v-model="form.note" placeholder="自己的理解 / 梗 / 出处（可选）" @keydown.enter.prevent="save" />
      </label>
      <div class="f-act">
        <button class="mini primary" :disabled="saving || !form.source.trim() || !form.target.trim()" @click="save">
          {{ saving ? "保存中…" : "保存" }}
        </button>
        <button class="mini" @click="closeForm">取消</button>
      </div>
    </div>

    
    <div class="gp-list">
      <p v-if="loadError" class="gp-empty bad" @click="reload">读取失败：{{ loadError }}（点击重试）</p>
      <template v-else>
        <div v-for="row in filtered" :key="row.source" class="gp-row" :class="{ focus: row.source === focusWord }">
          <div class="r-line1">
            <b class="r-src">{{ row.source }}</b>
            <span v-if="row.category" class="r-cat">{{ row.category }}</span>
            <span v-else class="r-cat none">未分类</span>
            <span class="r-act">
              <button title="编辑" @click="startEdit(row)">编辑</button>
              <button class="del" title="删除这条" @click="removeRow(row)">删除</button>
            </span>
          </div>
          <div class="r-tgt">{{ row.target }}</div>
          <div v-if="row.note" class="r-note">备注：{{ row.note }}</div>
        </div>
        <p v-if="!filtered.length" class="gp-empty">
          {{ query || activeCat ? "这个范围里没有词条" : "还没有词条：查词后点「加入术语表」，或点右上「＋ 新增」" }}
        </p>
      </template>
    </div>

    <p v-if="msg" class="gp-msg" :class="{ bad: msgBad }">{{ msg }}</p>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from "vue";

const props = defineProps({
  groupKey: { type: String, default: "default" },
  focusWord: { type: String, default: "" },
});

const list = ref([]);
const categories = ref([]);
const query = ref("");
const activeCat = ref("");
const loadError = ref("");
const msg = ref("");
const msgBad = ref(false);
const saving = ref(false);
const editingNew = ref(true);

const form = reactive({ open: false, mode: "new", source: "", target: "", category: "", note: "" });

const addingCat = ref(false);
const catDraft = ref("");
const catInput = ref(null);
const renamingCat = ref("");
const catCancelled = ref(false);

function flash(text, bad = false) {
  msg.value = text;
  msgBad.value = bad;
  setTimeout(() => {
    if (msg.value === text) msg.value = "";
  }, 2600);
}

async function reload() {
  loadError.value = "";
  try {
    const [rows, cats] = await Promise.all([
      window.studio.listGlossary(props.groupKey),
      window.studio.glossaryCategories(props.groupKey),
    ]);
    list.value = Array.isArray(rows) ? rows : [];
    categories.value = Array.isArray(cats) ? cats : [];
  } catch (err) {
    loadError.value = err && err.message ? err.message : String(err);
  }
}

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  return list.value.filter((row) => {
    if (activeCat.value === "__none__" ? Boolean(row.category) : activeCat.value && row.category !== activeCat.value) return false;
    if (!q) return true;
    return [row.source, row.target, row.note, row.category]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });
});


function startNew() {
  Object.assign(form, { open: true, mode: "new", source: "", target: "", category: activeCat.value === "__none__" ? "" : activeCat.value, note: "" });
  nextTick(() => {
    const el = document.querySelector(".gp-form .f-src input");
    if (el) el.focus();
  });
}

function startEdit(row) {
  Object.assign(form, {
    open: true,
    mode: "edit",
    source: row.source,
    target: row.target,
    category: row.category || "",
    note: row.note || "",
  });
}

function closeForm() {
  form.open = false;
}

async function save() {
  const source = form.source.trim();
  const target = form.target.trim();
  if (!source || !target) return;
  saving.value = true;
  try {
    const res = await window.studio.upsertGlossary({
      groupKey: props.groupKey,
      entry: { source, target, note: form.note.trim(), category: form.category || "" },
    });
    if (res && res.ok === false) {
      flash("保存失败：" + (res.reason || "未知原因"), true);
      return;
    }
    form.open = false;
    flash("已保存");
    await reload();
  } catch (err) {
    flash("保存失败：" + (err && err.message ? err.message : err), true);
  } finally {
    saving.value = false;
  }
}

async function removeRow(row) {
  if (!window.confirm(`删除「${row.source}」这条术语？`)) return;
  try {
    const res = await window.studio.glossaryRemove({ groupKey: props.groupKey, source: row.source });
    if (res && res.ok === false) {
      flash("删除失败：" + (res.reason || "未知原因"), true);
      return;
    }
    list.value = list.value.filter((one) => one.source !== row.source);
    flash("已删除");
  } catch (err) {
    flash("删除失败：" + (err && err.message ? err.message : err), true);
  }
}


function startRenameCat(name) {
  renamingCat.value = name;
  addingCat.value = true;
  catDraft.value = name;
  nextTick(() => catInput.value && catInput.value.focus());
}

function cancelCat() {
  catCancelled.value = true;
  addingCat.value = false;
  renamingCat.value = "";
  catDraft.value = "";
}

async function addCat() {
  if (catCancelled.value) {
    catCancelled.value = false;
    return;
  }
  if (!addingCat.value) return;
  const name = catDraft.value.trim().slice(0, 24);
  if (!name) {
    addingCat.value = false;
    renamingCat.value = "";
    return;
  }
  try {
    const from = renamingCat.value;
    const res = from
      ? await window.studio.glossaryRenameCategory({ groupKey: props.groupKey, from, to: name })
      : await window.studio.glossaryAddCategory({ groupKey: props.groupKey, name });
    if (res && res.ok === false) {
      flash("分类操作失败：" + (res.reason || "未知原因"), true);
      return;
    }
    addingCat.value = false;
    renamingCat.value = "";
    catDraft.value = "";
    await reload();
  } catch (err) {
    flash("分类操作失败：" + (err && err.message ? err.message : err), true);
  }
}

async function removeCat(name) {
  if (!window.confirm(`删除分类「${name}」？词条会保留，只是变回未分类。`)) return;
  try {
    const res = await window.studio.glossaryRemoveCategory({ groupKey: props.groupKey, name });
    if (res && res.ok === false) {
      flash("删除分类失败：" + (res.reason || "未知原因"), true);
      return;
    }
    if (activeCat.value === name) activeCat.value = "";
    await reload();
  } catch (err) {
    flash("删除分类失败：" + (err && err.message ? err.message : err), true);
  }
}


watch(
  () => props.focusWord,
  (word) => {
    if (!word) return;
    activeCat.value = "";
    query.value = word;
    nextTick(() => {
      const el = document.querySelector(".gp-row.focus");
      if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  },
);

watch(
  () => props.groupKey,
  () => {
    activeCat.value = "";
    query.value = "";
    form.open = false;
    reload();
  },
);

onMounted(reload);
defineExpose({ reload });

</script>

<style scoped>
.gp {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  gap: 8px;
  font-size: 12.5px;
}

/* 顶部搜索 */
.gp-top {
  display: flex;
  gap: 6px;
  align-items: center;
}
.gp-search {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-1);
}
.gp-search .ico {
  color: var(--dim);
  font-size: 13px;
}
.gp-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--text);
  font-size: 12.5px;
  outline: none;
}
.gp-search .clr {
  border: 0;
  background: transparent;
  color: var(--dim);
  cursor: pointer;
  font-size: 11px;
}
.gp-add {
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-1);
  color: var(--text);
  cursor: pointer;
  white-space: nowrap;
}
.gp-add:hover {
  border-color: var(--accent);
  color: var(--accent);
}

/* 分类条 */
.gp-cats {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.chip-wrap {
  display: inline-flex;
  align-items: center;
}
.chip {
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--muted);
  font-size: 11.5px;
  cursor: pointer;
}
.chip:hover {
  color: var(--text);
  border-color: var(--dim);
}
.chip.on {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.chip.ghost {
  border-style: dashed;
  color: var(--dim);
}
.chip-x {
  border: 0;
  background: transparent;
  color: var(--dim);
  font-size: 10px;
  cursor: pointer;
  padding: 0 2px;
}
.chip-x:hover {
  color: var(--accent);
}
.chip-input {
  height: 24px;
  width: 110px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--accent);
  background: var(--bg-1);
  color: var(--text);
  font-size: 11.5px;
  outline: none;
}

/* 表单 */
.gp-form {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--accent);
  border-radius: 8px;
  background: var(--bg-1);
}
.gp-form label {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.gp-form label > span {
  color: var(--dim);
  font-size: 11px;
}
.gp-form input,
.gp-form select {
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--text);
  font-size: 12.5px;
  outline: none;
}
.gp-form input:focus,
.gp-form select:focus {
  border-color: var(--accent);
}
.gp-form .f-note,
.gp-form .f-act {
  grid-column: 1 / -1;
}
.f-act {
  display: flex;
  gap: 6px;
  justify-content: flex-end;
}
.mini {
  height: 26px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;
}
.mini:hover {
  color: var(--text);
  border-color: var(--dim);
}
.mini.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.mini:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* 列表 */
.gp-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-right: 2px;
}
.gp-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 7px 8px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: var(--bg-1);
}
.gp-row:hover {
  border-color: var(--border);
}
.gp-row.focus {
  border-color: var(--accent);
}
.r-line1 {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.r-src {
  color: var(--text);
  font-weight: 600;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.r-note {
  color: var(--dim);
  font-size: 11px;
  line-height: 1.4;
  word-break: break-word;
}
.r-tgt {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.45;
  word-break: break-word;
}
.r-cat {
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 10.5px;
  white-space: nowrap;
}
.r-cat.none {
  background: transparent;
  color: var(--dim);
}
.r-act {
  flex: none;
  margin-left: auto;
  display: flex;
  gap: 2px;
  opacity: 0;
}
.gp-row:hover .r-act {
  opacity: 1;
}
.r-act button {
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 11.5px;
  cursor: pointer;
  padding: 2px 4px;
  border-radius: 4px;
}
.r-act button:hover {
  color: var(--text);
  background: var(--panel-hover);
}
.r-act .del:hover {
  color: var(--danger);
}

.gp-empty {
  margin: 12px 4px;
  color: var(--dim);
  font-size: 12px;
  line-height: 1.6;
}
.gp-empty.bad {
  color: var(--danger);
  cursor: pointer;
}
.gp-msg {
  margin: 0;
  color: var(--ok);
  font-size: 11.5px;
}
.gp-msg.bad {
  color: var(--danger);
}
</style>
