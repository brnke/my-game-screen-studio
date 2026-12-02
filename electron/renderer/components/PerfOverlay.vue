
<template>
  <div class="perf">
    <h4>状态</h4>
    <p>来源：{{ source?.type || "—" }}（{{ source?.title || "未选择" }}）</p>
    <p>OCR 触发/分钟：{{ perf.ocrPerMinute ?? "—" }}</p>
    <p>平均识别耗时：{{ perf.avgOcrMs ? perf.avgOcrMs.toFixed(1) + " ms" : "—" }}</p>
    <p>缓存命中率：{{ perf.cacheHitRate != null ? (perf.cacheHitRate * 100).toFixed(0) + "%" : "—" }}</p>
    <p v-if="source?.type === 'uvc'" class="hint">采集卡黑屏请优先排查 HDCP / USB 带宽。</p>
  </div>
</template>

<script setup>
defineProps({
  perf: { type: Object, default: () => ({}) },
  source: { type: Object, default: null },
});
</script>

<style scoped>
.perf { font-size: 13px; }
.hint { color: #b26a00; }
</style>
