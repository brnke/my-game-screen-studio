"use strict";

const crypto = require("crypto");



const TIMEOUT_MS = 12_000;

const TARGET_LANGS = {
  zh: { baiduapi: "zh", youdaoapi: "zh-CHS", deepl: "ZH", google: "zh-CN", mymemory: "zh-CN", libre: "zh", youdao: "zh-CHS", openai: "Simplified Chinese", human: "简体中文" },
  "zh-hant": { baiduapi: "cht", youdaoapi: "zh-CHT", deepl: "ZH-HANT", google: "zh-TW", mymemory: "zh-TW", libre: "zh", youdao: "zh-CHT", openai: "Traditional Chinese", human: "繁體中文" },
  en: { baiduapi: "en", youdaoapi: "en", deepl: "EN-US", google: "en", mymemory: "en", libre: "en", youdao: "en", openai: "English", human: "English" },
  ja: { baiduapi: "jp", youdaoapi: "ja", deepl: "JA", google: "ja", mymemory: "ja", libre: "ja", youdao: "ja", openai: "Japanese", human: "日本語" },
  ko: { baiduapi: "kor", youdaoapi: "ko", deepl: "KO", google: "ko", mymemory: "ko", libre: "ko", youdao: "ko", openai: "Korean", human: "한국어" },
  fr: { baiduapi: "fra", youdaoapi: "fr", deepl: "FR", google: "fr", mymemory: "fr", libre: "fr", youdao: "fr", openai: "French", human: "Français" },
  de: { baiduapi: "de", youdaoapi: "de", deepl: "DE", google: "de", mymemory: "de", libre: "de", youdao: "de", openai: "German", human: "Deutsch" },
  es: { baiduapi: "spa", youdaoapi: "es", deepl: "ES", google: "es", mymemory: "es", libre: "es", youdao: "es", openai: "Spanish", human: "Español" },
  ru: { baiduapi: "ru", youdaoapi: "ru", deepl: "RU", google: "ru", mymemory: "ru", libre: "ru", youdao: "ru", openai: "Russian", human: "Русский" },
  it: { baiduapi: "it", youdaoapi: "it", deepl: "IT", google: "it", mymemory: "it", libre: "it", youdao: "it", openai: "Italian", human: "Italiano" },
  pt: { baiduapi: "pt", youdaoapi: "pt", deepl: "PT-BR", google: "pt", mymemory: "pt", libre: "pt", youdao: "pt", openai: "Portuguese", human: "Português" },
};

function targetLangOf(cfg) {
  const raw = String(cfg.targetLang || "zh").toLowerCase();
  const pick = TARGET_LANGS[raw] || TARGET_LANGS[raw.replace(/_/g, "-")];
  if (pick) return pick;
  if (/hant|-tw$|-hk$|-mo$/.test(raw)) return TARGET_LANGS["zh-hant"];
  if (raw.startsWith("zh")) return TARGET_LANGS.zh;
  if (raw.startsWith("en")) return TARGET_LANGS.en;
  const short = raw.slice(0, 2);
  return TARGET_LANGS[short] || TARGET_LANGS.zh;
}

async function readJson(res) {
  const raw = await res.text();
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function postJson(url, body, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await readJson(res);
    if (!res.ok) {
      const detail = (data && (data.message || data.error?.message)) || (data && data.error) || `HTTP ${res.status}`;
      return { ok: false, error: (typeof detail === "object" ? JSON.stringify(detail) : String(detail)).slice(0, 300) };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err.name === "AbortError" ? "timeout" : err.message };
  } finally {
    clearTimeout(timer);
  }
}

async function postForm(url, body, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
      body: typeof body === "string" ? body : new URLSearchParams(body).toString(),
      signal: controller.signal,
    });
    const data = await readJson(res);
    if (!res.ok) {
      const detail = (data && (data.message || data.error?.message)) || (data && data.error) || `HTTP ${res.status}`;
      return { ok: false, error: (typeof detail === "object" ? JSON.stringify(detail) : String(detail)).slice(0, 300) };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err.name === "AbortError" ? "timeout" : err.message };
  } finally {
    clearTimeout(timer);
  }
}

