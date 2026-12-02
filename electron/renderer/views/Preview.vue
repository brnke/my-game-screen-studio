<template>
  <div class="preview" :class="{ 'side-folded': sideCollapsed }">
    <aside class="side">
      <div class="side-head">
        <div class="side-tabs">
          <button class="side-tab" :class="{ active: sideTab === 'ctrl' }" @click="sideTab = 'ctrl'">控制台</button>
          <button class="side-tab" :class="{ active: sideTab === 'glossary' }" @click="showGlossaryTab">术语表</button>
        </div>
        <button class="icon-btn" title="收起侧边栏（Ctrl+B）" @click="toggleSide">«</button>
      </div>
      <div v-show="sideTab === 'ctrl'" class="side-body">
      <section class="card">
                <h4>
          来源
          <HelpTip text="窗口捕获只镜像画面、点不到游戏本体；老游戏（DirectDraw/独占全屏）黑屏时改用整屏捕获再框选。" :width="320" />
        </h4>
        <div class="modes">
          <div class="mode-group">
            <button
              class="mode-parent"
              :class="{ active: mode === 'window' || mode === 'screen' }"
              title="PC 窗口捕捉：抓取电脑上的窗口或整块屏幕"
              @click="onPcParentClick"
            >
              PC 窗口 / 整屏
              <span class="caret" :class="{ open: mode !== 'uvc' }">▾</span>
            </button>
</div>
          <button class="mode-uvc" :class="{ active: mode === 'uvc' }" @click="switchMode('uvc')">采集卡</button>
        </div>

        <select v-if="mode !== 'uvc'" v-model="selectedId" @change="onPick">
          <option value="">选择窗口或屏幕</option>
          <optgroup label="窗口">
            <option v-for="s in sources.windows" :key="s.id" :value="s.id">{{ s.title }}</option>
          </optgroup>
          <optgroup label="屏幕（整屏）">
            <option v-for="s in sources.screens" :key="s.id" :value="s.id">{{ s.title }}</option>
          </optgroup>
        </select>

        <select v-else v-model="selectedId" @change="onPick">
          <option value="">选择采集卡 / 摄像头</option>
          <option v-for="d in devices" :key="d.deviceId" :value="d.deviceId">
            {{ d.label || `视频设备 ${d.deviceId.slice(0, 6)}` }}
          </option>
        </select>

        <div class="row">
          <button :disabled="loading" @click="refresh">{{ loading ? "枚举中…" : "刷新" }}</button>
          <button class="primary" :disabled="!selectedId || capturing || starting" @click="start">{{ starting ? "正在启动…" : "开始捕获" }}</button>
          <button :disabled="!capturing" @click="stop">停止</button>
        </div>
        <p class="hint one-line" :title="captureHint">{{ captureHint }}</p>
      </section>

      <section class="card">
                <h4>
          声音
          <HelpTip text="整屏捕获才会把系统声音录进视频；窗口捕获不取声音（系统声音本来就在电脑上播放）。采集卡走音频输入设备。" :width="320" />
        </h4>
        <label class="row">
          <input
            v-model="audioEnabled"
            type="checkbox"
            :disabled="capturing || mode === 'window'"
            :title="mode === 'window' ? '窗口捕捉不取声音：系统声音本来就在电脑上播放；要录进视频请用整屏捕获' : ''"
            @change="onAudioChange"
          />
          捕获声音（{{ mode === "uvc" ? "采集卡音频" : mode === "window" ? "窗口捕捉不取声音" : "系统声音" }}）
        </label>
        <select v-if="mode === 'uvc'" v-model="audioDeviceId" :disabled="capturing || !audioEnabled">
          <option value="">默认音频输入</option>
          <option v-for="d in audioDevices" :key="d.deviceId" :value="d.deviceId">
            {{ d.label || `音频设备 ${d.deviceId.slice(0, 6)}` }}
          </option>
        </select>
        <label class="row">
          音量
          <input v-model.number="volume" type="range" min="0" max="1" step="0.05" :disabled="!audioOn" />
          <span class="val">{{ Math.round(volume * 100) }}%</span>
        </label>
        <p class="hint one-line" :title="audioNote">{{ audioNote }}</p>
      </section>

      <section class="card">
                <h4>
          OCR
          <HelpTip text="选区越小越快越准；画面变化时自动识别可以关掉，改用手动「识别选区」。识别不准时二值化重试能纠正「こ→3」这类字形混淆。" :width="340" />
        </h4>
        <label class="row">
          语言
          <select v-model="ocrLang" @change="saveLang">
            <option value="ja">日文</option>
            <option value="en">英文</option>
            <option value="zh-Hans">简体中文</option>
            <option value="zh-Hant">繁體中文</option>
          </select>
        </label>
        <label class="row">
          <input v-model="autoEnabled" type="checkbox" />
          画面变化时自动识别
        </label>
        <div class="row">
          <button :disabled="!capturing || busy" @click="snapshot('manual')">识别选区</button>
          <button :disabled="!lastOcr" @click="forceTranslate">强制翻译</button>
        </div>
        <button
          class="region-btn"
          :class="{ primary: regionEdit, armed: !regionEdit && capturing }"
          @click="toggleRegionEdit"
        >
          {{ regionEdit ? "✓ 完成框选" : "✛ 框选识别区域" }}
        </button>
        <p class="hint one-line" :title="ocrStatus">{{ ocrStatus }}</p>
      </section>

      <section class="card">
                <h4>
          动作
          <HelpTip text="截图存到「设置 → 存储位置」的截图目录；录制保存为 webm 到录制目录。投屏窗只是镜像当前画面。" :width="320" />
        </h4>
        <div class="row">
          <button :disabled="!capturing" @click="screenshot(false)">截图 CG</button>
          <button :disabled="!capturing" :class="{ danger: recording }" @click="toggleRecord">
            {{ recording ? `停止 ${recordSeconds}s` : "录制片段" }}
          </button>
        </div>
        <div class="row">
          <button :disabled="!capturing" @click="toggleProjector">{{ projectorOpen ? "关闭投屏" : "打开投屏" }}</button>
          <button :disabled="!capturing || region.width <= 0" @click="clearRegion">清除选区</button>
        </div>
        <div class="row">
          <button :title="overlayVisible ? '隐藏字幕窗' : '显示字幕窗'" @click="toggleOverlay">
            {{ overlayVisible ? "隐藏字幕窗" : "显示字幕窗" }}
          </button>
          <button
            :class="{ warning: !overlayPassThrough }"
            :title="overlayPassThrough ? '鼠标穿透中，点一下变成可操作（可拖动、可划选）' : '可操作中，点一下恢复鼠标穿透'"
            @click="togglePassThrough"
          >
            {{ overlayPassThrough ? "穿透：开" : "穿透：关" }}
          </button>
        </div>

        <div class="row">
          <button @click="showGlossaryTab">术语表</button>
          <button @click="clearDict">关闭查词</button>
        </div>
        <p v-if="recordMsg" class="hint one-line" :title="recordMsg">{{ recordMsg }}</p>
      </section>

      <section class="card">
                <h4>
          状态
          <HelpTip text="依次是：帧尺寸、亮度与画面变化率、OCR 每分钟次数与耗时、翻译耗时与预翻译命中率、上次触发原因。" :width="320" />
        </h4>
        <ul class="perf">
          <li class="one-line" :title="currentTitle">{{ currentTitle || "未选择" }}（{{ modeLabel }}）</li>
          <li>{{ hud.width }}×{{ hud.height }} · 亮度 {{ hud.luma }} · 变化 {{ (hud.diff * 100).toFixed(1) }}%</li>
          <li>OCR {{ perf.ocrPerMinute ?? 0 }}/分 · {{ Math.round(perf.avgOcrMs || 0) }} ms</li>
          <li>翻译 {{ Math.round(perf.avgTranslateMs || 0) }} ms · 命中 {{ Math.round((perf.cacheHitRate || 0) * 100) }}%</li>
          <li>上次触发 {{ perf.lastReason || "—" }}</li>
        </ul>
        <p v-if="hud.blackFrames > 15 && mode === 'window'" class="warn">
          窗口捕获持续黑屏：多数是 DirectDraw / 独占全屏 / 硬件覆盖的老游戏，窗口方式拿不到画面。
          <button class="mini primary" @click="fallbackToScreen">改用整屏捕获</button>
        </p>
        <p v-else-if="hud.blackFrames > 15" class="warn one-line">画面持续黑屏，检查 HDCP / USB 带宽</p>
      </section>
      </div>

      
      <GlossaryPanel
        ref="glossaryPanel"
        v-show="sideTab === 'glossary'"
        :group-key="'default'"
        :focus-word="glossaryFocus"
      />
    </aside>

    <button v-if="sideCollapsed" class="unfold" title="展开侧边栏（Ctrl+B）" @click="toggleSide">»</button>

    <section class="stage">
      <div
        ref="screenEl"
        class="screen"
        :class="{ editing: regionEdit }"
        @contextmenu.prevent="onContextMenu"
        @mousedown.prevent="onDown"
        @mousemove.prevent="onMove"
        @mouseup.prevent="onUp"
        @mouseleave="onUp"
      >
        <video ref="videoEl" class="video" muted playsinline />
        <div v-if="!capturing" class="placeholder">
          <p>选择来源后点「开始捕获」</p>
          <p class="hint">
            框选识别区域
            <HelpTip text="在画面上拖出字幕区域；框内拖动可移动，右下角可缩放。窗口捕获只镜像画面，点不到游戏本体。" :width="300" />
          </p>
        </div>
        <div v-if="capturing && region.width > 0 && regionVisible" class="region" :style="regionStyle">
          <span class="handle" @mousedown.stop.prevent="startResize" />
        </div>
      </div>

      <div class="bar" :class="{ folded: barFolded, empty: !translationText && !lastOcr }">
        <button class="bar-fold" :title="barFolded ? '展开译文栏' : '收起译文栏（Ctrl+Shift+B）'" @click="toggleBar">
          {{ barFolded ? "▴" : "▾" }}
        </button>
        <div class="line">
          <span class="tag tag-trans">译文</span>
          <span class="text trans selectable" title="选中一个词即可查义" @mouseup="lookupFromSelection" @dblclick="lookupFromSelection">{{ translationText || "—" }}</span>
        </div>
        <div class="line">
          <span class="tag tag-orig">原文</span>
          <span class="text orig selectable" title="选中一个词即可查义" @mouseup="lookupFromSelection" @dblclick="lookupFromSelection">
            {{ lastOcr || "—" }}
          </span>
        </div>
      </div>
    </section>

    
    <div v-if="dict.show" class="dict" :style="dictStyle" @mousedown.stop>
      <div class="dict-head">
        <span class="dict-word">{{ dict.data?.ok ? dict.data.word || dict.query : dict.query }}</span>
        <span v-if="dict.data?.reading" class="dict-reading">{{ dict.data.reading }}</span>
        <span class="spacer-x" />
        <span v-if="dict.data?.ok" class="dict-badge" :class="{ good: dict.data.exact }">{{ dictMatchLabel }}</span>
        <button class="dict-close" title="关闭" @click="closeDict()">×</button>
      </div>
      <p v-if="dict.loading" class="dict-loading">查询中…</p>
      <template v-else-if="dict.data && dict.data.ok">
        <div v-if="dict.data.pos?.length || dict.data.jlpt" class="dict-tags">
          <span v-for="p in dict.data.pos" :key="p" class="chip">{{ p }}</span>
          <span v-if="dict.data.jlpt" class="chip jlpt">{{ dict.data.jlpt }}</span>
        </div>
        <ol class="dict-meanings">
          <li v-for="(m, i) in dict.data.meanings" :key="i">
            {{ m }}
            <em v-if="dict.data.meaningsEn?.[i] && dict.data.meaningsEn[i] !== m" class="en">{{ dict.data.meaningsEn[i] }}</em>
          </li>
        </ol>
        <div v-if="dict.data.more?.length" class="dict-more">
          <p class="dict-more-ttl">相关词条</p>
          <p v-for="(m, i) in dict.data.more" :key="i">
            <b>{{ m.word }}</b><span v-if="m.reading">（{{ m.reading }}）</span> {{ m.meaning }}
          </p>
        </div>
        <div v-if="!glossForm.open" class="dict-foot">
          <span class="dict-src">{{ sourceLabel(dict.data.source) }}</span>
          <span class="spacer-x" />
          <button class="mini" @click="startGloss">加入术语表</button>
          <button class="mini" @click="showGlossaryTab">管理</button>
        </div>

        
        <div v-else class="gform">
          <p class="gform-ttl">加入术语表（保存查询结果）</p>
          <label class="grow">
            <span>原文</span>
            <b class="gform-ro" :title="glossForm.source">{{ glossForm.source }}</b>
          </label>
          <label class="grow">
            <span>译文</span>
            <input v-model="glossForm.target" placeholder="查到的中文释义" />
          </label>
          <label class="grow">
            <span>分类</span>
            <select v-model="glossForm.category">
              <option value="">未分类</option>
              <option v-for="c in glossaryCategories" :key="c" :value="c">{{ c }}</option>
            </select>
          </label>
          <label class="grow">
            <span>备注</span>
            <input v-model="glossForm.note" placeholder="自己的理解 / 梗 / 上下文（可选）" />
          </label>
          <div class="gform-row">
            <button class="mini primary" @click="saveGloss">保存</button>
            <button class="mini" @click="glossForm.open = false">取消</button>
          </div>
        </div>
      </template>
      <p v-else class="dict-loading">没查到「{{ dict.query }}」，可以直接点「强制翻译」看整句。</p>
    </div>

    
    <audio ref="audioEl" class="audio" playsinline />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { thresholdOf } from "../utils/thresholds.js";
