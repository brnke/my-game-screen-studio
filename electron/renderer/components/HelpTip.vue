<template>
  <span
    ref="anchor"
    class="ht"
    tabindex="0"
    role="note"
    :aria-label="text"
    @mouseenter="show = true"
    @mouseleave="show = false"
    @focus="show = true"
    @blur="show = false"
  >
    ?
  </span>
  <Teleport to="body">
    <div v-if="show" class="ht-bubble" :style="bubbleStyle" role="tooltip">{{ text }}</div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";

const props = defineProps({
  text: { type: String, default: "" },
  width: { type: Number, default: 300 },
});

const anchor = ref(null);
const show = ref(false);
const pos = ref({ left: 0, top: 0, below: false });

const bubbleStyle = computed(() => ({
  width: `${props.width}px`,
  left: `${pos.value.left}px`,
  ...(pos.value.below ? { top: `${pos.value.top}px` } : { bottom: `${pos.value.top}px` }),
}));

function place() {
  const el = anchor.value;
  if (!el) return;
  const r = el.getBoundingClientRect();
  const half = props.width / 2;
  const left = Math.min(Math.max(r.left + r.width / 2, half + 8), window.innerWidth - half - 8);
  const spaceAbove = r.top;
  const below = spaceAbove < 120;
  pos.value = {
    left,
    top: below ? r.bottom + 8 : window.innerHeight - r.top + 8,
    below,
  };
}

const stopWatch = () => {
  window.removeEventListener("resize", place);
  window.removeEventListener("scroll", place, true);
};

const startWatch = () => {
  place();
  window.addEventListener("resize", place);
  window.addEventListener("scroll", place, true);
};

watch(show, (on) => (on ? startWatch() : stopWatch()));
onBeforeUnmount(stopWatch);

</script>

<style scoped>
.ht {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  margin-left: 6px;
  border-radius: 50%;
  border: 1px solid var(--border, #3a4250);
  background: var(--bg-2, #1c2027);
  color: var(--muted, #97a3b4);
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  cursor: help;
  vertical-align: middle;
  flex: none;
  user-select: none;
  transition: color 0.15s, border-color 0.15s, background 0.15s;
}

.ht:hover,
.ht:focus-visible {
  color: var(--accent, #4c8dff);
  border-color: var(--accent, #4c8dff);
  background: var(--accent-soft, rgba(76, 141, 255, 0.15));
  outline: none;
}

.ht-bubble {
  position: fixed;
  z-index: 9999;
  box-sizing: border-box;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--panel, #1a2028);
  color: var(--text, #e9eef6);
  border: 1px solid var(--border, #2a3441);
  font-size: 12px;
  line-height: 1.65;
  text-align: left;
  white-space: pre-wrap;
  pointer-events: none;
  transform: translateX(-50%);
}
</style>
