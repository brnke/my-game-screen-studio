
<template>
  <div class="translation">
    <p class="orig">{{ result?.originalText || "等待识别…" }}</p>
    <p class="trans">{{ translation?.translatedText || "" }}</p>
    <div class="actions">
      <button @click="emit('retranslate')">重译本条</button>
      <button @click="emit('force')">强制翻译</button>
      <button @click="emit('add-glossary')">加入术语表</button>
    </div>
  </div>
</template>

<script setup>
defineProps({
  result: { type: Object, default: null },
  translation: { type: Object, default: null },
});
defineEmits(["retranslate", "force", "add-glossary"]);
</script>

<style scoped>
.translation { position: absolute; left: 10%; bottom: 8%; right: 10%; color: #fff; }
.trans { font-size: 18px; }
.actions { margin-top: 8px; display: flex; gap: 8px; }
</style>