import GlossaryPanel from "../components/GlossaryPanel.vue";
import HelpTip from "../components/HelpTip.vue";

// 「整屏捕捉」作为「PC 窗口捕捉」的二级子项
const pcModes = [
  { id: "window", label: "窗口" },
  { id: "screen", label: "整屏" },
];
const pcMenuOpen = ref(true);

const mode = ref("window");
const sources = reactive({ windows: [], screens: [] });
const devices = ref([]);
const audioDevices = ref([]);
const selectedId = ref("");
const audioDeviceId = ref("");
const audioEnabled = ref(true);
const audioOn = ref(false);
const volume = ref(1);
const loading = ref(false);
const capturing = ref(false);
const busy = ref(false);
const autoEnabled = ref(true);
const ocrLang = ref("ja");
const ocrStatus = ref("等待捕获");
const autoStartTarget = ref("");
const audioNote = ref("声音会从扬声器实时回放");
const lastOcr = ref("");
const translationText = ref("");
const overlayVisible = ref(true);

const sideTab = ref("ctrl");
const glossaryFocus = ref("");
const glossaryPanel = ref(null);
const glossForm = reactive({ open: false, source: "", target: "", category: "", note: "" });
const overlayPassThrough = ref(true);
const sideCollapsed = ref(localStorage.getItem("mgs.sideCollapsed") === "1");
const barFolded = ref(localStorage.getItem("mgs.barFolded") === "1");
const ocrCfg = reactive({ autoFullFrame: false, retryVariants: true, vertical: "auto" });
const glossaryCategories = ref([]);
const projectorOpen = ref(false);
const recording = ref(false);
const recordSeconds = ref(0);
const recordMsg = ref("");
const region = reactive({ x: 0, y: 0, width: 0, height: 0 });
const regionVisible = ref(true);
const regionEdit = ref(false);
const perf = reactive({ ocrPerMinute: 0, avgOcrMs: 0, avgTranslateMs: 0, cacheHitRate: 0, lastReason: null });
const hud = reactive({ width: 0, height: 0, luma: 255, diff: 0, blackFrames: 0 });
const dict = reactive({ show: false, x: 0, y: 0, flip: false, loading: false, query: "", data: null, category: "" });

const videoEl = ref(null);
const audioEl = ref(null);
const screenEl = ref(null);

const live = { luma: 255, diff: 0, blackFrames: 0, width: 0, height: 0 };

const captureCanvas = document.createElement("canvas");
const small = document.createElement("canvas");
small.width = 64;
small.height = 36;

let videoStream = null;
let audioStream = null;
let embeddedAudio = false;
let diffTimer = 0;
let perfTimer = 0;
let hudTimer = 0;
let healthTimer = 0;
let offHandlers = [];
let prevGray = null;
let lastTriggerAt = 0;
let lastChangeAt = 0;
let lastOcrCost = 0;
let layoutTick = ref(0);
let disposed = false;
let captureToken = 0;
let ocrSeq = 0;
const starting = ref(false);
let recorder = null;
let recordChunks = [];
let recordDiscard = false;
let recordTimer = 0;
let drag = null; // { kind: 'new'|'move'|'resize', start..., origin }

const modeLabel = computed(() => (mode.value === "uvc" ? "采集卡" : mode.value === "screen" ? "整屏" : "窗口"));

const currentTitle = computed(() => {
  if (mode.value === "uvc") return devices.value.find((d) => d.deviceId === selectedId.value)?.label || "";
  const all = [...sources.windows, ...sources.screens];
  return all.find((s) => s.id === selectedId.value)?.title || "";
});

const captureHint = computed(() => {
  if (capturing.value) return "框内拖动移动选区，右下角缩放，框外拖动重新选取";
  return mode.value === "uvc" ? "采集卡来源默认整帧识别" : "捕获后可在画面上框选字幕区域";
});

const regionStyle = computed(() => {
  layoutTick.value;
  live.width;
  live.height;
  const box = screenEl.value?.getBoundingClientRect();
  const content = contentRect();
  if (!box || !content) return { display: "none" };
  return {
    left: `${content.left - box.left + region.x * content.width}px`,
    top: `${content.top - box.top + region.y * content.height}px`,
    width: `${region.width * content.width}px`,
    height: `${region.height * content.height}px`,
  };
});

const dictStyle = computed(() => ({
  left: `${dict.x}px`,
  top: `${dict.y}px`,
  transform: dict.flip ? "translateY(-100%)" : "none",
}));


async function refresh() {
  loading.value = true;
  try {
    if (mode.value === "uvc") {
      const all = await navigator.mediaDevices.enumerateDevices();
      devices.value = all.filter((d) => d.kind === "videoinput");
      audioDevices.value = all.filter((d) => d.kind === "audioinput");
      if (!devices.value.some((d) => d.deviceId === selectedId.value)) selectedId.value = devices.value[0]?.deviceId || "";
    } else {
      const list = await window.studio.listSources();
      sources.windows = list.windows || [];
      sources.screens = list.screens || [];
      const pool = mode.value === "screen" ? sources.screens : sources.windows;
      if (!pool.some((s) => s.id === selectedId.value)) selectedId.value = pool[0]?.id || "";
    }
  } finally {
    loading.value = false;
  }
}

function switchMode(next) {
  if (mode.value === next) return;
  stop();
  mode.value = next;
  selectedId.value = "";
  refresh();
}

// 点击「PC 窗口捕捉」父项：采集卡态下切回窗口并展开，否则切换展开
function onPcParentClick() {
  if (mode.value === "uvc") switchMode("window");
  else refresh();
}


async function fallbackToScreen() {
  if (mode.value === "screen") return;
  const windowSource = mode.value === "window" ? selectedId.value : "";
  stop();
  mode.value = "screen";
  selectedId.value = "";
  await refresh();
  if (!selectedId.value) {
    ocrStatus.value = "没有找到可用的屏幕源";
    return;
  }
  if (!(await start())) return;
  ocrStatus.value = "已改用整屏捕获：在画面上框出游戏窗口区域即可识别";

  if (!windowSource) return;
  try {
    const res = await window.studio.windowRect?.({ sourceId: windowSource });
    if (!res?.ok || !res.region) return;

    const wantedId = res.displayId ? String(res.displayId) : "";
    const screens = sources.screens || [];
    const target = wantedId
      ? screens.find((s) => String(s.displayId || "") === wantedId)
      : Number.isInteger(res.displayIndex) ? screens[res.displayIndex] : null;
    if (target && target.id && target.id !== selectedId.value) {
      await stop();
      selectedId.value = target.id;
      await start();
    }

    Object.assign(region, res.region);
    await window.studio.setOcrRegion({ groupKey: "default", region: { ...region } });
    ocrStatus.value = "已改用整屏捕获，并自动框住游戏窗口；框不准可以再拖一下";
  } catch {
  }
}

