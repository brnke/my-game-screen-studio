<template>
  <div class="wrap" :class="{ idle: idleBar, opened: dictOpen }">
    
    <div class="bar" @mousedown="onBarDown" @dblclick="onBarDblClick">
      <span class="grip" title="按住拖动字幕窗">⠿</span>
      <span class="brand">
        <span class="dot" :class="{ on: Boolean(translation) }" />
        字幕
      </span>

      <span class="spacer" />

      
      <button
        class="tb"
        :class="{ on: showSource }"
        :title="showSource ? '隐藏日语原文，只看中文' : '显示 OCR 原文，可以划选查词'"
        @click="toggleSource"
      >
        原文
      </button>

      <button
        class="tb"
        :class="{ on: !passThrough }"
        :title="passThrough ? '当前鼠标穿透（不挡游戏）。点一下变成可操作' : '当前可操作。点一下让鼠标重新穿透'"
        @click="togglePassThrough"
      >
        穿透
      </button>

      <button class="tb sq" title="复制当前字幕" @click="copySubtitle">⧉</button>
      <button class="tb sq" :class="{ on: speaking }" title="朗读字幕（日语原文优先）" @click="speak">🔊</button>

      <button class="tb" :class="{ on: dictOpen }" title="查单词（Esc 关闭，关闭后自动恢复穿透）" @click="openDict">
        查词
      </button>

      
      <button
        class="tb"
        :class="{ on: autoTranslate }"
        :title="autoTranslate ? '自动翻译已开。点一下关掉：只显示原文，不消耗翻译额度' : '自动翻译已关（只显示原文）。点一下恢复自动翻译'"
        @click="toggleAutoTranslate"
      >
        自动
      </button>
      <button
        class="tb"
        :class="{ busy: translateBusy }"
        :disabled="translateBusy"
        title="强制翻译当前原文：绕过缓存和预翻译，通道限流/断了也能手动补一次"
        @click="forceTranslate"
      >
        强译
      </button>

      <span class="fsz">
        <button class="tb sq" title="字号减小" @click="bumpFont(-2)">A−</button>
        <b class="fsv">{{ settings.fontSize }}</b>
        <button class="tb sq" title="字号增大" @click="bumpFont(2)">A+</button>
      </span>

      <button
        class="tb sq"
        title="更多：透明度、底色、窗口大小、设置（弹窗在字幕窗上方）"
        @click.stop="openMoreMenu()"
      >
        ⋯
      </button>

      <button class="tb sq ghost" title="隐藏字幕窗（托盘菜单 / 热键可再打开）" @click="hide">✕</button>

      <transition name="fade">
        <span v-if="toast" class="toast">{{ toast }}</span>
      </transition>
    </div>

    <div class="stage" :class="{ live: selectable, select: selectable }">
      <div class="backdrop" :style="{ background: settings.bgColor, opacity: settings.opacity }" />

      <div class="lines">
        
        <p v-if="!translation && translateFailed" class="empty">翻译失败：到「设置 → 翻译」换通道或填 Key</p>
        <p v-else-if="!translation && translateSkipped" class="empty">
          自动翻译已关 · 点工具栏「强译」翻这一句
        </p>
        <p v-else-if="!translation && sourceText" class="empty">
          <span class="pulse" />翻译中…
        </p>
        <p v-else-if="!translation" class="empty">
          <span class="pulse" />等待识别…
        </p>
        <p
          v-else
          class="trans"
          :style="{ fontSize: Math.max(12, settings.fontSize - 5) + 'px' }"
          @mouseup="lookupFromSelection"
        >
          {{ translation }}
        </p>

        
        <p
          v-if="showSource && sourceText && sourceText !== translation"
          class="src"
          :style="{ fontSize: Math.max(12, settings.fontSize - 5) + 'px' }"
          @mouseup="lookupFromSelection"
        >
          {{ sourceText }}
        </p>
      </div>

      <span v-if="selectable && !dictOpen" class="hint-sel">划选原文即可查词</span>
    </div>

    
    <div
      v-if="!passThrough"
      class="rz"
      title="拖动改变字幕框大小；双击恢复默认"
      @mousedown.stop.prevent="startResize"
      @dblclick.stop="resetSize"
    >
      ◢
    </div>

    
    <div v-if="dictOpen" ref="dictEl" class="dict" @mousedown.stop>
      <div class="dict-head">
        <input
          ref="dictInput"
          v-model="dictQuery"
          class="dict-input"
          placeholder="输入日语单词，或关掉穿透后划选上面的原文"
          @keydown.enter.prevent="doLookup()"
          @keydown.esc.prevent="closeDict"
        />
        <button class="dict-btn" @click="doLookup()">查</button>
        <button class="dict-x" title="关闭（Esc）" @click="closeDict">×</button>
      </div>

      <p v-if="dictLoading" class="dim">查询中…</p>

      <template v-else-if="dictData && dictData.ok">
        <div class="dict-title">
          <b>{{ dictData.word || dictQuery }}</b>
          <span v-if="dictData.reading" class="reading">{{ dictData.reading }}</span>
          <span class="spacer" />
          <span class="badge" :class="{ good: dictData.exact }">{{ matchLabel }}</span>
        </div>

        <div v-if="dictData.pos?.length || dictData.jlpt" class="tags">
          <span v-for="p in dictData.pos" :key="p" class="tag">{{ p }}</span>
          <span v-if="dictData.jlpt" class="tag jlpt">{{ dictData.jlpt }}</span>
        </div>

        <ol class="meanings">
          <li v-for="(m, i) in dictData.meanings" :key="i">
            {{ m }}
            <em v-if="dictData.meaningsEn?.[i] && dictData.meaningsEn[i] !== m" class="en">{{ dictData.meaningsEn[i] }}</em>
          </li>
        </ol>

        <div v-if="dictData.more?.length" class="dict-more">
          <p class="more-ttl">相关词条</p>
          <p v-for="(m, i) in dictData.more" :key="i">
            <b>{{ m.word }}</b><span v-if="m.reading">（{{ m.reading }}）</span> {{ m.meaning }}
          </p>
        </div>

        
        <div v-if="!glossForm" class="dict-foot">
          <span class="dsrc">{{ sourceLabel(dictData.source) }}</span>
          <span class="spacer" />
          <button class="dict-btn" @click="startGloss">加入术语表</button>
          <span v-if="glossSaved" class="ok">已加入</span>
        </div>

        <div v-else class="gform">
          <p class="gform-ttl">加入术语表（保存的就是这次查到的内容）</p>
          <label class="grow">
            <span>原文</span>
            <b class="ro">{{ glossForm.source }}</b>
          </label>
          <label class="grow">
            <span>译文</span>
            <input v-model="glossForm.target" placeholder="查到的中文释义" />
          </label>
          <label class="grow">
            <span>分类</span>
            <select v-model="glossForm.category">
              <option value="">未分类</option>
              <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
            </select>
          </label>
          <label class="grow">
            <span>备注</span>
            <input v-model="glossForm.note" placeholder="自己的理解、梗、上下文（可选）" />
          </label>
          <div class="gform-row">
            <button class="dict-btn" @click="saveGloss">保存</button>
            <button class="dict-btn ghost" @click="glossForm = null">取消</button>
          </div>
        </div>
      </template>

      <p v-else-if="dictQuery" class="dim">
        没查到「{{ dictQuery }}」。<br />
        如果是游戏自造词，直接在下面加进术语表即可；整句可以回主界面点「强制翻译」。
      </p>
      <p v-else class="dim">
        输入一个词，或点「穿透」关掉穿透后划选字幕里的日语原文。<br />
        关闭面板会自动恢复穿透，不会一直挡着游戏。
      </p>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { applyCustomTheme } from "../utils/theme.js";

