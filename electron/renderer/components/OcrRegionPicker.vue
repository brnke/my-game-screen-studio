
<template>
  <div class="region-picker">
    <p>字幕选区：x {{ region?.x ?? 0 }} / y {{ region?.y ?? 0 }} / w {{ region?.width ?? 0 }} / h {{ region?.height ?? 0 }}</p>
    <label>
      <input type="checkbox" :checked="followWindow" :disabled="!followWindow" />
      跟随窗口（仅 PC 窗口来源可用；采集卡为静态选区）
    </label>
    <button @click="startSelect">框选区域</button>
  </div>
</template>

<script setup>
import { ref } from "vue";
const props = defineProps({
  region: { type: Object, default: null },
  followWindow: { type: Boolean, default: false },
});
const emit = defineEmits(["change"]);
const region = ref(props.region);

function startSelect() {
  // TODO: 在预览画布上拖拽框选，输出 OcrRegion
  emit("change", { x: 0.1, y: 0.75, width: 0.8, height: 0.15, followWindow: props.followWindow });
}
</script>
