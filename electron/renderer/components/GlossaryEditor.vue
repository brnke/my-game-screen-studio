
<template>
  <div class="glossary">
    <div class="row">
      <input v-model="source" placeholder="原文（人名/专名）" />
      <input v-model="target" placeholder="译文" />
      <button @click="add">添加</button>
    </div>
    <ul>
      <li v-for="e in entries" :key="e.id">{{ e.source }} → {{ e.target }}</li>
    </ul>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
const props = defineProps({ groupKey: { type: String, default: "default" } });
const source = ref("");
const target = ref("");
const entries = ref([]);

async function load() {
  entries.value = await window.studio.listGlossary(props.groupKey);
}

async function add() {
  if (!source.value || !target.value) return;
  await window.studio.upsertGlossary({
    groupKey: props.groupKey,
    entry: { source: source.value, target: target.value },
  });
  source.value = ""; target.value = "";
  load();
}

onMounted(load);
</script>