const translation = ref("");
const sourceText = ref("");
const translateFailed = ref(false);
const passThrough = ref(true);
const hovered = ref(false);

const dictOpen = ref(false);
const dictQuery = ref("");
const dictLoading = ref(false);
const dictData = ref(null);
const dictInput = ref(null);

const categories = ref([]);
const glossForm = ref(null);
const glossSaved = ref(false);

const moreOpen = ref(false);
const moreEl = ref(null);
const dictEl = ref(null);
const speaking = ref(false);
const toast = ref("");
let toastTimer = 0;

const autoTranslate = ref(true);
const translateBusy = ref(false);
const translateSkipped = ref(false);

const settings = reactive({ fontSize: 18, bgColor: "#000000", opacity: 0.62, showSource: true });
const current = ref(null);

const idleBar = computed(() => passThrough.value && !hovered.value && !dictOpen.value);
const interactive = computed(() => hovered.value || !passThrough.value || dictOpen.value);
const selectable = computed(() => !passThrough.value && !dictOpen.value);
const showSource = computed(() => settings.showSource !== false);

const matchLabel = computed(() => {
  const d = dictData.value;
  if (!d || !d.ok) return "";
  if (d.source === "glossary") return "术语表";
  if (d.matchType === "word") return "精确词条";
  if (d.matchType === "reading") return "同音词条";
  if (d.matchType === "translate") return "翻译释义";
  return "相关词条";
});

