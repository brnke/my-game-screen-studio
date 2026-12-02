<template>
  <div class="projector" @contextmenu.prevent="openMenu">
    <video ref="videoEl" class="video" autoplay muted playsinline />
    <div v-if="!ready" class="hint">
      <p>{{ message }}</p>
      <p class="sub">
        右键菜单
        <HelpTip text="右键可切换全屏 / 窗口化，也可以直接关闭投屏窗。" :width="240" />
      </p>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import HelpTip from "../components/HelpTip.vue";

const videoEl = ref(null);
const ready = ref(false);
const message = ref("等待捕获来源…");

let stream = null;
let offSource = null;
let currentKey = "";

function constraintsFor(sourceId, type) {
  if (type === "uvc") {
    return {
      audio: false,
      video: { deviceId: { exact: sourceId }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    };
  }
  return {
    audio: false,
    video: {
      mandatory: {
        chromeMediaSource: "desktop",
        chromeMediaSourceId: sourceId,
        maxWidth: 1920,
        maxHeight: 1200,
        maxFrameRate: 30,
      },
    },
  };
}

let openSeq = 0;

async function open(sourceId, type) {
  const key = `${sourceId}|${type}`;
  if (key === currentKey && stream) return;
  currentKey = key;

  const seq = ++openSeq;
  close();

  let next = null;
  try {
    next = await navigator.mediaDevices.getUserMedia(constraintsFor(sourceId, type));
  } catch (err) {
    if (seq !== openSeq) return;
    message.value = `投屏失败：${err.message}`;
    ready.value = false;
    return;
  }
  if (seq !== openSeq) {
    for (const track of next.getTracks()) track.stop();
    return;
  }

  stream = next;
  const track = stream.getVideoTracks()[0];
  if (track) {
    track.onended = () => {
      message.value = "来源已结束（窗口被关闭或捕获已停止），请重新选择来源";
      close();
    };
  }
  const video = videoEl.value;
  if (video) {
    video.srcObject = stream;
    await video.play().catch(() => {});
  }
  ready.value = true;
}

function close() {
  if (stream) {
    for (const track of stream.getTracks()) track.stop();
    stream = null;
  }
  if (videoEl.value) videoEl.value.srcObject = null;
  ready.value = false;
}

async function openMenu() {
  await window.studio.projectorMenu();
}

onMounted(async () => {
  offSource = window.studio.onProjectorSource(({ sourceId, type }) => {
    if (!sourceId) {
      close();
      currentKey = "";
      message.value = "捕获已停止，等待新的来源…";
      return;
    }
    open(sourceId, type);
  });

  try {
    const info = await window.studio.projectorSourceInfo();
    if (info && info.sourceId) open(info.sourceId, info.type);
  } catch {
  }
});

onBeforeUnmount(() => {
  close();
  if (typeof offSource === "function") offSource();
});

</script>

<style scoped>
.projector {
  position: fixed;
  inset: 0;
  background: #000;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.video {
  width: 100%;
  height: 100%;
  object-fit: contain; /* 保持比例，黑边填充 */
  background: #000;
}
.hint {
  position: absolute;
  color: #8b95a5;
  text-align: center;
  font-size: 14px;
}
.sub {
  font-size: 12px;
  opacity: 0.7;
  margin-top: 6px;
}
</style>