function kindOfSource(id) {
  return String(id || "").startsWith("screen:") ? "screen" : "window";
}

function onPick() {
  const picked = selectedId.value;
  if (!picked) return;
  const kind = kindOfSource(picked);
  if (mode.value !== kind) mode.value = kind;
  if (capturing.value) stop();
  captureHint.value =
    kind === "screen"
      ? "整屏捕获：捕获后可框选字幕区域；系统声音会一起录进视频"
      : "窗口捕获：只镜像画面、不取声音；老游戏黑屏时改选下面「屏幕（整屏）」";
}

function onAudioChange() {
  if (capturing.value) {
    openAudioOnly().catch(() => {});
  }
}


function videoConstraints() {
  return mode.value === "uvc"
    ? { deviceId: { exact: selectedId.value }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }
    : {
        mandatory: {
          chromeMediaSource: "desktop",
          chromeMediaSourceId: selectedId.value,
          maxWidth: 1280,
          maxHeight: 800,
          maxFrameRate: 15,
        },
      };
}

function audioConstraints() {
  if (mode.value === "uvc") {
    const base = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    return audioDeviceId.value ? { deviceId: { exact: audioDeviceId.value }, ...base } : base;
  }
  return { mandatory: { chromeMediaSource: "desktop" } };
}


function withTimeout(promise, ms, label) {
  let timer = 0;
  let timedOut = false;
  const guard = new Promise((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      const err = new Error(`${label}超时（${Math.round(ms / 1000)}s 无响应）`);
      err.name = "TimeoutError";
      reject(err);
    }, ms);
  });
  return Promise.race([promise, guard]).finally(() => {
    clearTimeout(timer);
    if (timedOut) {
      Promise.resolve(promise)
        .then((late) => {
          try {
            for (const track of late.getTracks()) track.stop();
          } catch {
          }
        })
        .catch(() => {});
    }
  });
}

const GET_MEDIA_TIMEOUT_MS = 9000;

async function captureWithDisplayMedia(stale) {
  if (mode.value === "uvc") return null;
  if (typeof navigator.mediaDevices?.getDisplayMedia !== "function") return null;
  if (typeof window.studio.captureDisplaySource !== "function") return null;
  try {
    await window.studio.captureDisplaySource(selectedId.value);
  } catch {
    return null;
  }
  const wantAudio = audioEnabled.value && mode.value === "screen";
  const tries = wantAudio ? [{ video: { cursor: "never" }, audio: true }, { video: { cursor: "never" }, audio: false }] : [{ video: { cursor: "never" }, audio: false }];
  for (const constraints of tries) {
    try {
      const stream = await withTimeout(navigator.mediaDevices.getDisplayMedia(constraints), GET_MEDIA_TIMEOUT_MS, "无光标画面捕获");
      if (stale()) {
        for (const track of stream.getTracks()) track.stop();
        return null;
      }
      if (stream.getVideoTracks().length) return stream;
      for (const track of stream.getTracks()) track.stop();
    } catch {
    }
  }
  return null;
}

async function start() {
  if (!selectedId.value || starting.value) return false;
  stop();
  const token = captureToken;
  const stale = () => token !== captureToken;
  starting.value = true;

  try {
    if (mode.value !== "uvc") {
      const pool = mode.value === "screen" ? sources.screens : sources.windows;
      if (!pool.some((s) => s.id === selectedId.value)) {
        ocrStatus.value = "画面源已失效，请重新选择后再开始捕获";
        return false;
      }
    }

    let stream;
    let usedDisplayMedia = false;
    try {
      stream = await captureWithDisplayMedia(stale);
      usedDisplayMedia = Boolean(stream);
    } catch {
      stream = null;
    }
    if (!stream) {
      try {
        stream = await withTimeout(
          navigator.mediaDevices.getUserMedia({ video: videoConstraints(), audio: false }),
          GET_MEDIA_TIMEOUT_MS,
          "画面捕获",
        );
      } catch (err) {
        if (!stale()) ocrStatus.value = `捕获失败：${err.message}`;
        return false;
      }
    }
    if (stale()) {
      for (const track of stream.getTracks()) track.stop();
      return false;
    }

    videoStream = stream;
    embeddedAudio = false;

    if (usedDisplayMedia && stream.getAudioTracks().length > 0) {
      embeddedAudio = true;
      audioNote.value = `音频已接入：${stream.getAudioTracks()[0]?.label || "系统声音"}`;
    } else if (!audioEnabled.value) {
      audioNote.value = "未开启声音捕获";
    } else if (mode.value === "window") {
      audioNote.value = "窗口捕捉不取声音（系统声音照常在电脑上播放）；要录进视频请用整屏捕获";
    } else if (mode.value === "uvc") {
      try {
        const next = await withTimeout(
          navigator.mediaDevices.getUserMedia({ video: false, audio: audioConstraints() }),
          6000,
          "音频捕获",
        );
        if (stale()) {
          for (const track of next.getTracks()) track.stop();
          return;
        }
        audioStream = next;
        audioNote.value = `音频已接入：${audioStream.getAudioTracks()[0]?.label || "默认设备"}`;
      } catch (err) {
        if (!stale()) audioNote.value = `未取到声音（${err.name || err.message}），仅捕获画面`;
      }
    } else if (usedDisplayMedia) {
      try {
        const merged = await withTimeout(
          navigator.mediaDevices.getUserMedia({ video: videoConstraints(), audio: audioConstraints() }),
          GET_MEDIA_TIMEOUT_MS,
          "声音捕获",
        );
        if (stale()) {
          for (const track of merged.getTracks()) track.stop();
          return;
        }
        for (const track of merged.getVideoTracks()) track.stop();
        const nextAudio = new MediaStream(merged.getAudioTracks());
        if (nextAudio.getAudioTracks().length > 0) {
          audioStream = nextAudio;
          audioNote.value = `系统声音已接入：${nextAudio.getAudioTracks()[0]?.label || "系统混音"}`;
        } else {
          audioNote.value = "未取到系统声音，仅捕获画面";
        }
      } catch (err) {
        if (!stale()) audioNote.value = `未取到声音（${err.name || err.message}），仅捕获画面`;
      }
    } else {
      try {
        const merged = await withTimeout(
          navigator.mediaDevices.getUserMedia({ video: videoConstraints(), audio: audioConstraints() }),
          GET_MEDIA_TIMEOUT_MS,
          "画面与声音捕获",
        );
        if (stale()) {
          for (const track of merged.getTracks()) track.stop();
          return;
        }
        if (merged.getAudioTracks().length > 0) {
          for (const track of videoStream.getTracks()) track.stop();
          videoStream = merged;
          embeddedAudio = true;
          audioNote.value = `系统声音已接入：${merged.getAudioTracks()[0]?.label || "系统混音"}`;
        } else {
          for (const track of merged.getTracks()) track.stop();
          audioNote.value = "没拿到系统声音（游戏没在发声或回环被占用），仅捕获画面";
        }
      } catch (err) {
        if (!stale()) audioNote.value = `未取到声音（${err.name || err.message}），仅捕获画面`;
      }
    }

    const videoElement = videoEl.value;
    if (stale() || !videoElement) {
      for (const track of videoStream?.getTracks() || []) track.stop();
      videoStream = null;
      return false;
    }
    videoElement.muted = !embeddedAudio;
    videoElement.srcObject = videoStream;
    await videoElement.play().catch(() => {});
    if (stale()) return;
    bindAudioElement();
    applyVolume();

    const settings = videoStream.getVideoTracks()[0]?.getSettings() || {};
    live.width = settings.width || 0;
    live.height = settings.height || 0;
    layoutTick.value += 1;

    capturing.value = true;
    ocrStatus.value = "已捕获";
    prevGray = null;
    lastTriggerAt = 0;
    lastChangeAt = performance.now();

    try {
      const cap = await window.studio.startCapture({
        id: selectedId.value,
        type: mode.value === "uvc" ? "uvc" : "window",
        title: currentTitle.value,
        caps: {
          ...settings,
          pixelFormat: mode.value === "uvc" ? "camera" : "desktop",
          audio: audioStream !== null || embeddedAudio,
        },
      });
      if (cap && cap.ok === false) throw new Error(cap.reason || "capture-failed");
    } catch (err) {
      if (!stale()) {
        stop();
        ocrStatus.value = `启动捕获失败：${err?.message || err}`;
      }
      return false;
    }
    if (stale()) return false;

    const videoTrack = videoStream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => {
        if (stale()) return;
        ocrStatus.value = "画面源已结束（窗口被关闭或设备断开）";
        stop();
      };
    }

    await refreshProjectorState();
    if (stale()) return false;
    startWatch();
    return true;
  } finally {
    starting.value = false;
  }
}

function stop() {
  captureToken += 1;
  ocrSeq += 1;
  stopRecording(true);
  if (diffTimer) clearInterval(diffTimer);
  diffTimer = 0;
  closeStreams();
  if (videoEl.value) videoEl.value.srcObject = null;
  capturing.value = false;
  window.studio.stopCapture().catch(() => {});
  prevGray = null;
  live.blackFrames = 0;
  lastOcr.value = "";
  translationText.value = "";
  ocrStatus.value = "已停止";
  recordSeconds.value = 0;
  recordMsg.value = "";
}

function closeStreams() {
  for (const stream of [audioStream, videoStream]) {
    if (!stream) continue;
    for (const track of stream.getTracks()) track.stop();
  }
  audioStream = null;
  videoStream = null;
  embeddedAudio = false;
  audioOn.value = false;
  if (audioEl.value) audioEl.value.srcObject = null;
}


function applyVolume() {
  const v = Math.min(Math.max(Number(volume.value) || 0, 0), 1);
  if (audioEl.value) audioEl.value.volume = v;
  if (videoEl.value && embeddedAudio) videoEl.value.volume = v;
}