let offs = [];
let restorePassThrough = false;
let dictSeq = 0;

const EDGE =
  /^[\s「」『』（）()【】\[\]、。，,.!?！？…・~〜\-—:：;；"'“”‘’*]+|[\s「」『』（）()【】\[\]、。，,.!?！？…・~〜\-—:：;；"'“”‘’*]+$/g;


function apply(snapshot) {
  if (!snapshot) return;
  if (snapshot.settings) Object.assign(settings, snapshot.settings);
  if (typeof snapshot.passThrough === "boolean") passThrough.value = snapshot.passThrough;

  current.value = snapshot.current || null;
  const cur = snapshot.current;
  if (cur) {
    translation.value = String(cur.translatedText || "");
    sourceText.value = String(cur.text || "");
    translateFailed.value = Boolean(cur.translateFailed) && !cur.translatedText;
    translateSkipped.value = Boolean(cur.translateSkipped) && !cur.translatedText;
  } else if (snapshot.visible === false) {
    translation.value = "";
    sourceText.value = "";
    translateFailed.value = false;
    translateSkipped.value = false;
  }
}

function applyTranslateState(payload) {
  if (!payload) return;
  if (typeof payload.auto === "boolean") autoTranslate.value = payload.auto;
  if (typeof payload.busy === "boolean") translateBusy.value = payload.busy;
}

async function toggleAutoTranslate() {
  const next = !autoTranslate.value;
  autoTranslate.value = next;
  try {
    const res = await window.studio.translateAuto?.(next);
    if (res && typeof res.auto === "boolean") autoTranslate.value = res.auto;
    flash(next ? "自动翻译已开" : "自动翻译已关（只显示原文，可点「强译」补单句）");
  } catch (err) {
    autoTranslate.value = !next;
    flash(`切换自动翻译失败：${err.message}`);
  }
}

async function forceTranslate() {
  const text = (sourceText.value || "").trim();
  if (!text) {
    flash("还没有识别到原文");
    return;
  }
  if (translateBusy.value) {
    flash("正在翻译，稍等…");
    return;
  }
  translateBusy.value = true;
  translateFailed.value = false;
  translateSkipped.value = false;
  try {
    const res = await window.studio.translateForce?.({ text });
    if (res && res.ok && res.translatedText) {
      translation.value = res.translatedText;
      flash(`已强制翻译（${res.elapsedMs ?? "-"}ms）`);
    } else {
      translateFailed.value = true;
      flash(`强制翻译失败：${(res && (res.hint || res.error || res.reason)) || "未知原因"}`);
    }
  } catch (err) {
    translateFailed.value = true;
    flash(`强制翻译失败：${err.message}`);
  } finally {
    translateBusy.value = false;
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme || "dark";
}

function sourceLabel(source) {
  if (!source) return "";
  if (source === "glossary") return "来自术语表";
  if (source === "jisho") return "Jisho / JMdict · 机翻";
  if (source.startsWith("translate:")) return "词典未收录 · 翻译通道";
  return source;
}


let dragging = false;

function onBarDown(event) {
  const t = event.target;
  if (t && typeof t.closest === "function" && t.closest("button, input, select, .dict, .rz, .more")) return;
  if (event.button !== 0) return;
  event.preventDefault();
  dragStart();
}

function onBarDblClick(event) {
  const t = event.target;
  if (t && typeof t.closest === "function" && t.closest("button, input, select, .dict")) return;
  togglePassThrough();
}

function dragStart() {
  if (dragging || rz) return;
  dragging = true;
  Promise.resolve(window.studio.overlayDragStart?.()).catch(() => {});
}

function dragEnd() {
  if (!dragging) return;
  dragging = false;
  Promise.resolve(window.studio.overlayDragEnd?.()).catch(() => {});
}


let rz = null;

function startResize(ev) {
  if (dragging) return;
  if (ev.button !== undefined && ev.button !== 0) return;
  rz = { w: window.innerWidth, h: window.innerHeight, x: ev.screenX, y: ev.screenY, frame: 0 };
  window.addEventListener("mousemove", onResizeMove);
  window.addEventListener("mouseup", endResize);
}

function onResizeMove(ev) {
  if (!rz) return;
  const width = Math.round(rz.w + (ev.screenX - rz.x));
  const height = Math.round(rz.h + (ev.screenY - rz.y));
  if (rz.frame) return;
  rz.frame = requestAnimationFrame(() => {
    if (!rz) return;
    rz.frame = 0;
    Promise.resolve(window.studio.overlayResize?.({ width, height })).catch(() => {});
  });
}

function endResize() {
  if (!rz) return;
  if (rz.frame) cancelAnimationFrame(rz.frame);
  rz = null;
  window.removeEventListener("mousemove", onResizeMove);
  window.removeEventListener("mouseup", endResize);
}

function resetSize() {
  Promise.resolve(window.studio.overlayResize?.({ width: 1000, height: 220 })).catch(() => {});
}


async function setPassThrough(next, persist = true) {
  const before = passThrough.value;
  try {
    const res = await window.studio.overlaySetPassThrough(persist ? next : { value: next, persist: false });
    passThrough.value = res && typeof res.passThrough === "boolean" ? res.passThrough : next;
  } catch (err) {
    passThrough.value = before;
    flash(`切换穿透失败：${err?.message || err}`);
  }
}

async function togglePassThrough() {
  restorePassThrough = false;
  if (!passThrough.value) {
    if (dictOpen.value) await closeDict();
    if (moreOpen.value) await closeMore();
  }
  await setPassThrough(!passThrough.value);
}

async function toggleSource() {
  const next = !showSource.value;
  settings.showSource = next;
  try {
    await window.studio.overlaySetStyle({ showSource: next });
  } catch {
  }
}


let roomBefore = 0;

async function ensureRoom(panelEl) {
  try {
    const panelH = panelEl ? panelEl.offsetHeight : 220;
    const need = Math.ceil(panelH) + 52;
    if (!roomBefore) roomBefore = window.innerHeight;
    Promise.resolve(window.studio.overlayHot?.(need)).catch(() => {});
    if (need > window.innerHeight) {
      await window.studio.overlayResize?.({ width: window.innerWidth, height: need });
    }
  } catch {
  }
}

async function releaseRoom() {
  Promise.resolve(window.studio.overlayHot?.(0)).catch(() => {});
  if (!roomBefore) return;
  const height = roomBefore;
  roomBefore = 0;
  try {
    await window.studio.overlayResize?.({ width: window.innerWidth, height });
  } catch {
  }
}

async function openDict() {
  dictOpen.value = true;
  glossSaved.value = false;
  if (passThrough.value) {
    restorePassThrough = true;
    await setPassThrough(false, false);
  }
  await nextTick();
  await ensureRoom(dictEl.value);
  Promise.resolve(window.studio.overlayFocus?.()).catch(() => {});
  setTimeout(() => dictInput.value?.focus(), 40);
}

async function closeDict() {
  dictOpen.value = false;
  glossForm.value = null;
  if (!moreOpen.value) await releaseRoom();
  if (restorePassThrough && !moreOpen.value) {
    restorePassThrough = false;
    await setPassThrough(true, false);
  }
}

async function openMoreMenu() {
  try {
    await window.studio.overlayMenuOpen?.();
  } catch {
    flash("打开菜单失败");
  }
}

async function closeMore() {
  moreOpen.value = false;
}

function bumpFont(delta) {
  const next = Math.min(Math.max(settings.fontSize + delta, 12), 48);
  Promise.resolve(window.studio.overlaySetStyle?.({ fontSize: next })).catch(() => {});
  settings.fontSize = next;
}

async function hide() {
  if (dictOpen.value) await closeDict();
  if (moreOpen.value) await closeMore();
  Promise.resolve(window.studio.toggleOverlay?.()).catch(() => {});
}


function flash(msg) {
  toast.value = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.value = "";
  }, 1400);
}

