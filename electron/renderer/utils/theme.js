

export const BUILTIN_THEMES = [
  { id: "dark", label: "深色", icon: "☾", dot: "#3b82f6", dark: true },
  { id: "light", label: "浅色", icon: "☀", dot: "#2563eb", dark: false },
];

const COLOR_KEY = /^--[a-zA-Z0-9-]{1,40}$/;
const STYLE_ID = "mgs-custom-theme";

export function normalizeThemeId(raw) {
  const value = String(raw || "");
  return value === "light" ? "light" : "dark";
}

export function applyCustomTheme(custom) {
  let el = document.getElementById(STYLE_ID);
  if (!custom || !custom.colors) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  const lines = Object.entries(custom.colors)
    .filter(([key, value]) => COLOR_KEY.test(key) && typeof value === "string" && value.length <= 120)
    .map(([key, value]) => `  ${key}: ${value};`);
  let text = `html[data-theme][data-theme] {\n${lines.join("\n")}\n}`;
  if (typeof custom.css === "string" && custom.css.trim()) {
    text += `\n/* theme layout & widgets */\n${custom.css}`;
  }
  el.textContent = text;
}

export function applyTheme(theme, custom) {
  const id = normalizeThemeId(theme);
  document.documentElement.dataset.theme = id;
  document.documentElement.style.colorScheme = id === "light" ? "light" : "dark";
  applyCustomTheme(custom || null);
  return id;
}
