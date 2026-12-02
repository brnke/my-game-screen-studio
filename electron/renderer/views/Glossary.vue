<template>
  <div class="gwin">
    <header class="head">
      <div class="brand">
        <span class="logo">MGS</span>
        <span class="title">术语表</span>
        <span class="count">{{ entries.length }} 条 · {{ categories.length }} 个分类</span>
      </div>
      <input v-model="search" class="search" placeholder="搜索原文 / 译文 / 备注" />
      <button class="ghost" @click="reload">刷新</button>
    </header>

    <div class="body">
      
      <aside class="cats">
        <button class="cat" :class="{ active: activeCat === '' }" @click="activeCat = ''">
          全部 <span class="n">{{ entries.length }}</span>
        </button>

        <button class="cat" :class="{ active: activeCat === '__none__' }" @click="activeCat = '__none__'">
          未分类 <span class="n">{{ uncategorized.length }}</span>
        </button>

        <div v-for="cat in categories" :key="cat" class="catrow" :class="{ active: activeCat === cat }">
          <template v-if="renaming === cat">
            <input
              v-model="renameText"
              class="catinput"
              @keydown.enter.prevent="commitRename(cat)"
              @keydown.esc="renaming = ''"
              @blur="commitRename(cat)"
            />
          </template>
          <template v-else>
            <button class="cat flat" @click="activeCat = cat">
              {{ cat }} <span class="n">{{ countOf(cat) }}</span>
            </button>
            <button class="ic" title="重命名" @click.stop="startRename(cat)">✎</button>
            <button class="ic" title="删除分类（词条退回未分类）" @click.stop="removeCategory(cat)">✕</button>
          </template>
        </div>

        <div class="newcat">
          <input
            v-model="newCat"
            class="catinput"
            placeholder="新建分类"
            @keydown.enter.prevent="addCategory"
          />
          <button class="ic add" title="添加分类" @click="addCategory">＋</button>
        </div>

        <p class="tip">分类只影响整理，不参与翻译替换；翻译时按「原文包含」替换。</p>
      </aside>

      
      <main class="list">
        <div class="addrow">
          <input v-model="draft.source" class="w-src" placeholder="原文（如：ヒロイン名）" @keydown.enter="addEntry" />
          <input v-model="draft.target" class="w-tgt" placeholder="译文" @keydown.enter="addEntry" />
          <select v-model="draft.category" class="w-cat">
            <option value="">未分类</option>
            <option v-for="cat in categories" :key="cat" :value="cat">{{ cat }}</option>
          </select>
          <input v-model="draft.note" class="w-note" placeholder="备注（可选）" @keydown.enter="addEntry" />
          <button class="primary" :disabled="!draft.source.trim()" @click="addEntry">添加</button>
        </div>

        <div class="table">
          <div class="thead">
            <span class="c-src">原文</span>
            <span class="c-tgt">译文</span>
            <span class="c-cat">分类</span>
            <span class="c-note">备注</span>
            <span class="c-op"></span>
          </div>

          
          <div v-for="row in filtered" :key="row.__orig || row.source" class="trow">
            <input v-model="row.source" class="c-src" @change="saveRow(row)" />
            <input v-model="row.target" class="c-tgt" @change="saveRow(row)" />
            <select v-model="row.category" class="c-cat" @change="moveRow(row)">
              <option value="">未分类</option>
              <option v-for="cat in categories" :key="cat" :value="cat">{{ cat }}</option>
            </select>
            <input v-model="row.note" class="c-note" placeholder="—" @change="saveRow(row)" />
            <button class="ic del" title="删除" @click="removeRow(row)">🗑</button>
          </div>

          <p v-if="!filtered.length" class="empty">
            {{ entries.length ? "这个分类下还没有词条" : "还没有词条。把游戏里的人名、专有名词加进来，翻译时会自动替换。" }}
          </p>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";

const groupKey = ref("default");
const entries = ref([]);
const categories = ref([]);
const search = ref("");
const activeCat = ref("");
const newCat = ref("");
const renaming = ref("");
const renameText = ref("");
const draft = reactive({ source: "", target: "", note: "", category: "" });