async function copySubtitle() {
  const text = [sourceText.value, translation.value].filter(Boolean).join("\n").trim();
  if (!text) {
    flash("还没有字幕内容");
    return;
  }
  try {
    const res = await window.studio.clipboardWrite?.(text);
    if (!res || !res.ok) await navigator.clipboard.writeText(text);
  } catch {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      flash("复制失败");
      return;
    }
  }
  flash("已复制字幕");
}

let speakSeq = 0;
function speak() {
  const synth = window.speechSynthesis;
  const ja = sourceText.value && /[\u3040-\u30ff]/.test(sourceText.value);
  const text = (ja ? sourceText.value : translation.value || sourceText.value || "").trim();
  if (!text || !synth) {
    flash("这台机器没有可用的语音合成");
    return;
  }
  const seq = ++speakSeq;
  if (speaking.value) {
    synth.cancel();
    speaking.value = false;
    return;
  }
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = ja ? "ja-JP" : "zh-CN";
  utter.rate = 1;
  utter.onend = () => {
    if (seq === speakSeq) speaking.value = false;
  };
  utter.onerror = () => {
    if (seq !== speakSeq) return;
    speaking.value = false;
    flash("朗读失败（系统缺少对应语音包）");
  };
  speaking.value = true;
  synth.cancel();
  synth.speak(utter);
}

