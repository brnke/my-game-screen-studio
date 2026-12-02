
<template>
  <div class="source-picker">
    <button :class="{ active: type === 'window' }" @click="choose('window')">PC 窗口</button>
    <button :class="{ active: type === 'uvc' }" @click="choose('uvc')">采集卡</button>
  </div>
</template>

<script setup>
import { ref } from "vue";
const emit = defineEmits(["select"]);
const type = ref("window");

function choose(t) {
  type.value = t;
  emit("select", { type: t });
}
</script>

<style scoped>
button { margin-right: 8px; }
.active { background: #2d6cdf; color: #fff; }
</style>