const uncategorized = computed(() => entries.value.filter((e) => !e.category));

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return entries.value.filter((e) => {
    if (activeCat.value === "__none__" && e.category) return false;
    if (activeCat.value && activeCat.value !== "__none__" && e.category !== activeCat.value) return false;
    if (!q) return true;
    return [e.source, e.target, e.note, e.category].some((v) => String(v || "").toLowerCase().includes(q));
  });
});

function countOf(cat) {
  return entries.value.filter((e) => e.category === cat).length;
}

async function reload() {
  const list = (await window.studio.listGlossary(groupKey.value)) || [];
  entries.value = list.map((e) => ({ ...e, __orig: e.source }));
  categories.value = (await window.studio.glossaryCategories(groupKey.value)) || [];
}

async function addEntry() {
  const source = draft.source.trim();
  if (!source) return;
  if (entries.value.some((e) => e.source === source)) {
    if (!window.confirm(`「${source}」已经在术语表里了，确定用这次填写的内容覆盖？`)) return;
  }
  try {
    const res = await window.studio.upsertGlossary({
      groupKey: groupKey.value,
      entry: { source, target: draft.target.trim() || source, note: draft.note.trim(), category: draft.category },
    });
    if (res && res.ok === false) throw new Error(res.reason || "unknown");
  } catch (err) {
    window.alert(`添加失败：${err.message}`);
    return;
  }
  if (draft.category) activeCat.value = draft.category;
  // 本地插入，避免整表重载导致滚动/焦点丢失
  entries.value = entries.value.filter((e) => e.source !== source);
  entries.value.push({ source, target: draft.target.trim() || source, note: draft.note.trim(), category: draft.category, __orig: source });
  draft.source = "";
  draft.target = "";
  draft.note = "";
}

async function saveRow(row) {
  const source = String(row.source || "").trim();
  if (!source) {
    row.source = row.__orig || "";
    return;
  }
  const old = row.__orig && row.__orig !== source ? row.__orig : null;
  try {
    await window.studio.upsertGlossary({
      groupKey: groupKey.value,
      entry: {
        source,
        target: String(row.target || "").trim() || source,
        note: String(row.note || "").trim(),
        category: String(row.category || ""),
      },
    });
    if (old) await window.studio.glossaryRemove({ groupKey: groupKey.value, source: old });
    row.source = source;
    row.__orig = source;
  } catch (err) {
    window.alert(`保存失败：${err.message}`);
  }
}

async function moveRow(row) {
  try {
    await window.studio.glossarySetCategory({
      groupKey: groupKey.value,
      source: row.__orig || row.source,
      category: row.category || "",
    });
  } catch (err) {
    window.alert(`改分类失败：${err.message}`);
  }
}

async function removeRow(row) {
  if (!window.confirm(`删除「${row.source}」？`)) return;
  try {
    await window.studio.glossaryRemove({ groupKey: groupKey.value, source: row.__orig || row.source });
  } catch (err) {
    window.alert(`删除失败：${err.message}`);
    return;
  }
  entries.value = entries.value.filter((e) => e !== row);
}

async function addCategory() {
  const name = newCat.value.trim();
  if (!name) return;
  let res = null;
  try {
    res = await window.studio.glossaryAddCategory({ groupKey: groupKey.value, name });
  } catch (err) {
    window.alert(`新建分类失败：${err.message}`);
    return;
  }
  if (!res || res.ok === false) {
    window.alert(res && res.reason === "duplicate" ? "这个分类已经存在了" : `新建分类失败：${(res && res.reason) || "未知原因"}`);
    return;
  }
  newCat.value = "";
  await reload();
  activeCat.value = name.slice(0, 24);
}

function startRename(cat) {
  renaming.value = cat;
  renameText.value = cat;
}

