"use strict";


const { contextBridge, ipcRenderer } = require("electron");

function on(channel, cb) {
  if (typeof cb !== "function") return () => {};
  const listener = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  listSources: () => ipcRenderer.invoke("capture:list-sources"),
  startCapture: (source) => ipcRenderer.invoke("capture:start", source),
  stopCapture: () => ipcRenderer.invoke("capture:stop"),
  captureStatus: () => ipcRenderer.invoke("capture:status"),

  setOcrRegion: (payload) => ipcRenderer.invoke("ocr:set-region", payload),
  ocrSnapshot: (payload) => ipcRenderer.invoke("ocr:snapshot", payload),
  ocrLanguages: () => ipcRenderer.invoke("ocr:languages"),
  ocrLangPacks: () => ipcRenderer.invoke("ocr:lang:packs"),
  ocrLangInstall: (tag) => ipcRenderer.invoke("ocr:lang:install", tag),
  ocrLangLog: (tag) => ipcRenderer.invoke("ocr:lang:log", tag),
  onOcrResult: (cb) => on("ocr:result", cb),
  onOcrRegionSet: (cb) => on("ocr:region-set", cb),
  onOcrRegionVisible: (cb) => on("ocr:region-visible", cb),
  setOcrRegionVisible: (value) => ipcRenderer.invoke("ocr:region-visible", value),

  perfSummary: () => ipcRenderer.invoke("perf:summary"),
  validateHotkey: (accelerator) => ipcRenderer.invoke("hotkey:validate", accelerator),

  toggleOverlay: () => ipcRenderer.invoke("overlay:toggle"),
  overlaySnapshot: () => ipcRenderer.invoke("overlay:snapshot"),
  overlaySetPassThrough: (value) => ipcRenderer.invoke("overlay:set-pass-through", value),
  overlaySetStyle: (patch) => ipcRenderer.invoke("overlay:style", patch),
  overlayDragStart: () => ipcRenderer.invoke("overlay:drag-start"),
  overlayDragEnd: () => ipcRenderer.invoke("overlay:drag-end"),
  overlayResize: (size) => ipcRenderer.invoke("overlay:resize", size),
  overlayMenuOpen: () => ipcRenderer.invoke("overlay:menu-open"),
  overlayMenuClose: () => ipcRenderer.invoke("overlay:menu-close"),
  onOverlayMenu: (cb) => on("overlay:menu", cb),
  overlayReset: () => ipcRenderer.invoke("overlay:reset"),
  overlayHot: (height) => ipcRenderer.invoke("overlay:hot", height),
  overlayFocus: () => ipcRenderer.invoke("overlay:focus"),
  showOverlayMenu: () => ipcRenderer.invoke("overlay:menu"),
  onOverlayState: (cb) => on("overlay:state", cb),
  onOverlayHover: (cb) => on("overlay:hover", cb),
  onOverlayOpenDict: (cb) => on("overlay:open-dict", cb),
  onOverlayDragEnd: (cb) => on("overlay:drag-end", cb),

  translateState: () => ipcRenderer.invoke("translate:state"),
  captureDisplaySource: (sourceId) => ipcRenderer.invoke("capture:display-source", sourceId),
  onCaptureAutoTarget: (cb) => on("capture:auto-target", cb),
  clipState: () => ipcRenderer.invoke("clip:state"),
  clipList: (limit) => ipcRenderer.invoke("clip:list", limit),
  clipAdd: (text) => ipcRenderer.invoke("clip:add", text),
  clipRemove: (id) => ipcRenderer.invoke("clip:remove", id),
  clipClear: () => ipcRenderer.invoke("clip:clear"),
  clipCopy: (text) => ipcRenderer.invoke("clip:copy", text),
  clipSet: (patch) => ipcRenderer.invoke("clip:set", patch),
  clipTranslate: (text) => ipcRenderer.invoke("clip:translate", text),
  clipLookup: (word) => ipcRenderer.invoke("clip:lookup", word),
  onClipState: (cb) => on("clip:state", cb),
  translateAuto: (value) => ipcRenderer.invoke("translate:auto", value),
  translateForce: (payload) => ipcRenderer.invoke("translate:force", payload),
  onTranslateState: (cb) => on("translate:state", cb),

  dictLookup: (payload) => ipcRenderer.invoke("dict:lookup", payload),

  openGlossary: () => ipcRenderer.invoke("glossary:open"),
  listGlossary: (groupKey) => ipcRenderer.invoke("translate:glossary:list", groupKey),
  upsertGlossary: (payload) => ipcRenderer.invoke("translate:glossary:upsert", payload),
  glossaryRemove: (payload) => ipcRenderer.invoke("translate:glossary:remove", payload),
  glossarySetCategory: (payload) => ipcRenderer.invoke("translate:glossary:set-category", payload),
  glossaryCategories: (groupKey) => ipcRenderer.invoke("translate:glossary:categories", groupKey),
  glossaryAddCategory: (payload) => ipcRenderer.invoke("translate:glossary:category:add", payload),
  glossaryRenameCategory: (payload) => ipcRenderer.invoke("translate:glossary:category:rename", payload),
  glossaryRemoveCategory: (payload) => ipcRenderer.invoke("translate:glossary:category:remove", payload),
  onGlossaryContext: (cb) => on("glossary:context", cb),
  onGlossaryRequest: (cb) => on("ui:glossary", cb),

  projectorOpen: (sourceId) => ipcRenderer.invoke("projector:open", sourceId),
  projectorClose: () => ipcRenderer.invoke("projector:close"),
  projectorSetMode: (mode) => ipcRenderer.invoke("projector:set-mode", mode),
  projectorStatus: () => ipcRenderer.invoke("projector:status"),
  projectorSourceInfo: () => ipcRenderer.invoke("projector:source-info"),
  projectorMenu: () => ipcRenderer.invoke("projector:menu"),
  onProjectorSource: (cb) => on("projector:source", cb),
  onProjectorClosed: (cb) => on("projector:closed", cb),

  reportHealth: (health) => ipcRenderer.invoke("capture:health", health),
  saveRecording: (payload) => ipcRenderer.invoke("recording:save", payload),

  storagePaths: () => ipcRenderer.invoke("storage:paths"),
  storageChoose: (kind) => ipcRenderer.invoke("storage:choose", kind),
  storageOpen: (kind) => ipcRenderer.invoke("storage:open", kind),
  storageReset: (kind) => ipcRenderer.invoke("storage:reset", kind),

  saveScreenshot: (payload) => ipcRenderer.invoke("screenshot:save", payload),

  requestTranslate: (payload) => ipcRenderer.invoke("translate:request", payload),
  testTranslate: (payload) => ipcRenderer.invoke("translate:test", payload),
  pretransStats: () => ipcRenderer.invoke("translate:pretrans:stats"),
  pretransImport: () => ipcRenderer.invoke("translate:pretrans:import"),
  pretransExport: () => ipcRenderer.invoke("translate:pretrans:export"),
  pretransClear: () => ipcRenderer.invoke("translate:pretrans:clear"),
  pretransSet: (payload) => ipcRenderer.invoke("translate:pretrans:set", payload),
  onTranslateResult: (cb) => on("translate:result", cb),

  queryHistory: (query) => ipcRenderer.invoke("history:query", query),
  exportHistory: (payload) => ipcRenderer.invoke("history:export", payload),
  clearHistory: (payload) => ipcRenderer.invoke("history:clear", payload),
  removeHistory: (payload) => ipcRenderer.invoke("history:remove", payload),
  onHistoryRecord: (cb) => on("history:record", cb),

  getSettings: (groupKey) => ipcRenderer.invoke("settings:get", groupKey),
  setSettings: (payload) => ipcRenderer.invoke("settings:set", payload),
  clipboardWrite: (text) => ipcRenderer.invoke("app:clipboard-write", text),
  clipboardRead: () => ipcRenderer.invoke("app:clipboard-read"),
  navigate: (route) => ipcRenderer.invoke("app:navigate", route),
  onNavigate: (cb) => on("ui:navigate", cb),
  overlayDict: () => ipcRenderer.invoke("overlay:dict"),
  openGlossaryTab: () => ipcRenderer.invoke("app:glossary-tab"),
  openGlossaryWindow: () => ipcRenderer.invoke("glossary:window"),
  appInfo: () => ipcRenderer.invoke("app:info"),
  openUrl: (url) => ipcRenderer.invoke("app:open-url", url),
  windowRect: (payload) => ipcRenderer.invoke("capture:window-rect", payload),

  translatorOpen: () => ipcRenderer.invoke("translator:open"),
  translatorClose: () => ipcRenderer.invoke("translator:close"),
  translatorToggle: () => ipcRenderer.invoke("translator:toggle"),
  translatorStatus: () => ipcRenderer.invoke("translator:status"),
  translatorSetTop: (value) => ipcRenderer.invoke("translator:set-top", value),
  translatorSetPassThrough: (value) => ipcRenderer.invoke("translator:set-pass-through", value),
  selectorResult: (rect) => ipcRenderer.invoke("selector:result", rect),
  selectorCancel: () => ipcRenderer.invoke("selector:cancel"),
  selectorOpen: () => ipcRenderer.invoke("translator:region-pick"),
  translatorStyle: (patch) => ipcRenderer.invoke("translator:style", patch),
  translatorMenu: () => ipcRenderer.invoke("translator:menu"),
  translatorFocus: () => ipcRenderer.invoke("translator:focus"),
  onTranslatorUpdate: (cb) => on("translator:update", cb),
  onTranslatorState: (cb) => on("translator:state", cb),

  runPreflight: () => ipcRenderer.invoke("settings:preflight"),

  themeCurrent: () => ipcRenderer.invoke("theme:current"),
  extList: () => ipcRenderer.invoke("ext:list"),
  extReload: () => ipcRenderer.invoke("ext:reload"),
  extOpenFolder: (which) => ipcRenderer.invoke("ext:open-folder", which),
  extThemeRemove: (payload) => ipcRenderer.invoke("ext:theme:remove", payload),
  extPluginRemove: (payload) => ipcRenderer.invoke("ext:plugin:remove", payload),
  extPluginEnable: (payload) => ipcRenderer.invoke("ext:plugin:enable", payload || {}),
  extView: (payload) => ipcRenderer.invoke("ext:view", payload || {}),
  extCommand: (payload) => ipcRenderer.invoke("ext:command", payload),
  onExtNotify: (cb) => on("ext:notify", cb),
  onThemeVars: (cb) => on("ui:theme-vars", cb),

  onHotkeyAction: (cb) => on("hotkey:action", cb),
  onTheme: (cb) => on("ui:theme", cb),
  onMenuScreenshot: (cb) => on("menu:screenshot", cb),
  onMenuExportHistory: (cb) => on("menu:export-history", cb),
};

contextBridge.exposeInMainWorld("studio", api);