function setOpacity(event) {
  const value = Math.min(1, Math.max(0.15, Number(event?.target?.value ?? settings.opacity)));
  settings.opacity = value;
  Promise.resolve(window.studio.overlaySetStyle?.({ opacity: value })).catch(() => {});
}

function setBgColor(event) {
  const value = String(event?.target?.value || settings.bgColor);
  settings.bgColor = value;
  Promise.resolve(window.studio.overlaySetStyle?.({ bgColor: value })).catch(() => {});
}

function openSettings() {
  closeMore();
  Promise.resolve(window.studio.navigate?.("settings")).catch(() => {});
}

function openHistory() {
  closeMore();
  Promise.resolve(window.studio.navigate?.("history")).catch(() => {});
}


async function doLookup(raw) {
  const word = String(raw ?? dictQuery.value ?? "").replace(EDGE, "").trim();
  if (!word) return;
  if (word.length > 24) {
    dictData.value = { ok: false, reason: "too-long" };
    return;
  }
  dictQuery.value = word;
  dictLoading.value = true;
  glossSaved.value = false;
  glossForm.value = null;
  dictData.value = null;
  const seq = ++dictSeq;
  try {
    const res = await window.studio.dictLookup({ word, groupKey: "default" });
    if (seq === dictSeq) dictData.value = res;
  } catch (err) {
    if (seq === dictSeq) dictData.value = { ok: false, reason: err.message };
  } finally {
    if (seq === dictSeq) dictLoading.value = false;
  }
}

function lookupFromSelection() {
  if (dictOpen.value) return;
  const sel = window.getSelection();
  const word = String(sel || "").replace(EDGE, "").trim();
  if (!word) return;
  openDict();
  doLookup(word);
}

function resizeBy(dw, dh) {
  const width = Math.max(360, Math.round(window.innerWidth + dw));
  const height = Math.max(120, Math.round(window.innerHeight + dh));
  Promise.resolve(window.studio.overlayResize?.({ width, height })).catch(() => {});
}

function startGloss() {
  if (!dictData.value || !dictData.value.ok) return;
  const word = dictData.value.word || dictQuery.value;
  const meaning = (dictData.value.meanings || []).slice(0, 2).join("；");
  glossForm.value = { source: word, target: meaning, category: "", note: "" };
}

async function saveGloss() {
  if (!glossForm.value) return;
  const entry = {
    source: String(glossForm.value.source || "").trim(),
    target: String(glossForm.value.target || "").trim(),
    category: glossForm.value.category || "",
    note: glossForm.value.note || "",
  };
  if (!entry.source || !entry.target) return;
  try {
    await window.studio.upsertGlossary({ groupKey: "default", entry });
    glossSaved.value = true;
    glossForm.value = null;
    dictData.value = { ...dictData.value, source: "glossary" };
    categories.value = (await window.studio.glossaryCategories("default")) || [];
  } catch (err) {
    flash(`加入术语表失败：${err.message}`);
  }
}


onMounted(async () => {
  document.documentElement.classList.add("overlay-mode");

  offs.push(window.studio.onOverlayState((state) => apply(state)));
  offs.push(window.studio.onOverlayHover((flag) => (hovered.value = Boolean(flag))));
  offs.push(
    window.studio.onOverlayDragEnd
      ? window.studio.onOverlayDragEnd(() => {
          dragging = false;
        })
      : () => {}
  );
  offs.push(
    window.studio.onOverlayOpenDict
      ? window.studio.onOverlayOpenDict(() => {
          openDict();
        })
      : () => {}
  );
  offs.push(
    window.studio.onTheme?.((theme) => {
      applyTheme(theme);
    }) || (() => {})
  );

  offs.push(
    window.studio.onTranslateState
      ? window.studio.onTranslateState((payload) => applyTranslateState(payload))
      : () => {}
  );
  try {
    applyTranslateState(await window.studio.translateState?.());
  } catch {
  }

  try {
    const cfg = await window.studio.overlaySnapshot();
    apply(cfg);
    if (typeof cfg.passThrough === "boolean") passThrough.value = cfg.passThrough;
    if (cfg.passThrough === false) hovered.value = true;
  } catch {
  }

  try {
    categories.value = (await window.studio.glossaryCategories("default")) || [];
  } catch {
    categories.value = [];
  }

  try {
    const all = await window.studio.getSettings("default");
    applyTheme(all.ui?.theme || "dark");
    try {
      const current = await window.studio.themeCurrent?.();
      applyCustomTheme(current?.custom || null);
    } catch {
    }
  } catch {
  }
  offs.push(
    window.studio.onThemeVars?.((payload) => {
      if (!payload) return;
      applyTheme(payload.theme || "dark");
      applyCustomTheme(payload.custom || null);
    })
  );

  window.addEventListener("mouseup", dragEnd);
  window.addEventListener("blur", dragEnd);
  window.addEventListener("keydown", onKey);
  document.addEventListener("mousedown", onDocDown);
});