async function getJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "user-agent": "Mozilla/5.0 MyGameScreenStudio" },
    });
    const data = await readJson(res);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err.name === "AbortError" ? "timeout" : err.message };
  } finally {
    clearTimeout(timer);
  }
}



const YOUDAO_MIN_GAP_MS = 1000;
let youdaoNextAt = 0;

function youdaoLang(raw, isTarget) {
  const v = String(raw || "").toLowerCase();
  if (isTarget) {
    const t = TARGET_LANGS[v] || TARGET_LANGS[v.slice(0, 2)];
    if (t) return t.youdao;
    return v.startsWith("zh-hant") || v === "zh-tw" ? "zh-CHT" : "zh-CHS";
  }
  if (v === "auto") return "auto";
  if (v.startsWith("zh")) return v.startsWith("zh-hant") || v === "zh-tw" ? "zh-CHT" : "zh-CHS";
  const short = v.slice(0, 2);
  return TARGET_LANGS[short] ? TARGET_LANGS[short].youdao || short : v || "auto";
}

async function youdao(text, cfg) {
  const to = youdaoLang(cfg.targetLang, true);
  if (to !== "zh-CHS") {
    return {
      ok: false,
      error: "unsupported-target",
      hint: "有道公共接口只支持译成中文；其他目标语言会自动改用 MyMemory（设置里可换通道）",
    };
  }

  const wait = Math.max(0, youdaoNextAt - Date.now());
  if (wait) await new Promise((r) => setTimeout(r, wait));
  youdaoNextAt = Date.now() + YOUDAO_MIN_GAP_MS;

  const url =
    "https://aidemo.youdao.com/trans" +
    `?q=${encodeURIComponent(text)}` +
    `&from=${encodeURIComponent(youdaoLang(cfg.sourceLang, false))}` +
    `&to=${encodeURIComponent(to)}`;

  let res = await getJson(url);
  if (res.ok && res.data && String(res.data.errorCode) === "411") {
    await new Promise((r) => setTimeout(r, 1800));
    res = await getJson(url);
  }
  if (!res.ok) return res;

  const data = res.data || {};
  const code = String(data.errorCode ?? "0");
  if (code !== "0") {
    return {
      ok: false,
      error: `youdao-${code}`,
      hint: code === "411" ? "有道免费接口请求太频繁，稍等几秒会自动恢复" : "有道接口返回错误，可换 MyMemory 通道",
    };
  }
  const out = Array.isArray(data.translation) ? data.translation.join("\n") : data.translation;
  return out ? { ok: true, text: String(out) } : { ok: false, error: "empty-response" };
}

async function googleFree(text, cfg) {
  const tl = targetLangOf(cfg).google;
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=auto" +
    `&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;

  const res = await getJson(url);
  if (!res.ok) return res;

  const segments = res.data && res.data[0];
  if (!Array.isArray(segments)) return { ok: false, error: "unexpected-response" };
  const out = segments
    .map((seg) => (Array.isArray(seg) ? seg[0] : ""))
    .filter(Boolean)
    .join("");
  return out ? { ok: true, text: out } : { ok: false, error: "empty-response" };
}

async function myMemory(text, cfg) {
  const pair = `${encodeURIComponent(cfg.sourceLang || "ja")}|${encodeURIComponent(targetLangOf(cfg).mymemory)}`;
  const de = String(cfg.mymemoryEmail || "").trim() || "mgs-app@example.com";
  const url =
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}` +
    `&langpair=${pair}&de=${encodeURIComponent(de)}`;

  let res = await getJson(url);
  if (!res.ok && /HTTP 429/i.test(res.error || "")) {
    await new Promise((r) => setTimeout(r, 1500));
    res = await getJson(url);
  }
  if (!res.ok) {
    if (/HTTP 429/i.test(res.error || "")) {
      return {
        ok: false,
        error: "quota-429",
        hint: "MyMemory 免费额度用完了。到「设置 → 翻译」填一个自己的邮箱可把额度提到约 1 万词/天，或换别的通道。",
      };
    }
    return res;
  }

  const data = res.data || {};
  const out = data.responseData && data.responseData.translatedText;
  const quotaFinished = Boolean(data.responseData && data.responseData.quotaFinished);
  if (!out || /^MYMEMORY WARNING/i.test(out) || quotaFinished) {
    return { ok: false, error: data.responseDetails || "quota-or-empty", hint: "MyMemory 额度不足或返回空译文" };
  }
  return { ok: true, text: String(out).trim() };
}


