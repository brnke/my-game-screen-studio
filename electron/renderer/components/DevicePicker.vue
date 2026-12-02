
<template>
  <select v-model="deviceId" @change="onPick">
    <option value="">选择采集卡设备</option>
    <option v-for="d in devices" :key="d.id" :value="d.id">{{ d.title }}</option>
  </select>
</template>

<script setup>
import { ref } from "vue";
const props = defineProps({ devices: { type: Array, default: () => [] } });
const emit = defineEmits(["select"]);
const deviceId = ref("");

function onPick() {
  const d = props.devices.find((x) => x.id === deviceId.value);
  if (d) emit("select", { type: "uvc", ...d });
}
</script>