watch(volume, () => applyVolume());

function bindAudioElement() {
  const el = audioEl.value;
  if (!el || !audioStream) {
    audioOn.value = Boolean(embeddedAudio);
    return;
  }
  el.srcObject = audioStream;
  el.volume = Math.min(Math.max(Number(volume.value) || 0, 0), 1);
  el.play()
    .then(() => {
      audioOn.value = true;
    })
    .catch((err) => {
      audioNote.value = `音频回放失败：${err.message}`;
      audioOn.value = false;
    });
}

async function openAudioOnly() {
  if (!capturing.value) return;
  if (recording.value) {
    audioNote.value = "录制中不能切换声音，先停止录制";
    return;
  }
  const token = captureToken;
  const stale = () => token !== captureToken;

  if (mode.value !== "uvc") {
    if (audioStream) {
      for (const track of audioStream.getTracks()) track.stop();
      audioStream = null;
    }
    const wantAudio = audioEnabled.value && mode.value !== "window";
    try {
      const next = await withTimeout(
        navigator.mediaDevices.getUserMedia({
          video: videoConstraints(),
          audio: wantAudio ? audioConstraints() : false,
        }),
        GET_MEDIA_TIMEOUT_MS,
        wantAudio ? "画面与声音捕获" : "画面捕获",
      );
      if (stale()) {
        for (const track of next.getTracks()) track.stop();
        return;
      }
      if (!wantAudio) {
        audioNote.value = "已关闭声音捕获";
      } else if (next.getAudioTracks().length > 0) {
        audioNote.value = `系统声音已接入：${next.getAudioTracks()[0]?.label || "系统混音"}`;
      } else {
        audioNote.value = "没拿到系统声音，仅捕获画面";
      }
      for (const track of videoStream?.getTracks() || []) track.stop();
      videoStream = next;
      embeddedAudio = wantAudio && next.getAudioTracks().length > 0;
      const videoElement = videoEl.value;
      if (videoElement) {
        videoElement.muted = !embeddedAudio;
        videoElement.srcObject = videoStream;
        await videoElement.play().catch(() => {});
      }
      bindAudioElement();
      applyVolume();
    } catch (err) {
      if (!stale()) audioNote.value = `切换声音失败：${err.name || err.message}`;
    }
    return;
  }

  if (audioStream) {
    for (const track of audioStream.getTracks()) track.stop();
    audioStream = null;
  }
  if (!audioEnabled.value) {
    audioNote.value = "已关闭声音捕获";
    audioOn.value = false;
    return;
  }
  try {
    const next = await withTimeout(
      navigator.mediaDevices.getUserMedia({ video: false, audio: audioConstraints() }),
      6000,
      "音频捕获",
    );
    if (stale()) {
      for (const track of next.getTracks()) track.stop();
      return;
    }
    audioStream = next;
    bindAudioElement();
    audioNote.value = `音频已接入：${audioStream.getAudioTracks()[0]?.label || "默认设备"}`;
  } catch (err) {
    if (!stale()) audioNote.value = `切音频失败：${err.name || err.message}`;
  }
}


function grabFrame() {
  const video = videoEl.value;
  if (!video || !video.videoWidth) return false;

  const scale = Math.min(1, 1280 / video.videoWidth);
  const w = Math.round(video.videoWidth * scale);
  const h = Math.round(video.videoHeight * scale);
  if (captureCanvas.width !== w || captureCanvas.height !== h) {
    captureCanvas.width = w;
    captureCanvas.height = h;
  }
  captureCanvas.getContext("2d", { alpha: false }).drawImage(video, 0, 0, w, h);
  return true;
}

function frameDiff() {
  if (!grabFrame()) return;
  const ctx = small.getContext("2d", { willReadFrequently: true });
  const hasRegion = region.width > 0 && region.height > 0;
  const sx = hasRegion ? region.x * captureCanvas.width : 0;
  const sy = hasRegion ? region.y * captureCanvas.height : 0;
  const sw = Math.max(hasRegion ? region.width * captureCanvas.width : captureCanvas.width, 1);
  const sh = Math.max(hasRegion ? region.height * captureCanvas.height : captureCanvas.height, 1);

  ctx.drawImage(captureCanvas, sx, sy, sw, sh, 0, 0, small.width, small.height);
  const { data } = ctx.getImageData(0, 0, small.width, small.height);

  const gray = new Uint8ClampedArray(small.width * small.height);
  let sum = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const g = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
    gray[p] = g;
    sum += g;
  }

  live.luma = Math.round(sum / gray.length);
  live.blackFrames = live.luma < 8 ? live.blackFrames + 1 : 0;
  live.diff = prevGray ? diffOf(prevGray, gray) : 0;
  prevGray = gray;
}

function diffOf(a, b, pixelDelta = 22) {
  if (!a || !b || a.length !== b.length) return 1;
  let changed = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > pixelDelta) changed++;
  return changed / a.length;
}

function startWatch() {
  if (diffTimer) clearInterval(diffTimer);
  diffTimer = setInterval(() => {
    if (!capturing.value) return;
    frameDiff();
    autoTrigger();
  }, 160);
}

function autoTrigger() {
  if (!autoEnabled.value || busy.value) return;

  const cfg = thresholdOf(mode.value === "uvc" ? "uvc" : "window");
  const now = performance.now();
  if (live.diff >= cfg.frameDiff) lastChangeAt = now;

  const changed = live.diff >= cfg.frameDiff;
  if (!changed && now - lastTriggerAt < cfg.fallbackPollMs * 2) return;
  if (!changed && now - lastChangeAt < 400) return;

  const adaptiveGap = Math.max(95, Math.round(lastOcrCost * 0.85));
  if (now - lastTriggerAt < adaptiveGap) return;

  lastTriggerAt = now;
  snapshot(changed ? "scene-change" : "fallback-poll");
}


function contentRect() {
  const el = screenEl.value;
  const video = videoEl.value;
  if (!el) return null;
  const box = el.getBoundingClientRect();
  const vw = video ? video.videoWidth : 0;
  const vh = video ? video.videoHeight : 0;
  if (!vw || !vh) return { left: box.left, top: box.top, width: box.width, height: box.height };
  const scale = Math.min(box.width / vw, box.height / vh);
  const width = vw * scale;
  const height = vh * scale;
  return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height };
}

function toNorm(event) {
  const rect = contentRect();
  if (!rect) return null;
  return {
    x: Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1),
    y: Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1),
  };
}

function insideRegion(p) {
  return region.width > 0 && p.x >= region.x && p.x <= region.x + region.width && p.y >= region.y && p.y <= region.y + region.height;
}

function startResize() {
  if (!regionEdit.value) return;
  drag = { kind: "resize", start: { x: region.x + region.width, y: region.y + region.height }, origin: { ...region } };
}

function onDown(event) {
  if (!capturing.value || !regionEdit.value) return;
  const p = toNorm(event);
  if (!p) return;

  if (insideRegion(p)) {
    drag = { kind: "move", start: p, origin: { ...region } };
  } else {
    drag = { kind: "new", start: p };
    Object.assign(region, { x: p.x, y: p.y, width: 0, height: 0 });
  }
}

function onMove(event) {
  if (!drag) return;
  const p = toNorm(event);
  if (!p) return;

  if (drag.kind === "new") {
    region.x = Math.min(drag.start.x, p.x);
    region.y = Math.min(drag.start.y, p.y);
    region.width = Math.abs(p.x - drag.start.x);
    region.height = Math.abs(p.y - drag.start.y);
    return;
  }

  if (drag.kind === "move") {
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;
    region.x = Math.min(Math.max(drag.origin.x + dx, 0), 1 - drag.origin.width);
    region.y = Math.min(Math.max(drag.origin.y + dy, 0), 1 - drag.origin.height);
    return;
  }

  if (drag.kind === "resize") {
    region.width = Math.min(Math.max(p.x - region.x, 0.02), 1 - region.x);
    region.height = Math.min(Math.max(p.y - region.y, 0.02), 1 - region.y);
  }
}

async function onUp() {
  if (!drag) return;
  const kind = drag.kind;
  drag = null;

  if (kind === "new" && (region.width < 0.02 || region.height < 0.02)) {
    region.width = 0;
    region.height = 0;
    try {
      await window.studio.setOcrRegion({ groupKey: "default", region: { x: 0, y: 0, width: 0, height: 0 } });
    } catch {
    }
    return;
  }
  if (region.width > 0 && region.height > 0) {
    await window.studio.setOcrRegion({ groupKey: "default", region: { ...region } }).catch(() => {});
  }
}

watch(
  [sources, autoStartTarget],
  () => {
    const want = autoStartTarget.value;
    if (!want || capturing.value || starting.value) return;
    const list = mode.value === "window" ? sources.windows : sources.screens;
    const hit = (list || []).some((one) => one.id === want);
    if (!hit) return;
    autoStartTarget.value = "";
    selectedId.value = want;
    start()
      .then((ok) => {
        if (ok) ocrStatus.value = "已接管游戏窗口，正在识别下方字幕区（可点「框选识别区域」调范围）";
      })
      .catch((err) => {
        ocrStatus.value = `接管失败：${err && err.message ? err.message : err}`;
      });
  },
  { flush: "post" },
);
function toggleRegionEdit() {
  if (!capturing.value) {
    ocrStatus.value = "先点「开始捕获」，再在画面上拖出识别区域";
    return;
  }
  regionEdit.value = !regionEdit.value;
  ocrStatus.value = regionEdit.value
    ? "拖出字幕区域：框内可移动，右下角可缩放，完成后点「完成框选」"
    : "识别区域已保存";
}

async function clearRegion() {
  Object.assign(region, { x: 0, y: 0, width: 0, height: 0 });
  try {
    await window.studio.setOcrRegion({ groupKey: "default", region: { x: 0, y: 0, width: 0, height: 0 } });
  } catch {
  }
}

function closeDict() {
  dict.show = false;
  glossForm.open = false;
}

function clearDict() {
  closeDict();
}