const TRANSMART_CLIENT_KEY = "browser-chrome-126.0.0-Windows_10-20240101";
const TRANSMART_LANG = {
  ja: "ja",
  zh: "zh",
  "zh-hant": "zh-TW",
  en: "en",
  ko: "ko",
  fr: "fr",
  de: "de",
  es: "es",
  ru: "ru",
  it: "it",
  pt: "pt",
};

function transmartLang(raw) {
  const v = String(raw || "").toLowerCase();
  if (!v || v === "auto") return "auto";
  if (TRANSMART_LANG[v]) return TRANSMART_LANG[v];
  if (/hant|-tw$|-hk$|-mo$/.test(v)) return "zh-TW";
  return TRANSMART_LANG[v.slice(0, 2)] || "auto";
}


async function transMart(text, cfg) {
  const body = {
    header: { fn: "auto_translation", client_key: TRANSMART_CLIENT_KEY },
    type: "plain",
    model_category: "normal",
    source: { lang: transmartLang(cfg.sourceLang), text_list: [text] },
    target: { lang: transmartLang(cfg.targetLang) },
  };
  const res = await postJson("https://transmart.qq.com/api/imt", body);
  if (!res.ok) return res;
  const data = res.data || {};
  const ret = data.header && data.header.ret_code;
  const arr = data.auto_translation;
  if (ret !== "succ" || !Array.isArray(arr) || !arr[0]) {
    return {
      ok: false,
      error: `transmart-${ret || "error"}`,
      hint: data.message || "腾讯交互翻译返回异常，可换通道",
    };
  }
  return { ok: true, text: String(arr[0]) };
}

const CAIYUN_TOKEN = "token:3975l6lr5pcbvidl6jl2";
const CAIYUN_LANG = { ja: "ja", zh: "zh", "zh-hant": "zh", en: "en", ko: "ko", fr: "fr", de: "de", es: "es", ru: "ru", it: "it", pt: "pt" };

function caiyunType(cfg) {
  const from = CAIYUN_LANG[String(cfg.sourceLang || "ja").toLowerCase()] || "ja";
  const to = CAIYUN_LANG[String(cfg.targetLang || "zh").toLowerCase()] || "zh";
  return `${from}2${to}`;
}

async function caiyun(text, cfg) {
  const res = await postJson(
    "https://api.interpreter.caiyunai.com/v1/translator",
    { source: [text], trans_type: caiyunType(cfg), request_id: `mgs-${Date.now()}`, detect: true },
    { "x-authorization": CAIYUN_TOKEN }
  );
  if (!res.ok) {
    return { ok: false, error: res.error, hint: /403|rate/i.test(String(res.error)) ? "彩云小译限流，已自动冷却" : undefined };
  }
  const data = res.data || {};
  const out = Array.isArray(data.target) ? data.target[0] : data.target;
  return out ? { ok: true, text: String(out) } : { ok: false, error: "empty-response" };
}


// B站翻译：免费，无需 Key，OpenAI 兼容，翻译专用模型
const BILIBILI_ENDPOINT = "https://index-translate.bilibili.com/v1/chat/completions";
const BILIBILI_MODEL = "Index-Translate-35B-A3B";

async function bilibili(text, cfg) {
  const res = await postJson(BILIBILI_ENDPOINT, chatBody(cfg, text, BILIBILI_MODEL));
  if (!res.ok) return res;
  const out = res.data?.choices?.[0]?.message?.content;
  return out ? { ok: true, text: String(out).trim() } : { ok: false, error: "empty-response" };
}



