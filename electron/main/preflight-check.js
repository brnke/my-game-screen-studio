const { screen, systemPreferences } = require("electron");

async function safeCheck(id, fn) {
  try { return await fn(); }
  catch (e) { return { id, level: "error", message: `检测失败：${e?.message || e}` }; }
}

function hasLang(installed, want) {
  const w = String(want).toLowerCase();
  return installed.some(t => {
    const n = String(t).toLowerCase();
    return n === w || n.startsWith(w + "-");
  });
}

const LANG_LABELS = { ja: "日文", "zh-Hant": "繁體中文", "zh-Hans": "简体中文", en: "英文" };

async function runPreflight({ sourceManager, windowsOcr, store } = {}) {
  const checks = [];
  const sourceType = sourceManager?.status?.()?.sourceType ?? "window";
  const isUvc = sourceType === "uvc";
  const configured = String((store && store.get && store.get().ocr && store.get().ocr.lang) || "ja");

  let langs = null, langErr = null;
  try {
    const probe = windowsOcr.listLanguages || windowsOcr.listOcrLanguages;
    langs = await probe.call(windowsOcr);
  } catch (e) { langErr = e; }
  for (const lang of ["ja", "zh-Hant", "zh-Hans", "en"]) {
    const label = LANG_LABELS[lang] || lang;
    if (langErr) {
      checks.push({ id: `lang-${lang}`, level: "warn", message: `无法检测 OCR 语言包 ${label}：${langErr.message}` });
    } else {
      const ok = hasLang(langs || [], lang);
      const need = hasLang([configured], lang) || hasLang([lang], configured);
      checks.push({
        id: `lang-${lang}`,
        level: ok ? "ok" : need ? "error" : "warn",
        message: ok
          ? `OCR 语言包 ${label}：已安装`
          : need
            ? `OCR 语言包 ${label}：缺失（当前识别语言就是${label}，现在开始命中不了任何文字）`
            : `OCR 语言包 ${label}：缺失`,
        action: ok ? null : "系统设置 > 时间和语言 > 语言 > 添加语言并安装 OCR 组件，或到「设置 → OCR 语言包」一键安装",
      });
    }
  }

  if (!isUvc) {
    checks.push(await safeCheck("dpi", () => {
      const d = screen.getPrimaryDisplay();
      const sf = d.scaleFactor;
      return { id: "dpi", level: sf === 1 ? "ok" : "warn",
               message: sf === 1 ? "DPI 100%，无需坐标换算。"
                                 : `DPI ${Math.round(sf * 100)}%，窗口选区需坐标换算。`,
               value: { scaleFactor: sf } };
    }));
    checks.push(await safeCheck("permission", () => {
      if (process.platform !== "darwin")
        return { id: "permission", level: "ok", message: `平台 ${process.platform} 无需额外屏幕录制授权。` };
      const s = systemPreferences.getMediaAccessStatus("screen");
      return { id: "permission", level: s === "granted" ? "ok" : "warn",
               message: `屏幕录制权限：${s}`,
               action: s !== "granted" ? "系统设置 > 隐私与安全性 > 屏幕录制" : null };
    }));
  }

  if (isUvc) {
    checks.push(await safeCheck("usb-bandwidth", async () => {
      const caps = sourceManager.status?.()?.caps ?? null;
      const compressed = /MJPG|MJPEG/i.test(caps?.pixelFormat || "");
      return { id: "usb-bandwidth",
               level: compressed ? "warn" : "ok",
               message: compressed
                 ? `当前协商为压缩格式 ${caps.pixelFormat}，可能因 USB 带宽不足；优先 USB3 直连。`
                 : `格式 ${caps?.pixelFormat ?? "未知"}，带宽正常。`,
               value: caps };
    }));
    checks.push(await safeCheck("hdcp", async () => {
      const st = sourceManager.status?.() ?? {};
      const hdcpWarn = st.hdcpSuspected === true || st.windowState === "black";
      return { id: "hdcp",
               level: hdcpWarn ? "warn" : "ok",
               message: hdcpWarn
                 ? "疑似 HDCP 阻断导致黑屏，见 docs/hdcp-notice.md"
                 : "未检测到 HDCP 阻断。",
               doc: hdcpWarn ? "docs/hdcp-notice.md" : null };
    }));
  }

  return {
    generatedAt: new Date().toISOString(),
    sourceType,
    checks,
    summary: {
      ok: checks.filter(c => c.level === "ok").length,
      warn: checks.filter(c => c.level === "warn").length,
      error: checks.filter(c => c.level === "error").length,
      passed: !checks.some(c => c.level === "error"),
    },
  };
}

module.exports = { runPreflight };