async function commitRename(cat) {
  if (!renaming.value) return;
  const next = renameText.value.trim();
  renaming.value = "";
  if (!next || next === cat) return;
  try {
    await window.studio.glossaryRenameCategory({ groupKey: groupKey.value, from: cat, to: next });
    if (activeCat.value === cat) activeCat.value = next;
    await reload();
  } catch (err) {
    window.alert(`重命名失败：${err.message}`);
  }
}

async function removeCategory(cat) {
  if (!window.confirm(`删除分类「${cat}」？里面的词条会退回未分类，不会被删掉。`)) return;
  await window.studio.glossaryRemoveCategory({ groupKey: groupKey.value, name: cat });
  if (activeCat.value === cat) activeCat.value = "";
  await reload();
}

let offContext = null;

onMounted(async () => {
  offContext = window.studio.onGlossaryContext?.((ctx) => {
    if (!ctx) return;
    if (ctx.groupKey && ctx.groupKey !== groupKey.value) {
      groupKey.value = ctx.groupKey;
      reload();
      return;
    }
    if (ctx.refresh) reload();
  });
  await reload();
});

onBeforeUnmount(() => {
  try {
    offContext?.();
  } catch {
  }
});

</script>

<style scoped>
.gwin {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--bg);
  color: var(--text);
}
.head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--bg-1);
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
}
.logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: var(--accent);
  color: #fff;
  font-size: 10px;
  font-weight: 800;
}
.title {
  font-weight: 700;
  font-size: 14px;
}
.count {
  color: var(--dim);
  font-size: 12px;
}
.search {
  margin-left: auto;
  width: 240px;
}
.ghost {
  background: transparent;
  border-color: transparent;
  color: var(--muted);
}

.body {
  flex: 1;
  min-height: 0;
  display: flex;
}

.cats {
  width: 210px;
  flex: none;
  border-right: 1px solid var(--line);
  padding: 10px 8px;
  overflow-y: auto;
  background: var(--bg-1);
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.cat {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  text-align: left;
  padding: 6px 8px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 7px;
  color: var(--muted);
  font-size: 13px;
}
.cat:hover {
  background: var(--panel-hover);
}
.cat.active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--text);
}
.cat.flat {
  flex: 1;
  min-width: 0;
}
.n {
  color: var(--dim);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.catrow {
  display: flex;
  align-items: center;
  gap: 2px;
  border-radius: 7px;
}
.catrow.active {
  background: var(--accent-soft);
}
.ic {
  background: transparent;
  border: none;
  color: var(--dim);
  cursor: pointer;
  padding: 2px 5px;
  border-radius: 5px;
  font-size: 12px;
}
.ic:hover {
  background: var(--panel-hover);
  color: var(--text);
}
.ic.add {
  font-size: 14px;
}
.catinput {
  width: 100%;
  font-size: 12.5px;
}
.newcat {
  display: flex;
  gap: 4px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--line);
}
.tip {
  margin-top: auto;
  color: var(--dim);
  font-size: 11px;
  line-height: 1.5;
  padding: 8px 4px 0;
}

.list {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 12px;
  gap: 10px;
}
.addrow {
  display: flex;
  gap: 8px;
}
.w-src {
  width: 26%;
}
.w-tgt {
  width: 30%;
}
.w-cat {
  width: 130px;
}
.w-note {
  flex: 1;
  min-width: 0;
}
.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}

.table {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--bg-1);
}
.thead,
.trow {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 7px 10px;
}
.thead {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-2);
  border-bottom: 1px solid var(--line);
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 0.3px;
}
.trow {
  border-bottom: 1px solid var(--line);
}
.trow:last-child {
  border-bottom: none;
}
.c-src {
  flex: 3;
  min-width: 0;
}
.c-tgt {
  flex: 4;
  min-width: 0;
}
.c-cat {
  flex: 0 0 130px;
}
.c-note {
  flex: 2;
  min-width: 0;
}
.trow input,
.trow select {
  width: 100%;
  font-size: 12.5px;
  padding: 4px 7px;
}
.del:hover {
  color: var(--danger);
}
.empty {
  color: var(--dim);
  font-size: 12.5px;
  padding: 26px 16px;
  text-align: center;
  line-height: 1.7;
}
</style>