const POOL_CHANNELS = ["youdao", "transmart", "caiyun", "mymemory", "bilibili"];
const poolState = new Map();

function poolStateOf(name) {
  if (!poolState.has(name)) poolState.set(name, { nextAt: 0, avgMs: 400 });
  return poolState.get(name);
}

function poolCool(name, ms) {
  const st = poolStateOf(name);
  st.nextAt = Math.max(st.nextAt, Date.now() + ms);
}

const POOL_IMPL = {
  youdao: (text, cfg) => youdao(text, cfg),
  transmart: (text, cfg) => transMart(text, cfg),
  caiyun: (text, cfg) => caiyun(text, cfg),
  mymemory: (text, cfg) => myMemory(text, cfg),
  bilibili: (text, cfg) => bilibili(text, cfg),
};

function poolCoolFor(name, result) {
  const err = String((result && (result.error || result.hint)) || "");
  if (name === "youdao") {
    if (/411|rate|频繁/i.test(err)) return 4000;
    if (/unsupported-target/.test(err)) return 60_000;
    return 1500;
  }
  if (name === "caiyun") return /403|rate/i.test(err) ? 45_000 : 5000;
  if (name === "mymemory") return /429|quota/i.test(err) ? 15_000 : 2000;
  if (name === "bilibili") return /rate|limit|429|频繁/i.test(err) ? 5000 : 2000;
  return 2000;
}

async function pool(text, cfg) {
  const now = Date.now();
  const wanted = Array.isArray(cfg && cfg.pool) && cfg.pool.length ? cfg.pool.filter((one) => POOL_CHANNELS.includes(one)) : POOL_CHANNELS;
  const channels = wanted.length ? wanted : POOL_CHANNELS;
  const ready = channels.map((name) => {
    const st = poolStateOf(name);
    return { name, wait: Math.max(0, st.nextAt - now), avg: st.avgMs };
  }).sort((a, b) => a.wait - b.wait || a.avg - b.avg);

  let last = { ok: false, error: "no-channel" };
  // 池子从 4 扩到 5 后，每次仍最多试 3 个（按就绪时间/平均耗时排序取前 3）
  for (const item of ready.slice(0, 3)) {
    if (item.wait > 1200) continue;
    const startedAt = Date.now();
    const result = await POOL_IMPL[item.name](text, cfg);
    const cost = Date.now() - startedAt;
    const st = poolStateOf(item.name);
    if (result && result.ok) {
      st.avgMs = Math.round(st.avgMs * 0.6 + cost * 0.4);
      st.nextAt = Date.now() + (item.name === "youdao" ? 900 : 0);
      return { ok: true, text: result.text, channel: item.name, elapsedMs: cost };
    }
    poolCool(item.name, poolCoolFor(item.name, result));
    last = result || last;
  }

  return {
    ok: false,
    error: last.error || "pool-exhausted",
    hint: last.hint || "所有免费通道都忙/失败了，稍后会自动恢复；也可以在设置里换通道",
  };
}

async function libre(text, cfg) {
  const base = (cfg.libreUrl || "https://libretranslate.com").replace(/\/+$/, "");
  const body = { q: text, source: "auto", target: targetLangOf(cfg).libre, format: "text" };
  if (cfg.libreApiKey) body.api_key = cfg.libreApiKey;

  const res = await postJson(`${base}/translate`, body);
  if (!res.ok) return res;
  const out = res.data && res.data.translatedText;
  return out ? { ok: true, text: out } : { ok: false, error: "empty-response" };
}


async function deepl(text, cfg) {
  const key = String(cfg.deeplApiKey == null ? "" : cfg.deeplApiKey).trim();
  if (!key) return { ok: false, error: "missing-key", hint: "未配置 DeepL API Key" };
  const base = key.endsWith(":fx") ? "https://api-free.deepl.com" : "https://api.deepl.com";
  const res = await postJson(
    `${base}/v2/translate`,
    { text: [text], target_lang: targetLangOf(cfg).deepl },
    { Authorization: `DeepL-Auth-Key ${key}` }
  );
  if (!res.ok) return res;
  const out = res.data?.translations?.[0]?.text;
  return out ? { ok: true, text: out } : { ok: false, error: "empty-response" };
}