function onDocDown(event) {
  if (!moreOpen.value) return;
  const t = event.target;
  if (t && typeof t.closest === "function" && t.closest(".more, .menu-wrap")) return;
  closeMore();
}

function onKey(event) {
  if (event.key !== "Escape") return;
  if (moreOpen.value) {
    event.preventDefault();
    closeMore();
    return;
  }
  if (dictOpen.value) {
    event.preventDefault();
    closeDict();
  }
}

onBeforeUnmount(() => {
  dragEnd();
  endResize();
  clearTimeout(toastTimer);
  try {
    window.speechSynthesis?.cancel();
  } catch {
  }
  window.removeEventListener("mouseup", dragEnd);
  window.removeEventListener("blur", dragEnd);
  window.removeEventListener("keydown", onKey);
  document.removeEventListener("mousedown", onDocDown);
  for (const off of offs) {
    if (typeof off === "function") off();
  }
  offs = [];
});

</script>

<style>
/* 这个窗口是透明无边框的，html/body 只能全局设置（scoped 选不到 html）。
   注意：其余样式必须 scoped —— 否则 .bar / .trans 这类通用类名会泄漏到
   主界面的预览页和历史页（曾经导致历史里的译文被居中对齐）。 */
html.overlay-mode,
html.overlay-mode body {
  background: transparent !important;
  margin: 0;
  overflow: hidden;
}
</style>

<style scoped>
*,
*::before,
*::after {
  box-sizing: border-box;
}

