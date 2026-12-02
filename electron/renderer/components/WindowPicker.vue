
<template>
  <select v-model="handle" @change="onPick">
    <option value="">选择游戏窗口</option>
    <option v-for="w in windows" :key="w.handle" :value="w.handle">{{ w.title }}</option>
  </select>
</template>

<script setup>
import { ref } from "vue";
const props = defineProps({ windows: { type: Array, default: () => [] } });
const emit = defineEmits(["select"]);
const handle = ref("");

function onPick() {
  const w = props.windows.find((x) => x.handle === handle.value);
  if (w) emit("select", { type: "window", ...w });
}
</script>