const WORD_EDGE = /^[\s「」『』（）()【】\[\]、。，,.!?！？…・~〜\-—:：;；"'"'*]+|[\s「」『』（）()【】\[\]、。，,.!?！？…・~〜\-—:：;；"'"'*]+$/g;

function pickedWord() {
  const sel = window.getSelection();
  const raw = sel ? String(sel) : "";
  return raw.replace(WORD_EDGE, "").trim();
}

async function lookupFromSelection(event) {
  const word = pickedWord();
  if (!word) return;
  if (word.length > 24) {
    ocrStatus.value = "选中的内容太长，选一个词试试";
    return;
  }
  if (!/[぀-ヿ㐀-鿿々〆ヵヶA-Za-z]/.test(word)) return;

  const x = Math.min(Math.max((event && event.clientX) || window.innerWidth / 2, 12), window.innerWidth - 340);
  const y = (event && event.clientY) || 40;
  const flip = y > window.innerHeight - 280;

  Object.assign(dict, { show: true, x, y: flip ? y - 10 : y + 14, flip, loading: true, query: word, data: null });

  try {
    const res = await window.studio.dictLookup({ word, groupKey: "default" });
    if (dict.query !== word) return;
    dict.data = res;
  } catch (err) {
    dict.data = { ok: false, reason: err.message };
  } finally {
    if (dict.query === word) dict.loading = false;
  }
}

function sourceLabel(source) {
  if (!source) return "";
  if (source === "glossary") return "来自术语表";
  if (source === "jisho") return "Jisho / JMdict · 机翻";
  if (source.startsWith("translate:")) return "词典未收录 · 翻译通道释义";
  return source;
}

const dictMatchLabel = computed(() => {
  const d = dict.data;
  if (!d || !d.ok) return "";
  if (d.source === "glossary") return "术语表";
  if (d.matchType === "word") return "精确词条";
  if (d.matchType === "reading") return "同音词条";
  if (d.matchType === "translate") return "翻译释义";
  return "相关词条";
});

function startGloss() {
  if (!dict.query) return;
  const d = dict.data;
  const meanings = d && d.ok ? (d.meanings || []).slice(0, 2).join("；") : "";
  glossForm.open = true;
  glossForm.source = (d && d.ok && d.word) || dict.query;
  glossForm.target = meanings;
  glossForm.category = (d && d.category) || "";
  glossForm.note = "";
}

async function saveGloss() {
  const source = String(glossForm.source || "").trim();
  const target = String(glossForm.target || "").trim();
  if (!source || !target) return;
  try {
    await window.studio.upsertGlossary({
      groupKey: "default",
      entry: {
        source,
        target,
        note: String(glossForm.note || "").trim(),
        category: glossForm.category || "",
      },
    });
    ocrStatus.value = `已加入术语表：${source}${glossForm.category ? `（${glossForm.category}）` : ""}`;
    glossForm.open = false;
    dict.show = false;
    glossaryFocus.value = source;
    await loadGlossaryCategories();
    await glossaryPanel.value?.reload?.();
  } catch (err) {
    ocrStatus.value = `加入术语表失败：${err.message}`;
  }
}

function closeDictOnOutside(event) {
  if (!dict.show) return;
  const el = event.target && event.target.closest ? event.target.closest(".dict, .selectable") : null;
  if (!el) closeDict();
}

function closeDictOnEsc(event) {
  if (event.key === "Escape") closeDict();
}



async function cropBlob(options = {}) {
  const video = videoEl.value;
  if (!video || !video.videoWidth || !video.videoHeight) return null;

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const hasRegion = region.width > 0 && region.height > 0;
  const sx = hasRegion ? Math.round(region.x * vw) : 0;
  const sy = hasRegion ? Math.round(region.y * vh) : 0;
  const sw = hasRegion ? Math.round(region.width * vw) : vw;
  const sh = hasRegion ? Math.round(region.height * vh) : vh;
  if (sw <= 0 || sh <= 0) return null;

  let scale = Number(options.forceScale) > 0 ? Number(options.forceScale) : sh < 92 ? Math.min(2.2, 104 / sh) : 1;
  if (sw * scale > 1400) scale = 1400 / sw;
  scale = Math.round(scale * 100) / 100;

  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d", { alpha: false });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);

  if (options.binarize) {
    const threshold = Number(options.threshold) > 0 ? Number(options.threshold) : 172;
    const data = ctx.getImageData(0, 0, w, h);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const luma = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const v = luma >= threshold ? 255 : 0;
      px[i] = px[i + 1] = px[i + 2] = v;
    }
    ctx.putImageData(data, 0, 0);
  }

  const blob = await new Promise((resolve) => out.toBlob(resolve, "image/jpeg", 0.95));
  if (!blob) return null;

  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, pixels: w * h, scale, width: w, height: h, mime: "image/jpeg" };
}


async function reflowVertical(sx, sy, sw, sh) {
  const src = document.createElement("canvas");
  src.width = sw;
  src.height = sh;
  const sctx = src.getContext("2d", { alpha: false });
  sctx.drawImage(captureCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  let data;
  try {
    data = sctx.getImageData(0, 0, sw, sh).data;
  } catch {
    return null;
  }

  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  const mean = sum / (sw * sh);
  const dark = mean < 128;
  const ink = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const i = (y * sw + x) * 4;
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      ink[y * sw + x] = dark ? (luma > mean ? 1 : 0) : (luma < mean ? 1 : 0);
    }
  }

  const colInk = new Array(sw).fill(0);
  for (let x = 0; x < sw; x++) {
    let c = 0;
    for (let y = 0; y < sh; y++) c += ink[y * sw + x];
    colInk[x] = c;
  }
  const colMin = Math.max(2, Math.round(sh * 0.015));
  const cols = [];
  let start = -1;
  for (let x = 0; x <= sw; x++) {
    const on = x < sw && colInk[x] >= colMin;
    if (on && start < 0) start = x;
    if (!on && start >= 0) {
      if (x - start >= 4) cols.push([start, x - 1]);
      start = -1;
    }
  }
  if (cols.length < 1) return null;

  const rows = [];
  for (const [x0, x1] of cols) {
    const cw = x1 - x0 + 1;
    const rowInk = new Array(sh).fill(0);
    for (let y = 0; y < sh; y++) {
      let c = 0;
      for (let x = x0; x <= x1; x++) c += ink[y * sw + x];
      rowInk[y] = c;
    }
    const rowMin = Math.max(1, Math.round(cw * 0.05));
    const cells = [];
    let s2 = -1;
    for (let y = 0; y <= sh; y++) {
      const on = y < sh && rowInk[y] >= rowMin;
      if (on && s2 < 0) s2 = y;
      if (!on && s2 >= 0) {
        if (y - s2 >= 4) cells.push([s2, y - 1]);
        s2 = -1;
      }
    }
    if (!cells.length) continue;
    const merged = [];
    for (const cell of cells) {
      const last = merged[merged.length - 1];
      if (last && cell[0] - last[1] <= 3) last[1] = cell[1];
      else merged.push([...cell]);
    }
    rows.push({ x0, x1, cells: merged });
  }
  if (!rows.length) return null;

  rows.sort((a, b) => b.x0 - a.x0);

  const pad = 8;
  const cellH = Math.max(...rows.map((r) => r.cells.reduce((acc, c) => Math.max(acc, c[1] - c[0] + 1), 0)));
  const lineGap = Math.max(6, Math.round(cellH * 0.35));
  const outW = Math.max(
    ...rows.map((r) => r.cells.reduce((acc, c) => acc + (r.x1 - r.x0 + 1) + 4, 0))
  ) + pad * 2;
  const outH = rows.length * (cellH + lineGap) + pad * 2;

  const out = document.createElement("canvas");
  out.width = Math.max(32, outW);
  out.height = Math.max(32, outH);
  const octx = out.getContext("2d", { alpha: false });
  octx.fillStyle = dark ? "#111" : "#fff";
  octx.fillRect(0, 0, out.width, out.height);
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = "high";

  rows.forEach((row, ri) => {
    const y = pad + ri * (cellH + lineGap);
    let x = pad;
    for (const [g0, g1] of row.cells) {
      const cw = row.x1 - row.x0 + 1;
      const g0e = Math.max(0, g0 - 2);
      const g1e = Math.min(sh - 1, g1 + 2);
      const ch = g1e - g0e + 1;
      octx.drawImage(src, row.x0, g0e, cw, ch, x, y + Math.round((cellH - ch) / 2), cw, ch);
      x += cw + 6;
    }
  });
  return out;
}


function verticalText(raw) {
  return String(raw || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\u3000]+/g, "").trim())
    .filter(Boolean)
    .join("");
}


function japaneseScore(text) {
  const t = String(text || "").trim();
  if (!t) return 0;
  let kana = 0;
  let kanji = 0;
  let latin = 0;
  let digit = 0;
  let bad = 0;
  let total = 0;
  for (const ch of t) {
    total += 1;
    if (/[\u3040-\u30ff]/.test(ch)) kana += 1;
    else if (/[\u3400-\u9fff]/.test(ch)) kanji += 1;
    else if (/[A-Za-z]/.test(ch)) latin += 1;
    else if (/[0-9]/.test(ch)) digit += 1;
    else if (/[□■▪▫]/.test(ch)) bad += 1;
  }
  if (!total) return 0;
  const letters = (kana + kanji) / total;
  let score = letters * 100 - (digit / total) * 70 - (latin / total) * 50 - (bad / total) * 120;
  const particles = (t.match(/[はがをにでの、。！？!?…]/g) || []).length;
  score += Math.min(8, (particles / total) * 60);
  return Math.round(Math.max(0, Math.min(100, score)));
}

function pickBetter(a, b) {
  const textOf = (r) => (r && r.ok && r.result && r.result.originalText) || "";
  const sa = japaneseScore(textOf(a));
  const sb = japaneseScore(textOf(b));
  return sb > sa + 2 ? b : a;
}