.wrap {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  font-family: "Microsoft YaHei UI", "Segoe UI", system-ui, sans-serif;
  color: var(--text, #e6e8ea);
  user-select: none;
}

/* ---------------- 工具栏 ---------------- */

.bar {
  height: 34px;
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px;
  border-radius: 10px 10px 0 0;
  background: linear-gradient(180deg, rgba(24, 27, 34, 0.94), rgba(18, 20, 26, 0.9));
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-bottom: none;
 
  transition: opacity 0.25s ease;
}

/* 穿透且没悬停：变淡但不消失，鼠标一靠近就实体化 */
.wrap.idle .bar {
  opacity: 0.34;
}
.wrap.idle .bar:hover {
  opacity: 1;
}

.grip {
  color: var(--dim, #7d8795);
  font-size: 12px;
  letter-spacing: -1px;
  cursor: grab;
  padding: 0 2px;
}
.grip:active {
  cursor: grabbing;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--muted, #9aa4b2);
  letter-spacing: 0.04em;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dim, #5b6472);
  transition: background 0.2s;
}
.dot.on {
  background: var(--ok, #4ec98a);
}

.spacer {
  flex: 1;
}

.tb {
  height: 24px;
  padding: 0 9px;
  font-size: 11.5px;
  line-height: 1;
  color: var(--muted, #9aa4b2);
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid transparent;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s;
}
.tb:hover {
  color: var(--text, #e6e8ea);
  background: rgba(255, 255, 255, 0.1);
}
.tb.on {
  color: #fff;
  background: var(--accent, #2d6cdf);
  border-color: var(--accent, #2d6cdf);
}
.tb.sq {
  padding: 0 6px;
  font-family: ui-monospace, Consolas, monospace;
}
.tb.ghost {
  background: transparent;
}
.tb.ghost:hover {
  background: rgba(229, 72, 77, 0.16);
  color: #ff9a9a;
}
/* 「强译」进行中：变淡 + 光标 sandglass，避免连点把通道打到限流 */
.tb.busy {
  opacity: 0.55;
  cursor: progress;
}
.tb:disabled {
  opacity: 0.5;
  cursor: default;
}

.fsz {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  margin: 0 2px;
}
.fsv {
  min-width: 18px;
  text-align: center;
  font-size: 10.5px;
  color: var(--dim, #7d8795);
  font-variant-numeric: tabular-nums;
}

/* ---------------- 更多菜单（Luna 式溢出层） ---------------- */

.menu-wrap {
  position: relative;
  display: inline-flex;
}

.more {
  position: absolute;
  right: 0;
  top: 30px;
  width: 248px;
  padding: 10px;
  display: grid;
  gap: 9px;
  background: var(--bg-1, #1a1e24);
  border: 1px solid var(--border, #3a4250);
  border-radius: 10px;
  z-index: 30;
}

.mrow {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: var(--muted, #9aa4b2);
}
.mrow > span {
  flex: 0 0 46px;
}
.mrow > b {
  min-width: 34px;
  text-align: right;
  font-weight: 500;
  color: var(--text, #e6e8ea);
  font-variant-numeric: tabular-nums;
}
.mrow input[type="range"] {
  flex: 1;
  min-width: 0;
  accent-color: var(--accent, #2d6cdf);
}
.mrow input[type="color"] {
  width: 46px;
  height: 20px;
  padding: 0;
  border: 1px solid var(--border, #3a4250);
  border-radius: 5px;
  background: transparent;
  cursor: pointer;
}

.mini {
  height: 22px;
  padding: 0 8px;
  font-size: 11px;
  color: var(--text, #e6e8ea);
  background: var(--bg-2, #1c2027);
  border: 1px solid var(--line, #262b33);
  border-radius: 6px;
  cursor: pointer;
}
.mini:hover {
  border-color: var(--border, #3a4250);
  background: var(--panel-hover, #2f3640);
}

/* 操作提示：贴在工具栏右下，不挡字幕 */
.toast {
  position: absolute;
  right: 12px;
  bottom: -26px;
  padding: 3px 9px;
  font-size: 11px;
  color: #fff;
  background: rgba(0, 0, 0, 0.72);
  border-radius: 999px;
  white-space: nowrap;
  pointer-events: none;
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.18s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* ---------------- 字幕区 ---------------- */

.stage {
  position: relative;
  flex: 1;
  min-height: 0;
  border-radius: 0 0 10px 10px;
  overflow: hidden;
  /* 窗口级穿透由主进程 setIgnoreMouseEvents 控制；这里放开事件，鼠标贴上就能划选 */
  pointer-events: auto;
}
.stage.live {
  outline: 1px dashed rgba(120, 160, 255, 0.32);
  outline-offset: -3px;
}

.backdrop {
  position: absolute;
  inset: 0;
  border-radius: 0 0 10px 10px;
  pointer-events: none;
}

.lines {
  position: relative;
  height: 100%;
  padding: 10px 20px 14px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  overflow: hidden;
}

.trans,
.src {
  margin: 0;
  text-align: center;
  line-height: 1.5;
  /* 干净白字，一层淡淡的阴影就够了（下面已经有半透明黑底 backdrop） */
  color: #fff;

  word-break: break-word;
  cursor: text;
  user-select: text;
  letter-spacing: 0.01em;
}

.trans {
  /* 译文是"辅助阅读"的那一行：字重比原文轻一档、亮度收一点，
     不然两行一样重，整条字幕看起来全在抢注意力 */
  font-weight: 400;
  color: rgba(255, 255, 255, 0.82);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.src {
  font-weight: 500;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.empty {
  margin: 0;
  text-align: center;
  color: rgba(255, 255, 255, 0.5);
  font-size: 13px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.pulse {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ok, #4ec98a);
  animation: pulse 1.6s ease-in-out infinite;
}
@keyframes pulse {
  0%,
  100% {
    opacity: 0.25;
    transform: scale(0.85);
  }
  50% {
    opacity: 1;
    transform: scale(1.15);
  }
}

.hint-sel {
  position: absolute;
  right: 10px;
  bottom: 6px;
  font-size: 10px;
  color: rgba(160, 190, 255, 0.75);
  pointer-events: none;
}

/* ---------------- 右下角缩放把手 ---------------- */

.rz {
  position: absolute;
  right: 2px;
  bottom: 2px;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  color: rgba(200, 215, 255, 0.95);
  cursor: nwse-resize;
  border-radius: 4px 0 8px 0;
  background: rgba(20, 26, 38, 0.45);
  transition: opacity 0.15s, background 0.15s;
}
.rz.dim {
  opacity: 0.42;
}
.rz:hover {
  opacity: 1;
  background: rgba(120, 160, 255, 0.28);
  color: #fff;
}

/* ---------------- 查词面板 ---------------- */

.dict {
  position: absolute;
  left: 8px;
  right: 8px;
  top: 38px;
  max-height: calc(100% - 46px);
  overflow: auto;
  padding: 12px 14px;
  background: var(--panel, #23272f);
  border: 1px solid var(--border, #3a4250);
  border-radius: 12px;
}

.dict-head {
  display: flex;
  gap: 6px;
}
.dict-input {
  flex: 1;
  height: 32px;
  padding: 0 10px;
  font-size: 13px;
  color: var(--text, #e6e8ea);
  background: var(--bg-2, #1a1e24);
  border: 1px solid var(--border, #3a4250);
  border-radius: 8px;
  outline: none;
}
.dict-input:focus {
  border-color: var(--accent, #2d6cdf);
  box-shadow: 0 0 0 3px var(--accent-soft, rgba(45, 108, 223, 0.22));
}
.dict-btn {
  height: 32px;
  padding: 0 14px;
  font-size: 12.5px;
  color: #fff;
  background: var(--accent, #2d6cdf);
  border: none;
  border-radius: 8px;
  cursor: pointer;
}
.dict-btn.ghost {
  color: var(--muted, #9aa4b2);
  background: transparent;
  border: 1px solid var(--border, #3a4250);
}
.dict-x {
  width: 32px;
  height: 32px;
  color: var(--muted, #9aa4b2);
  background: transparent;
  border: none;
  border-radius: 8px;
  font-size: 18px;
  cursor: pointer;
}
.dict-x:hover {
  background: rgba(229, 72, 77, 0.16);
  color: #ff9a9a;
}

.dict-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 10px 0 4px;
  font-size: 16px;
}
.dict-title b {
  font-size: 19px;
}
.reading {
  color: var(--muted, #9aa4b2);
  font-size: 12.5px;
}
.badge {
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: 999px;
  color: var(--muted, #9aa4b2);
  background: var(--bg-2, #1a1e24);
  border: 1px solid var(--line, #2a2f38);
}
.badge.good {
  color: var(--ok, #4ec98a);
  border-color: rgba(78, 201, 138, 0.4);
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 6px 0;
}
.tag {
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: 5px;
  color: var(--muted, #9aa4b2);
  background: var(--bg-2, #1a1e24);
  border: 1px solid var(--line, #2a2f38);
}
.tag.jlpt {
  color: var(--warn, #e0b062);
  border-color: rgba(224, 176, 98, 0.4);
}

.meanings {
  margin: 8px 0;
  padding-left: 20px;
  font-size: 13.5px;
  line-height: 1.65;
}
.meanings li {
  margin: 2px 0;
}
.en {
  color: var(--dim, #7d8795);
  font-size: 11.5px;
  font-style: normal;
  margin-left: 6px;
}

/* 相关词条（注意不能叫 .more：⋯ 菜单也叫 .more 且是绝对定位，会盖住查词面板） */
.dict-more {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--line, #2a2f38);
  font-size: 12px;
  color: var(--muted, #9aa4b2);
}
.more-ttl {
  margin: 0 0 4px;
  color: var(--dim, #7d8795);
  font-size: 10.5px;
  letter-spacing: 0.06em;
}
.dict-more p {
  margin: 3px 0;
}
.dict-more b {
  color: var(--text, #e6e8ea);
}

.dict-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--line, #2a2f38);
}
.dsrc {
  font-size: 11px;
  color: var(--dim, #7d8795);
}
.ok {
  font-size: 11px;
  color: var(--ok, #4ec98a);
}

.dim {
  color: var(--muted, #9aa4b2);
  font-size: 12px;
  line-height: 1.7;
  margin: 10px 0 2px;
}

.gform {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--line, #2a2f38);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.gform-ttl {
  margin: 0;
  font-size: 11.5px;
  color: var(--muted, #9aa4b2);
}
.grow {
  display: flex;
  align-items: center;
  gap: 8px;
}
.grow span {
  width: 32px;
  flex: none;
  font-size: 11.5px;
  color: var(--muted, #9aa4b2);
}
.grow input,
.grow select,
.ro {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 9px;
  font-size: 12px;
  color: var(--text, #e6e8ea);
  background: var(--bg-2, #1a1e24);
  border: 1px solid var(--border, #3a4250);
  border-radius: 7px;
  outline: none;
}
.ro {
  display: flex;
  align-items: center;
  color: var(--muted, #9aa4b2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.grow input:focus,
.grow select:focus {
  border-color: var(--accent, #2d6cdf);
}
.gform-row {
  display: flex;
  gap: 8px;
  margin-top: 2px;
}
</style>