async function google(text, cfg) {
  const url = `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(cfg.googleApiKey)}`;
  const res = await postJson(url, { q: text, target: targetLangOf(cfg).google, format: "text" });
  if (!res.ok) return res;
  const out = res.data?.data?.translations?.[0]?.translatedText;
  return out ? { ok: true, text: out } : { ok: false, error: "empty-response" };
}

function chatBody(cfg, text, model) {
  return {
    model,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content:
          "你是视觉小说字幕翻译。把用户给出的原文翻译成" +
          targetLangOf(cfg).human +
          "。只输出译文，不要解释、不要加引号、保留原文换行。",
      },
      { role: "user", content: text },
    ],
  };
}

async function openai(text, cfg) {
  const base = (cfg.openaiBaseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  const res = await postJson(`${base}/chat/completions`, chatBody(cfg, text, cfg.openaiModel || "gpt-4o-mini"), {
    Authorization: `Bearer ${cfg.openaiApiKey}`,
  });
  if (!res.ok) return res;
  const out = res.data?.choices?.[0]?.message?.content;
  return out ? { ok: true, text: String(out).trim() } : { ok: false, error: "empty-response" };
}

async function local(text, cfg) {
  const base = (cfg.localBaseUrl || "http://127.0.0.1:11434/v1").replace(/\/+$/, "");
  const res = await postJson(`${base}/chat/completions`, chatBody(cfg, text, cfg.localModel || "qwen2.5:7b"));
  if (!res.ok) return res;
  const out = res.data?.choices?.[0]?.message?.content;
  return out ? { ok: true, text: String(out).trim() } : { ok: false, error: "empty-response" };
}

// DeepSeek：OpenAI 兼容，付费但极便宜
async function deepseek(text, cfg) {
  const key = String(cfg.deepseekApiKey == null ? "" : cfg.deepseekApiKey).trim();
  if (!key) return { ok: false, error: "missing-key", hint: "未配置 DeepSeek API Key" };
  const base = (cfg.deepseekBaseUrl || "https://api.deepseek.com").replace(/\/+$/, "");
  const model = cfg.deepseekModel || "deepseek-chat";
  const res = await postJson(`${base}/chat/completions`, chatBody(cfg, text, model), {
    Authorization: `Bearer ${key}`,
  });
  if (!res.ok) return res;
  const out = res.data?.choices?.[0]?.message?.content;
  return out ? { ok: true, text: String(out).trim() } : { ok: false, error: "empty-response" };
}

// 豆包（火山方舟）：OpenAI 兼容，model 可为 doubao-seed-translation 或 ep-xxx 接入点 ID
async function doubao(text, cfg) {
  const key = String(cfg.doubaoApiKey == null ? "" : cfg.doubaoApiKey).trim();
  if (!key) return { ok: false, error: "missing-key", hint: "未配置豆包 / 火山方舟 API Key" };
  const base = (cfg.doubaoBaseUrl || "https://ark.cn-beijing.volces.com/api/v3").replace(/\/+$/, "");
  const model = cfg.doubaoModel || "doubao-seed-translation";
  const res = await postJson(`${base}/chat/completions`, chatBody(cfg, text, model), {
    Authorization: `Bearer ${key}`,
  });
  if (!res.ok) return res;
  const out = res.data?.choices?.[0]?.message?.content;
  return out ? { ok: true, text: String(out).trim() } : { ok: false, error: "empty-response" };
}

function looksLikeUrl(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value);
}



const BAIDU_LANG = { zh: "zh", "zh-hant": "cht", en: "en", ja: "jp", ko: "kor", fr: "fra", de: "de", es: "spa", ru: "ru", it: "it", pt: "pt" };
const YOUDAO_LANG = { zh: "zh-CHS", "zh-hant": "zh-CHT", en: "en", ja: "ja", ko: "ko", fr: "fr", de: "de", es: "es", ru: "ru", it: "it", pt: "pt" };