async function snapshot(reason = "manual") {
  if (!capturing.value || busy.value) return;
  if (reason !== "manual" && reason !== "hotkey" && !(region.width > 0 && region.height > 0) && !ocrCfg.autoFullFrame) {
    ocrStatus.value = "未框选识别区域，自动识别已跳过（先在画面上拖一个字幕框；设置里可允许整屏识别）";
    return;
  }
  busy.value = true;
  const startedAt = performance.now();
  const seq = ocrSeq;
  if (reason === "manual") ocrStatus.value = "识别中…";
  try {
    let frame = await cropBlob();
    if (seq !== ocrSeq) return;
    if (!frame) {
      ocrStatus.value = "还没有画面帧（videoWidth=0），先确认预览里有画面再识别";
      return;
    }
    let res = await ocrOnce(frame, reason);
    if (seq !== ocrSeq) return;

    const empty = !res || !res.ok || !String((res.result && res.result.originalText) || "").trim();
    if (empty && (reason === "manual" || reason === "hotkey")) {
      const bigger = await cropBlob({ forceScale: 2 });
      if (bigger) {
        res = await ocrOnce(bigger, reason);
        if (res && res.ok) ocrStatus.value = "已放大重试";
      }
    }

    const text = (res && res.ok && res.result && res.result.originalText) || "";
    if (ocrCfg.retryVariants !== false && (reason === "manual" || reason === "hotkey")) {
      const suspicious = !text || japaneseScore(text) < 75 || /[0-9A-Za-z□■▪▫]/.test(text);
      if (suspicious) {
        const binary = await cropBlob({ binarize: true });
        if (binary) {
          const alt = await ocrOnce(binary, reason);
          const better = pickBetter(res, alt);
          if (better !== res && better.ok) ocrStatus.value = "已用二值化重试（识别更可信）";
          res = better;
        }
      }
    }
    const st = (res && res.ok && res.result && res.result.originalText) || "";
    const tall = region.height > 0 && region.width > 0 && region.width / region.height < 0.75;
    if (ocrCfg.vertical !== "off" && tall && (reason === "manual" || reason === "hotkey")) {
      grabFrame();
    const reflowed = await reflowVertical(
        Math.round(region.x * captureCanvas.width),
        Math.round(region.y * captureCanvas.height),
        Math.round(region.width * captureCanvas.width),
        Math.round(region.height * captureCanvas.height)
      );
      const blob = reflowed ? await new Promise((r) => reflowed.toBlob(r, "image/jpeg", 0.95)) : null;
      if (blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const alt = await ocrOnce(
          { bytes, pixels: reflowed.width * reflowed.height, width: reflowed.width, height: reflowed.height, mime: "image/jpeg" },
          reason
        );
        if (alt && alt.ok && alt.result) {
          const raw = alt.result.originalText || "";
          const fixed = verticalText(raw);
          const before = japaneseScore(st);
          const after = japaneseScore(fixed);
          if (fixed && after > before + 2) {
            res = { ...alt, result: { ...alt.result, originalText: fixed, lines: fixed ? [fixed] : [] } };
            ocrStatus.value = "已按竖排识别（右→左重排）";
          }
        }
      }
    }

    if (res && !res.ok && res.reason !== "busy") {
      const reasons = {
        "language-not-installed": `所选识别语言未安装（${res.requested || ocrLang.value}）——到「设置 → OCR 语言包」下载安装`,
        "rate-limited": "识别太频繁被限流，已自动放慢",
        "no-frame": "没有抓取到画面帧",
      };
      ocrStatus.value = reasons[res.reason] || `识别跳过：${res.reason}`;
    }
  } catch (err) {
    ocrStatus.value = `识别失败：${err.message}`;
  } finally {
    lastOcrCost = performance.now() - startedAt;
    busy.value = false;
  }
}

function ocrOnce(frame, reason) {
  return window.studio.ocrSnapshot({
    bytes: frame.bytes,
    pixelCount: frame.pixels,
    reason,
    lang: ocrLang.value,
    format: frame.mime,
  });
}

async function screenshot(enhance) {
  if (!capturing.value || !grabFrame()) return;
  const blob = await new Promise((resolve) => captureCanvas.toBlob(resolve, "image/png"));
  if (!blob) return;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const res = await window.studio.saveScreenshot({ bytes, enhance });
  ocrStatus.value = res.ok ? `已保存：${res.path}` : `截图失败：${res.reason}`;
}

async function openTranslatorWindow() {
  try {
    await window.studio.translatorToggle?.();
  } catch (err) {
    ocrStatus.value = `打开翻译器失败：${err.message || err}`;
  }
}

function toggleOverlay() {
  overlayVisible.value = !overlayVisible.value;
  window.studio.toggleOverlay().catch(() => {});
}

async function togglePassThrough() {
  const next = !overlayPassThrough.value;
  const res = await window.studio.overlaySetPassThrough(next).catch(() => null);
  if (res && typeof res.passThrough === "boolean") overlayPassThrough.value = res.passThrough;
  else overlayPassThrough.value = next;
}

function showGlossaryTab() {
  sideCollapsed.value = false;
  localStorage.setItem("mgs.sideCollapsed", "0");
  sideTab.value = "glossary";
  Promise.resolve(glossaryPanel.value?.reload?.()).catch(() => {});
}

async function loadGlossaryCategories() {
  try {
    glossaryCategories.value = (await window.studio.glossaryCategories("default")) || [];
  } catch {
    glossaryCategories.value = [];
  }
}

function toggleSide() {
  layoutTick.value += 1;
  sideCollapsed.value = !sideCollapsed.value;
  localStorage.setItem("mgs.sideCollapsed", sideCollapsed.value ? "1" : "0");
}

function toggleBar() {
  layoutTick.value += 1;
  barFolded.value = !barFolded.value;
  localStorage.setItem("mgs.barFolded", barFolded.value ? "1" : "0");
}

function onSideHotkey(event) {
  const ctrl = event.ctrlKey || event.metaKey;
  if (!ctrl || String(event.key).toLowerCase() !== "b") return;
  event.preventDefault();
  if (event.shiftKey) toggleBar();
  else toggleSide();
}

async function refreshProjectorState() {
  try {
    projectorOpen.value = Boolean((await window.studio.projectorStatus()).open);
  } catch {
    projectorOpen.value = false;
  }
}

async function toggleProjector() {
  if (projectorOpen.value) {
    await window.studio.projectorClose();
  } else {
    await window.studio.projectorOpen({
      sourceId: selectedId.value,
      type: mode.value === "uvc" ? "uvc" : "window",
    });
  }
  await refreshProjectorState();
}

function onContextMenu() {
  window.studio.showOverlayMenu();
}

async function forceTranslate() {
  if (!lastOcr.value) return;
  applyTranslation(await window.studio.requestTranslate({ text: lastOcr.value, force: true }));
}


function recordStream() {
  const tracks = [];
  for (const track of videoStream?.getVideoTracks() || []) tracks.push(track);
  for (const track of audioStream?.getAudioTracks() || []) tracks.push(track);
  if (!audioStream && embeddedAudio) for (const track of videoStream?.getAudioTracks() || []) tracks.push(track);
  return new MediaStream(tracks);
}

function pickMime() {
  const candidates = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  for (const type of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

function toggleRecord() {
  if (recording.value) {
    stopRecording(false);
    return;
  }
  if (!videoStream) return;
  const liveTrack = videoStream.getVideoTracks()[0];
  if (!liveTrack || liveTrack.readyState !== "live") {
    recordMsg.value = "画面源已断开，无法录制；请重新开始捕获";
    return;
  }

  const mimeType = pickMime();
  try {
    recorder = new MediaRecorder(recordStream(), mimeType ? { mimeType } : undefined);
  } catch (err) {
    recordMsg.value = `录制不可用：${err.message}`;
    return;
  }

  recordChunks = [];
  recordSeconds.value = 0;
  recordMsg.value = "";
  recordDiscard = false;

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) recordChunks.push(e.data);
  };
  recorder.onstop = async () => {
    if (recordDiscard) {
      recordDiscard = false;
      recordChunks = [];
      recorder = null;
      recording.value = false;
      const secs = recordSeconds.value;
      recordTimer && clearInterval(recordTimer);
      recordTimer = 0;
      recordMsg.value = secs >= 1 ? `录制已取消（未保存 ${secs} 秒）` : "";
      return;
    }
    const rec = recorder;
    try {
      const type = (rec && rec.mimeType) || "video/webm";
      const blob = new Blob(recordChunks, { type });
      recordChunks = [];
      const res = await window.studio.saveRecording({ buffer: await blob.arrayBuffer(), mime: type });
      recordMsg.value = res.ok ? `已保存：${res.path}` : `保存失败：${res.reason}`;
    } catch (err) {
      recordMsg.value = `保存失败：${err?.message || err}`;
    } finally {
      recorder = null;
      recording.value = false;
      if (recordTimer) {
        clearInterval(recordTimer);
        recordTimer = 0;
      }
    }
  };

  try {
    recorder.start(1000);
  } catch (err) {
    recordMsg.value = `录制启动失败：${err.message}`;
    recorder = null;
    return;
  }
  recording.value = true;

  recordTimer = setInterval(() => {
    recordSeconds.value += 1;
    if (recordSeconds.value >= 60) {
      recordMsg.value = "已达 60 秒上限，自动停止";
      stopRecording(false);
    }
  }, 1000);
}

function stopRecording(silent) {
  if (recordTimer) {
    clearInterval(recordTimer);
    recordTimer = 0;
  }
  if (!recorder) return;
  if (silent) {
    recordDiscard = true;
    try {
      recorder.stop();
    } catch {
    }
    recording.value = false;
    return;
  }
  try {
    recorder.stop();
  } catch {
  }
}


function applyTranslation(res) {
  if (!res) return;
  if (res.originalText && lastOcr.value && res.originalText !== lastOcr.value) return;
  if (res.ok) {
    translationText.value = res.translatedText;
    return;
  }
  translationText.value = "";
  if (res.reason === "provider-unavailable") ocrStatus.value = `翻译不可用：${res.hint || "到设置页选个翻译通道"}`;
  else if (res.reason === "low-quality") ocrStatus.value = "识别质量偏低，已跳过翻译";
  else if (res.error) ocrStatus.value = `翻译失败：${res.error}`;
}

