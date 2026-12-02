import { createApp } from "vue";
import App from "./App.vue";

const isOverlay = /(^|#\/?)overlay\b/i.test(location.hash || "");
if (isOverlay) {
  document.documentElement.classList.add("overlay-mode");
  document.body.style.background = "transparent";
}

createApp(App).mount("#app");