function langOf(table, raw, fallback) {
  const key = String(raw || "").toLowerCase();
  return table[key] || fallback;
}

function baiduHint(code) {
  const map = {
    52001: "请求超时，重试一次",
    52002: "百度侧系统错误",
    52003: "APP ID 或密钥不对，或未开通通用文本翻译",
    54000: "必填参数为空",
    54001: "签名错误：检查 APP ID 与密钥是否配对",
    54003: "调用频率超限（免费版 1 次/秒）",
    54004: "账户余额不足",
    54005: "长文本请求频率超限",
    58000: "客户端 IP 未授权：到百度控制台把本机 IP 加白名单",
    58001: "语言方向不支持",
    58002: "服务已关闭",
  };
  return map[String(code)] || "百度翻译接口返回错误，检查 APP ID / 密钥 / 余额 / IP 白名单";
}

function youdaoHint(code) {
  const map = {
    108: "应用 ID 无效",
    110: "无相关服务的有效实例（未开通文本翻译）",
    111: "开发者账号无效",
    113: "q 不能为空",
    202: "签名校验失败：检查应用密钥",
    203: "访问 IP 不在可访问 IP 列表中",
    401: "账户已欠费",
    411: "访问频率受限",
  };
  return map[String(code)] || "有道智云接口返回错误，检查应用 ID / 应用密钥 / 余额";
}

async function baiduApi(text, cfg) {
  const appid = String(cfg.baiduAppId == null ? "" : cfg.baiduAppId).trim();
  const key = String(cfg.baiduKey == null ? "" : cfg.baiduKey).trim();
  if (!appid || !key) {
    return { ok: false, error: "missing-key", hint: "百度翻译：到「设置 → 翻译 → 付费通道」填 APP ID 与密钥（fanyi-api.baidu.com 免费额度 5 万字符/月）" };
  }
  const from = langOf(BAIDU_LANG, cfg.sourceLang, "auto");
  const to = langOf(BAIDU_LANG, cfg.targetLang, "zh");
  const salt = String(Date.now());
  const sign = crypto.createHash("md5").update(appid + text + salt + key).digest("hex");
  const url =
    "https://fanyi-api.baidu.com/api/trans/vip/translate" +
    `?q=${encodeURIComponent(text)}&from=${from}&to=${to}&appid=${encodeURIComponent(appid)}&salt=${salt}&sign=${sign}`;
  const res = await getJson(url);
  if (!res.ok) return res;
  const data = res.data || {};
  if (data.error_code) return { ok: false, error: `baidu-${data.error_code}`, hint: baiduHint(data.error_code) };
  const out = Array.isArray(data.trans_result) ? data.trans_result.map((one) => one.dst).filter(Boolean).join("\n") : "";
  return out ? { ok: true, text: out } : { ok: false, error: "baidu-empty" };
}

async function youdaoApi(text, cfg) {
  const appKey = String(cfg.youdaoAppKey == null ? "" : cfg.youdaoAppKey).trim();
  const appSecret = String(cfg.youdaoAppSecret == null ? "" : cfg.youdaoAppSecret).trim();
  if (!appKey || !appSecret) {
    return { ok: false, error: "missing-key", hint: "有道智云：到「设置 → 翻译 → 付费通道」填应用 ID 与应用密钥" };
  }
  const from = langOf(YOUDAO_LANG, cfg.sourceLang, "auto");
  const to = langOf(YOUDAO_LANG, cfg.targetLang, "zh-CHS");
  const salt = String(Date.now());
  const curtime = String(Math.floor(Date.now() / 1000));
  const input = text.length <= 20 ? text : text.slice(0, 10) + text.length + text.slice(-10);
  const sign = crypto.createHash("sha256").update(appKey + input + salt + curtime + appSecret).digest("hex");
  const res = await postForm(
    "https://openapi.youdao.com/api",
    `q=${encodeURIComponent(text)}&from=${from}&to=${to}&appKey=${encodeURIComponent(appKey)}&salt=${salt}&sign=${sign}&signType=v3&curtime=${curtime}`,
    { "Content-Type": "application/x-www-form-urlencoded" },
  );
  if (!res.ok) return res;
  const data = res.data || {};
  if (String(data.errorCode || "0") !== "0") {
    return { ok: false, error: `youdaoapi-${data.errorCode}`, hint: youdaoHint(data.errorCode) };
  }
  const out = Array.isArray(data.translation) ? data.translation.join("\n") : "";
  return out ? { ok: true, text: out } : { ok: false, error: "youdaoapi-empty" };
}