async function loadSettings() {
  try {
    const cfg = await window.studio.getSettings("default");
    if (cfg.ocr?.lang) ocrLang.value = cfg.ocr.lang;
    if (cfg.ocr) Object.assign(ocrCfg, cfg.ocr);
    if (cfg.ocrRegion?.width > 0) Object.assign(region, cfg.ocrRegion);
    if (cfg.ocr?.showRegion === false) regionVisible.value = false;
    if (cfg.capture?.mode) mode.value = cfg.capture.mode;
    if (Number.isFinite(cfg.capture?.volume)) volume.value = cfg.capture.volume;
    if (typeof cfg.capture?.audio === "boolean") audioEnabled.value = cfg.capture.audio;
    overlayPassThrough.value = cfg.overlay?.passThrough !== false;
  } catch {
  }
}

async function saveLang() {
  await window.studio.setSettings({
    groupKey: "default",
    patch: {
      ocr: { lang: ocrLang.value },
      capture: { mode: mode.value, audio: audioEnabled.value, volume: volume.value },
    },
  });
}

let saveCaptureTimer = 0;
function scheduleSaveCapture() {
  if (saveCaptureTimer) clearTimeout(saveCaptureTimer);
  saveCaptureTimer = setTimeout(() => {
    saveCaptureTimer = 0;
    window.studio
      .setSettings({
        groupKey: "default",
        patch: { capture: { mode: mode.value, audio: audioEnabled.value, volume: volume.value } },
      })
      .catch(() => {});
  }, 350);
}
watch([mode, audioEnabled, volume], () => scheduleSaveCapture());

async function pollPerf() {
  try {
    Object.assign(perf, await window.studio.perfSummary());
  } catch {
  }
}

function bindEvents() {
  offHandlers.push(
    window.studio.onOcrResult((result) => {
      if (!capturing.value) return;
      const text = result.originalText || "";
      if (text !== lastOcr.value) translationText.value = "";
      lastOcr.value = text;
      const q = result.quality || {};
      ocrStatus.value = text
        ? `识别完成：${Math.round((q.score || 0) * 100)} 分${result.duplicated ? "（重复）" : ""}`
        : "未识别到文字";
      if (!text) translationText.value = "";
    }),
    window.studio.onTranslateResult((res) => applyTranslation(res)),
    window.studio.onOverlayState((state) => {
      if (!state) return;
      overlayVisible.value = state.visible !== false;
      if (typeof state.passThrough === "boolean") overlayPassThrough.value = state.passThrough;
    }),
    window.studio.onHotkeyAction(({ action }) => {
      if (action === "ocrSnapshot") snapshot("hotkey");
      else if (action === "screenshotCg") screenshot(false);
      else if (action === "overlayToggle") toggleOverlay();
      else if (action === "forceTranslate") forceTranslate();
      else if (action === "historyToggle" || action === "openHistory") location.hash = "#history";
    }),
    window.studio.onMenuScreenshot(() => screenshot(false)),
    window.studio.onProjectorClosed?.(() => {
      projectorOpen.value = false;
    }),
    window.studio.onGlossaryRequest
      ? window.studio.onGlossaryRequest(() => showGlossaryTab())
      : () => {},
    window.studio.onOcrRegionSet?.((payload) => applyScreenRegion(payload)),
    window.studio.onCaptureAutoTarget?.((payload) => {
      window.__autoTarget = { payload, at: Date.now() };
      if (!payload || !payload.sourceId) return;
      mode.value = "window";
      selectedId.value = payload.sourceId;
      if (payload.autoStart) {
        autoStartTarget.value = payload.sourceId;
        if (!(region.width > 0 && region.height > 0)) {
          Object.assign(region, { x: 0.08, y: 0.6, width: 0.84, height: 0.36 });
          window.studio.setOcrRegion({ groupKey: "default", region: { x: 0.08, y: 0.6, width: 0.84, height: 0.36 } }).catch(() => {});
        }
        ocrStatus.value = `正在接管游戏窗口「${payload.title || "未命名"}」…`;
        refresh().catch(() => {});
      } else {
        ocrStatus.value = `已锁定游戏窗口「${payload.title || "未命名"}」，点「开始捕获」`;
      }
    }),
    window.studio.onOcrRegionVisible?.((visible) => {
      regionVisible.value = visible !== false;
    })
  );
}

async function autoStartOnDisplay(payload) {
  try {
    if (mode.value !== "screen") {
      stop();
      mode.value = "screen";
      selectedId.value = "";
      await refresh();
    }
    const wanted = payload && payload.displayId ? String(payload.displayId) : "";
    const screens = sources.screens || [];
    if (wanted) {
      const target = screens.find((s) => String(s.displayId || "") === wanted);
      if (target && target.id) selectedId.value = target.id;
    }
    if (!selectedId.value && screens.length) selectedId.value = screens[0].id;
    if (!selectedId.value) return false;
    return await start();
  } catch {
    return false;
  }
}

async function waitForFrame(ms = 2500) {
  const el = videoEl.value;
  if (!el) return false;
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (el.videoWidth > 0 && el.videoHeight > 0) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return el.videoWidth > 0 && el.videoHeight > 0;
}

async function applyScreenRegion(payload) {
  if (!payload || !payload.region) return;
  regionVisible.value = true;
  const next = { ...payload.region };
  const abs = payload.abs || null;
  try {
    if (capturing.value && mode.value === "window" && abs) {
      const box = await window.studio.windowRect({ sourceId: selectedId.value });
      if (box && box.ok && box.rect && box.rect.width > 8 && box.rect.height > 8) {
        const r = box.rect;
        const x = (abs.x - r.x) / r.width;
        const y = (abs.y - r.y) / r.height;
        const width = abs.width / r.width;
        const height = abs.height / r.height;
        const clamp = (v) => Math.min(1, Math.max(0, v));
        const cut = { x: clamp(x), y: clamp(y), width: clamp(width), height: clamp(height) };
        if (cut.width >= 0.01 && cut.height >= 0.01) {
          Object.assign(region, cut);
          await window.studio.setOcrRegion({ groupKey: "default", region: cut });
          ocrStatus.value = "已把选区换算到游戏窗口，继续用窗口捕获识别";
          if (capturing.value) snapshot("manual");
          return;
        }
      }
    }

    if (capturing.value) {
      Object.assign(region, next);
      await window.studio.setOcrRegion({ groupKey: "default", region: next });
      ocrStatus.value = "已更新识别区域（保持当前捕获源）";
      snapshot("manual");
      return;
    }

    const started = await autoStartOnDisplay(payload);
    if (started) {
      Object.assign(region, next);
      await window.studio.setOcrRegion({ groupKey: "default", region: next });
      ocrStatus.value = "已按选区自动开始捕获识别";
      if (await waitForFrame()) snapshot("manual");
      return;
    }

    Object.assign(region, next);
    await window.studio.setOcrRegion({ groupKey: "default", region: next });
    ocrStatus.value = "选区已保存，点「开始捕获」后生效";
  } catch (err) {
    ocrStatus.value = `应用选区失败：${err.message}`;
  }
}

onMounted(async () => {
  try {
    await loadSettings();
    await loadGlossaryCategories();
    await refresh();
    await refreshProjectorState();
  } catch (err) {
    ocrStatus.value = `初始化部分失败：${err.message}`;
  }

  if (disposed) return;

  bindEvents();

  bindAudioElement();
  const onResize = () => { layoutTick.value += 1; };
  window.addEventListener("resize", onResize);
  offHandlers.push(() => window.removeEventListener("resize", onResize));
  window.addEventListener("mouseup", closeDictOnOutside, true);
  document.addEventListener("keydown", closeDictOnEsc);
  document.addEventListener("keydown", onSideHotkey);

  perfTimer = setInterval(pollPerf, 2000);
  hudTimer = setInterval(() => {
    hud.width = live.width;
    hud.height = live.height;
    hud.luma = live.luma;
    hud.diff = live.diff;
    hud.blackFrames = live.blackFrames;
  }, 1000);
  healthTimer = setInterval(() => {
    if (!capturing.value) return;
    window.studio.reportHealth({ luma: live.luma, diff: live.diff, blackFrames: live.blackFrames }).catch(() => {});
  }, 2000);
  pollPerf();
});

onBeforeUnmount(() => {
  disposed = true;
  stop();
  if (saveCaptureTimer) clearTimeout(saveCaptureTimer);
  if (perfTimer) clearInterval(perfTimer);
  if (hudTimer) clearInterval(hudTimer);
  if (healthTimer) clearInterval(healthTimer);
  window.removeEventListener("mouseup", closeDictOnOutside, true);
  document.removeEventListener("keydown", closeDictOnEsc);
  document.removeEventListener("keydown", onSideHotkey);
  for (const off of offHandlers) {
    try {
      off();
    } catch {
    }
  }
  offHandlers = [];
});

</script>

