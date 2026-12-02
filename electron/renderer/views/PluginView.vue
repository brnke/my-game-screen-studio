<template>
  <section class="pv">
    <header class="pv-hd">
      <div class="pv-ttl">
        <b>{{ title }}</b>
        <span class="pv-sub">{{ pluginId }} / {{ viewId }}</span>
      </div>
      <div class="pv-act">
        <button class="mini" type="button" @click="reload">重新加载</button>
        <button class="mini" type="button" @click="openFolder">打开插件目录</button>
      </div>
    </header>
    <p v-if="error" class="pv-err">{{ error }}</p>
    <iframe
      v-else
      ref="frame"
      class="pv-frame"
      :src="url"
      sandbox="allow-scripts allow-forms allow-popups"
      @load="onLoad"
    />
  </section>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps({
  pluginId: { type: String, required: true },
  viewId: { type: String, required: true },
});

const frame = ref(null);
const url = ref("");
const error = ref("");
const title = ref("插件");

const offs = [];

function reload() {
  load();
}

async function load() {
  error.value = "";
  try {
    const res = await window.studio.extView?.({ pluginId: props.pluginId, viewId: props.viewId });
    if (!res || !res.ok) {
      error.value = (res && (res.reason || res.error)) || "插件页面加载失败";
      return;
    }
    title.value = res.view?.name || res.plugin?.name || "插件";
    url.value = `${res.url}?t=${Date.now()}`;
  } catch (err) {
    error.value = err.message || String(err);
  }
}

async function openFolder() {
  try {
    await window.studio.extOpenFolder?.("plugins");
  } catch {
  }
}

function onLoad() {
  try {
    frame.value?.contentWindow?.postMessage({ __mgs: 1, method: "ready", args: {} }, "*");
  } catch {
  }
}

async function handle(payload) {
  const method = String(payload.method || "");
  const args = payload.args && typeof payload.args === "object" ? payload.args : {};
  switch (method) {
    case "state": {
      const snap = await window.studio.overlaySnapshot?.();
      const info = await window.studio.appInfo?.();
      return { settings: snap?.settings || null, version: info?.version || "", recent: snap?.entry || null };
    }
    case "translate": {
      const res = await window.studio.translateForce?.({ text: String(args.text || "") });
      return res && res.ok ? { ok: true, text: res.translatedText, provider: res.provider } : { ok: false, error: res && (res.error || res.reason) };
    }
    case "lookup": {
      const res = await window.studio.dictLookup?.({ word: String(args.word || ""), groupKey: "default" });
      return res || { ok: false };
    }
    case "clipboard.read": {
      const value = await window.studio.clipboardRead?.();
      return { text: typeof value === "string" ? value : value && value.text ? value.text : "" };
    }
    case "clipboard.write": {
      await window.studio.clipboardWrite?.(String(args.text || ""));
      return { ok: true };
    }
    case "history.recent": {
      const rows = await window.studio.queryHistory?.({ groupKey: "default", limit: Math.min(200, Number(args.limit) || 20) });
      return { rows: Array.isArray(rows) ? rows : [] };
    }
    case "settings.get": {
      const cfg = await window.studio.getSettings?.("default");
      return cfg || {};
    }
    case "toast": {
      window.dispatchEvent(new CustomEvent("mgs:toast", { detail: String(args.message || "") }));
      return { ok: true };
    }
    default:
      return { ok: false, error: `unknown method: ${method}` };
  }
}

function onMessage(evt) {
  const data = evt.data;
  if (!data || data.__mgs !== 1 || !data.id) return;
  if (!frame.value || evt.source !== frame.value.contentWindow) return;
  const id = data.id;
  handle(data)
    .then((result) => {
      frame.value?.contentWindow?.postMessage({ __mgs: 1, id, ok: true, result }, "*");
    })
    .catch((err) => {
      frame.value?.contentWindow?.postMessage({ __mgs: 1, id, ok: false, error: err.message || String(err) }, "*");
    });
}

onMounted(() => {
  window.addEventListener("message", onMessage);
  load();
});

onBeforeUnmount(() => {
  window.removeEventListener("message", onMessage);
  for (const off of offs.splice(0)) {
    try {
      off?.();
    } catch {
    }
  }
});
</script>

<style scoped>
.pv {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  padding: 14px 16px 16px;
  gap: 10px;
}

.pv-hd {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pv-ttl {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.pv-ttl b {
  font-size: 14px;
}

.pv-sub {
  font-size: 11px;
  color: var(--dim);
}

.pv-act {
  margin-left: auto;
  display: flex;
  gap: 6px;
}

.pv-frame {
  flex: 1;
  min-height: 0;
  width: 100%;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg-1);
}

.pv-err {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--danger);
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--danger) 12%, transparent);
  color: var(--danger);
  font-size: 12px;
}
</style>