function createProvider(cfg = {}) {
  const name = cfg.provider || "youdao";

  if (name === "youdao") {
    return { name, available: true, translate: (text) => youdao(text, cfg) };
  }
  if (name === "transmart") {
    return { name, available: true, translate: (text) => transMart(text, cfg) };
  }
  if (name === "caiyun") {
    return { name, available: true, translate: (text) => caiyun(text, cfg) };
  }
  if (name === "pool") {
    return { name, available: true, translate: (text) => pool(text, cfg) };
  }
  if (name === "googlefree") {
    return { name, available: true, translate: (text) => googleFree(text, cfg) };
  }
  if (name === "mymemory") {
    return { name, available: true, translate: (text) => myMemory(text, cfg) };
  }
  if (name === "bilibili") {
    return { name, available: true, translate: (text) => bilibili(text, cfg) };
  }
  if (name === "libre") {
    return {
      name,
      available: looksLikeUrl(cfg.libreUrl),
      reason: looksLikeUrl(cfg.libreUrl) ? undefined : "未填写 LibreTranslate 地址",
      translate: (text) => libre(text, cfg),
    };
  }
  if (name === "baiduapi") {
    return {
      name,
      available: Boolean(cfg.baiduAppId && cfg.baiduKey),
      reason: cfg.baiduAppId && cfg.baiduKey ? undefined : "未配置百度翻译 APP ID / 密钥",
      translate: (text) => baiduApi(text, cfg),
    };
  }
  if (name === "youdaoapi") {
    return {
      name,
      available: Boolean(cfg.youdaoAppKey && cfg.youdaoAppSecret),
      reason: cfg.youdaoAppKey && cfg.youdaoAppSecret ? undefined : "未配置有道智云应用 ID / 密钥",
      translate: (text) => youdaoApi(text, cfg),
    };
  }
  if (name === "deepl") {
    return {
      name,
      available: Boolean(cfg.deeplApiKey),
      reason: cfg.deeplApiKey ? undefined : "未配置 DeepL API Key",
      translate: (text) => deepl(text, cfg),
    };
  }
  if (name === "google") {
    return {
      name,
      available: Boolean(cfg.googleApiKey),
      reason: cfg.googleApiKey ? undefined : "未配置 Google Cloud API Key",
      translate: (text) => google(text, cfg),
    };
  }
  if (name === "openai") {
    return {
      name,
      available: Boolean(cfg.openaiApiKey),
      reason: cfg.openaiApiKey ? undefined : "未配置 OpenAI API Key",
      translate: (text) => openai(text, cfg),
    };
  }
  if (name === "local") {
    return {
      name,
      available: looksLikeUrl(cfg.localBaseUrl),
      reason: looksLikeUrl(cfg.localBaseUrl) ? undefined : "本地模型地址无效",
      translate: (text) => local(text, cfg),
    };
  }
  if (name === "deepseek") {
    return {
      name,
      available: Boolean(cfg.deepseekApiKey),
      reason: cfg.deepseekApiKey ? undefined : "未配置 DeepSeek API Key",
      translate: (text) => deepseek(text, cfg),
    };
  }
  if (name === "doubao") {
    return {
      name,
      available: Boolean(cfg.doubaoApiKey),
      reason: cfg.doubaoApiKey ? undefined : "未配置豆包 / 火山方舟 API Key",
      translate: (text) => doubao(text, cfg),
    };
  }

  return { name, available: false, reason: `未知服务商 ${name}`, translate: async () => ({ ok: false, error: "unknown-provider" }) };
}

module.exports = { createProvider, targetLangOf };