<style scoped>
.preview {
  display: flex;
  height: 100%;
  min-height: 0;
  background: var(--bg);
}
.side {
  width: 306px;
  flex: none;
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--line);
  padding: 12px;
  overflow: hidden;
  background: var(--bg-1);
}
.side-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.card {
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 10px 11px;
  margin-bottom: 10px;
}
.side h4 {
  margin: 0 0 8px;
  font-size: 12px;
  color: var(--muted);
  font-weight: 700;
  letter-spacing: 0.5px;
  text-transform: uppercase;
}
.modes {
  display: flex;
  gap: 5px;
  margin-bottom: 8px;
}
.modes button {
  flex: 1;
  padding: 5px 4px;
  font-size: 12px;
}
.modes button.active {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 8px;
  align-items: center;
  font-size: 13px;
}
.row input[type="range"] {
  flex: 1;
  min-width: 60px;
}
.side select {
  width: 100%;
}
.val {
  color: var(--muted);
  font-size: 12px;
  width: 38px;
  text-align: right;
}
.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.warning {
  border-color: var(--warn);
  color: var(--warn);
}
.hint {
  color: var(--dim);
  font-size: 12px;
  line-height: 1.5;
  margin: 8px 0 0;
}
.one-line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.warn {
  color: var(--warn);
  font-size: 12px;
  margin: 8px 0 0;
}
.perf {
  list-style: none;
  padding: 0;
  margin: 0;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.7;
}
.stage {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.screen {
  position: relative;
  flex: 1;
  min-height: 0;
  margin: 8px;
  background: var(--stage);
  border: 1px solid var(--line);
  border-radius: 10px;
  overflow: hidden;
  cursor: default;
}

/* 只有进入「框选」模式才显示十字光标并允许拖框 */
.screen.editing {
  cursor: crosshair;
}
.video {
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: #000;
  display: block;
}
.placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--dim);
  pointer-events: none;
}
.region {
  position: absolute;
  z-index: 2;
  border: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  cursor: move;
}
.handle {
  position: absolute;
  right: -8px;
  bottom: -8px;
  width: 16px;
  height: 16px;
  background: var(--accent);
  border: 2px solid #fff;
  border-radius: 4px;
  cursor: nwse-resize;
}
.bar {
  position: relative;
  flex: none;
  height: 104px;
  border-top: 1px solid var(--line);
  background: var(--bg-1);
  padding: 10px 16px;
  display: grid;
  grid-template-rows: auto auto;
  gap: 6px;
  overflow: hidden;
  transition: height 0.16s ease, padding 0.16s ease;
}
/* 收起：只留一条细边，点右上角 ▾ 或 Ctrl+Shift+B 随时拉出来 */
.bar.folded {
  height: 34px;
  padding-top: 5px;
  padding-bottom: 5px;
}
.bar.folded .line {
  display: none;
}
.bar-fold {
  position: absolute;
  right: 10px;
  top: 5px;
  width: 26px;
  height: 22px;
  padding: 0;
  font-size: 11px;
  line-height: 20px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--bg-2);
  color: var(--muted);
}
.bar-fold:hover {
  color: var(--text);
  border-color: var(--border);
}
.line {
  display: flex;
  gap: 10px;
  min-height: 0;
  align-items: flex-start;
}
.tag {
  flex: none;
  font-size: 11px;
  line-height: 24px;
  padding: 0;
  margin-top: 0;
  user-select: none;
  letter-spacing: 0.04em;
}
.tag-trans {
  /* 译文是辅助行：标签不再用主题色抢眼，两行字号字重一致，靠颜色分层 */
  color: var(--muted);
}
.tag-orig {
  color: var(--dim);
}
.text {
  flex: 1;
  min-width: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}
.selectable {
  user-select: text;
  cursor: text;
}
.orig {
  font-size: 13.5px;
  font-weight: 400;
  line-height: 21px;
  color: var(--text);
}
.trans {
  font-size: 13.5px;
  font-weight: 400;
  line-height: 21px;
  /* 译文比原文收一档亮度：字号字重完全一致，只是不抢原文的注意力 */
  color: var(--muted);
}
.danger {
  background: var(--danger);
  border-color: var(--danger);
  color: #fff;
}
.audio {
  display: none;
}

/* 查词卡片 */
.dict {
  position: fixed;
  z-index: 50;
  width: 320px;
  max-height: 300px;
  overflow: auto;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--bg-1);
  box-shadow: var(--shadow);
  font-size: 13px;
}
.dict-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 6px;
}
.dict-word {
  font-size: 18px;
  font-weight: 700;
  color: var(--text);
}
.dict-reading {
  color: var(--accent);
  font-size: 12px;
}
.spacer-x {
  flex: 1;
}
.dict-close {
  border: none;
  background: transparent;
  color: var(--dim);
  font-size: 16px;
  line-height: 1;
  padding: 0 2px;
}
.dict-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 6px;
}
.chip {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--bg-2);
  color: var(--muted);
  border: 1px solid var(--line);
}
.chip.jlpt {
  color: var(--warn);
  border-color: var(--warn);
}
.dict-meanings {
  margin: 0;
  padding-left: 18px;
  color: var(--text);
  line-height: 1.55;
}
.dict-more {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed var(--line);
  color: var(--muted);
  font-size: 12px;
}
.dict-more p {
  margin: 2px 0;
}
.dict-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--line);
}
.dict-src {
  font-size: 11px;
  color: var(--dim);
}
.mini {
  margin-left: auto;
  font-size: 11px;
  padding: 3px 8px;
}
.dict-loading {
  margin: 4px 0 0;
  color: var(--muted);
  line-height: 1.6;
}

/* ---- 侧边栏折叠 ---- */
.preview {
  position: relative;
}
.side {
  transition: width 0.18s ease, padding 0.18s ease;
}
.side-folded .side {
  width: 0;
  padding: 0;
  border-right: none;
  overflow: hidden;
}
.side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px 8px;
  font-size: 12px;
  color: var(--dim);
}
.side-tabs {
  display: flex;
  gap: 4px;
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 2px;
  flex: 1;
}
.side-tab {
  flex: 1;
  padding: 4px 6px;
  font-size: 12px;
  border: none;
  background: transparent;
  color: var(--muted);
  border-radius: 6px;
  cursor: pointer;
}
.side-tab:hover {
  color: var(--text);
}
.side-tab.active {
  background: var(--accent);
  color: #fff;
}
.icon-btn {
  width: 22px;
  height: 22px;
  padding: 0;
  line-height: 1;
  border-radius: 6px;
  font-size: 13px;
}
.unfold {
  position: absolute;
  left: 0;
  top: 12px;
  z-index: 6;
  width: 20px;
  height: 34px;
  padding: 0;
  border-radius: 0 8px 8px 0;
  border: 1px solid var(--line);
  border-left: none;
  background: var(--panel);
  color: var(--muted);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.unfold:hover {
  background: var(--panel-hover);
  color: var(--text);
}

/* ---- 查词卡片补充 ---- */
.spacer-x {
  flex: 1;
}
.dict-cat {
  max-width: 104px;
  padding: 2px 4px;
  font-size: 11px;
  color: var(--text);
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: 4px;
}
.dict-foot .mini {
  margin-left: 0;
}
.en {
  display: block;
  font-style: normal;
  font-size: 11px;
  color: var(--dim);
}

/* ---- 加入术语表前先摊开内容 ---- */
.gform {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--line);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.gform-ttl {
  margin: 0;
  font-size: 11.5px;
  color: var(--muted);
}
.grow {
  display: flex;
  align-items: center;
  gap: 8px;
}
.grow > span {
  width: 30px;
  flex: none;
  color: var(--muted);
  font-size: 11.5px;
}
.grow > input,
.grow > select {
  flex: 1;
  min-width: 0;
  padding: 4px 7px;
  font-size: 12px;
  color: var(--text);
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: 5px;
  outline: none;
}
.grow > input:focus {
  border-color: var(--accent);
}
.gform-row {
  display: flex;
  gap: 6px;
  margin-top: 2px;
}
.mini.primary {
  background: var(--accent);
  border-color: transparent;
  color: #fff;
}

/* ---- 查词结果标签 / 只读原文 ---- */
.dict-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  color: var(--muted);
  background: var(--bg-2);
  border: 1px solid var(--line);
  white-space: nowrap;
}
.dict-badge.good {
  color: var(--ok);
  border-color: color-mix(in srgb, var(--ok) 45%, transparent);
}
.dict-more-ttl {
  margin: 0 0 3px;
  font-size: 10px;
  letter-spacing: 0.06em;
  color: var(--dim);
}
.gform-ro {
  flex: 1;
  min-width: 0;
  padding: 4px 7px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: 5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ============================================================
   视觉统一：在基础样式之后覆盖，结构不动
   ============================================================ */
.preview {
  background: var(--bg);
}

.side {
  width: 320px;
  padding: 12px 12px 14px;
  gap: 10px;
  background: color-mix(in srgb, var(--bg-1) 92%, var(--bg));
}

.card {
  padding: 12px 13px;
  margin-bottom: 11px;
  border-radius: 12px;
  border-color: var(--line);
  background: color-mix(in srgb, var(--bg-2) 78%, var(--bg-1));
  transition: border-color 0.15s;
}
.card:hover {
  border-color: color-mix(in srgb, var(--border) 70%, transparent);
}

.side h4 {
  margin: 0 0 10px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--dim);
}

.modes {
  padding: 3px;
  gap: 2px;
  border-radius: 9px;
  background: var(--bg);
  border: 1px solid var(--line);
}
.modes button {
  height: 26px;
  padding: 0 6px;
  font-size: 11.5px;
  border: none;
  background: transparent;
  color: var(--muted);
}
.modes button:hover {
  background: var(--panel-hover);
  color: var(--text);
}
.modes button.active {
  background: var(--accent);
  color: #fff;
}

.side .region-btn {
  width: 100%;
  height: 38px;
  margin-top: 4px;
  border: 1px dashed var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-2);
  color: var(--text);
  font-weight: 600;
  letter-spacing: 0.02em;
}
.region-btn.armed {
  border-color: var(--accent);
  color: var(--accent-2);
  background: var(--accent-soft);
}
.region-btn.primary {
  border-style: solid;
  background: var(--accent);
  border-color: var(--accent);
}
.region-btn:disabled {
  opacity: 0.5;
}
.row button {
  height: 28px;
  flex: 1 1 auto;
}

.hint {
  font-size: 11px;
  line-height: 1.55;
  color: var(--dim);
}

.perf {
  font-size: 11.5px;
  line-height: 1.85;
}

.screen {
  margin: 8px;
  border-radius: 12px;
  border-color: var(--line);
}

.bar {
  border-radius: 12px;
  border-color: var(--line);
}

/* 查词卡片 */
.dict {
  border-radius: 14px;
  box-shadow: var(--shadow);
  border-color: var(--border);
}
.dict-word {
  font-size: 17px;
  font-weight: 700;
}
.dict-reading {
  color: var(--muted);
  font-size: 12px;
}
.chip {
  font-size: 10px;
  padding: 1px 7px;
  border-radius: 999px;
}
.dict-meanings {
  font-size: 13px;
  line-height: 1.7;
}
.dict-more {
  font-size: 11.5px;
}

/* 侧栏标签页 */
.side-tabs {
  gap: 6px;
  margin-bottom: 10px;
}
.side-tab {
  height: 30px;
  border-radius: 8px;
  font-size: 12px;
}
.side-tab.active {
}

</style>
