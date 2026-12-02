<template>
  <div class="settings">
    <header class="page-head">
      <div>
        <h1>
          设置
          <HelpTip text="改动即时生效；带「保存设置」的区域需要点一下保存。" />
        </h1>
      </div>
      <div class="head-actions">
        <span v-if="saveError" class="bad">{{ saveError }}</span>
        <span v-else-if="saved" class="ok">已保存</span>
        <button class="primary" :disabled="saving" @click="save">{{ saving ? "保存中…" : "保存设置" }}</button>
      </div>
    </header>
    <section>
      <h3>
        翻译
        <HelpTip :text="translateTip" :width="340" />
      </h3>
      <div class="grid">
        <label>通道
          <select v-model="translate.provider">
            <optgroup label="免费（无需 Key）">
              <option value="pool">免费轮换（推荐，几个通道换着翻，最快）</option>
              <option value="youdao">有道翻译（免费，质量好，但每秒只能 1 次）</option>
              <option value="transmart">腾讯交互翻译（免费，快，支持多语言）</option>
              <option value="caiyun">彩云小译（免费，限流严格）</option>
              <option value="mymemory">MyMemory（免费，额度小、较慢）</option>
              <option value="bilibili">B站翻译（免费，无需 Key，翻译专用模型）</option>
              <option value="googlefree">Google 网页接口（免费，需能访问）</option>
              <option value="libre">LibreTranslate（自建/公共实例）</option>
            </optgroup>
            <optgroup label="需要 API Key">
              <option value="baiduapi">百度翻译（官方 API）</option>
              <option value="youdaoapi">有道智云（官方 API）</option>
              <option value="deepl">DeepL</option>
              <option value="google">Google Cloud</option>
              <option value="openai">OpenAI</option>
              <option value="deepseek">DeepSeek（OpenAI 兼容，便宜）</option>
              <option value="doubao">豆包 / 火山方舟（OpenAI 兼容）</option>
            </optgroup>
            <optgroup label="本地">
              <option value="local">本地模型（Ollama 等）</option>
            </optgroup>
          </select>
        </label>
        <label>目标语言
          <select v-model="translate.targetLang">
            <option value="zh">简体中文</option>
            <option value="zh-Hant">繁體中文</option>
            <option value="en">English</option>
            <option value="ja">日本語</option>
            <option value="ko">한국어</option>
            <option value="fr">Français</option>
            <option value="de">Deutsch</option>
            <option value="es">Español</option>
            <option value="ru">Русский</option>
            <option value="it">Italiano</option>
            <option value="pt">Português</option>
          </select>
        </label>
        <label>原文语言（识别语言）
          <select v-model="translate.sourceLang">
            <option value="ja">日文</option>
            <option value="zh-CN">简体中文</option>
            <option value="zh-TW">繁體中文</option>
            <option value="en">英文</option>
            <option value="ko">韩文</option>
            <option value="fr">法文</option>
            <option value="de">德文</option>
            <option value="es">西班牙文</option>
            <option value="ru">俄文</option>
            <option value="it">意大利文</option>
            <option value="pt">葡萄牙文</option>
          </select>
        </label>
      </div>

      <label v-if="translate.provider === 'mymemory'">MyMemory 邮箱（可选，能提高免费额度）
        <input v-model="translate.mymemoryEmail" placeholder="you@example.com（不填也能用，额度约 1000 词/天）" />
      </label>
      <p v-if="translate.provider === 'bilibili'" class="hint">
        B站翻译为公共接口，无需填写 Key；走翻译专用模型，中文语感较好。偶发限流时建议配合「免费轮换」使用。
      </p>
      <div class="test-row">
        <button type="button" :disabled="testState.running" @click="testTranslate">
          {{ testState.running ? "测试中…" : "测试翻译（用当前配置）" }}
        </button>
        <span v-if="testState.result" class="test-out" :class="{ bad: !testState.result.ok }">
          <template v-if="testState.result.ok">
            {{ testState.result.provider }} · {{ testState.result.elapsedMs }}ms → {{ testState.result.translatedText }}
          </template>
          <template v-else>
            {{ testState.result.provider || "通道" }} 失败：{{ testState.result.error || testState.result.reason
            }}<template v-if="testState.result.hint">（{{ testState.result.hint }}）</template>
          </template>
        </span>
        <span v-else-if="testState.error" class="test-out bad">{{ testState.error }}</span>
      </div>

      <div v-if="translate.provider === 'pool'" class="pool-pick">
        <span class="pool-ttl">参与轮换的通道</span>
        <label v-for="one in POOL_CHOICES" :key="one.id" class="pool-item">
          <input type="checkbox" :checked="translate.pool.includes(one.id)" @change="togglePool(one.id, $event.target.checked)" />
          {{ one.label }}
        </label>
        <span class="pool-hint">只勾选你信得过的通道；至少留一个。</span>
      </div>
      <label v-if="translate.provider === 'libre'">LibreTranslate 地址
        <input v-model="translate.libreUrl" placeholder="https://libretranslate.com" />
      </label>
      <label v-if="translate.provider === 'libre'">API Key（公共实例通常需要）
        <input v-model="translate.libreApiKey" type="password" />
      </label>
      <template v-if="translate.provider === 'baiduapi'">
        <label>APP ID
          <input v-model="translate.baiduAppId" placeholder="百度翻译开放平台的 APP ID" />
        </label>
        <label>密钥
          <input v-model="translate.baiduKey" type="password" placeholder="在 fanyi-api.baidu.com 控制台查看" />
        </label>
      </template>
      <template v-if="translate.provider === 'youdaoapi'">
        <label>应用 ID
          <input v-model="translate.youdaoAppKey" placeholder="有道智云应用 ID" />
        </label>
        <label>应用密钥
          <input v-model="translate.youdaoAppSecret" type="password" placeholder="有道智云应用密钥" />
        </label>
      </template>
      <label v-if="translate.provider === 'deepl'">DeepL API Key
        <input v-model="translate.deeplApiKey" type="password" placeholder="xxxxxxxx-xxxx-xxxx:fx" />
      </label>
      <label v-if="translate.provider === 'google'">Google Cloud API Key
        <input v-model="translate.googleApiKey" type="password" placeholder="AIza..." />
      </label>
      <template v-if="translate.provider === 'openai'">
        <label>OpenAI API Key
          <input v-model="translate.openaiApiKey" type="password" placeholder="sk-..." />
        </label>
        <label>模型
          <input v-model="translate.openaiModel" placeholder="gpt-4o-mini" />
        </label>
      </template>
      <template v-if="translate.provider === 'deepseek'">
        <label>DeepSeek API Key
          <input v-model="translate.deepseekApiKey" type="password" placeholder="sk-..." />
        </label>
        <label>模型
          <input v-model="translate.deepseekModel" placeholder="deepseek-chat" />
        </label>
        <label>API 地址（可选，留空用官方）
          <input v-model="translate.deepseekBaseUrl" placeholder="https://api.deepseek.com" />
        </label>
      </template>
      <template v-if="translate.provider === 'doubao'">
        <label>豆包 / 火山方舟 API Key
          <input v-model="translate.doubaoApiKey" type="password" placeholder="火山方舟控制台的 API Key" />
        </label>
        <label>模型 / 接入点
          <input v-model="translate.doubaoModel" placeholder="doubao-seed-translation 或 ep-xxxxxxxx" />
        </label>
        <label>API 地址（可选，留空用官方）
          <input v-model="translate.doubaoBaseUrl" placeholder="https://ark.cn-beijing.volces.com/api/v3" />
        </label>
      </template>
      <template v-if="translate.provider === 'local'">
        <label>本地服务地址
          <input v-model="translate.localBaseUrl" placeholder="http://127.0.0.1:11434/v1" />
        </label>
        <label>模型
          <input v-model="translate.localModel" placeholder="qwen2.5:7b" />
        </label>
      </template>
    </section>

    <section>
      <h3>
        预翻译文件（与 Luna 通用）
        <HelpTip
          text="Luna 的「json 翻译文件」就是一层「原文 → 译文」的字典：可以直接导入 Luna 导出的 json，也可以把本程序积累的机翻结果导出给 Luna 用。命中预翻译就不再调翻译接口，省额度。"
          :width="340"
        />
      </h3>
      <div class="test-row">
        <span class="count-pill">已收录 {{ pretrans.total }} 条</span>
        <button type="button" @click="importPretrans">导入 Luna 的 json</button>
        <button type="button" @click="exportPretrans">导出为 Luna 可用的 json</button>
        <button type="button" @click="clearPretrans">清空</button>
      </div>
      <p v-if="pretransMsg" class="hint">{{ pretransMsg }}</p>
      <label class="check">
        <input v-model="pretrans.auto" type="checkbox" @change="savePretrans" />
        自动翻译（关掉后 OCR 只显示原文、不消耗额度；字幕窗上可点「强译」补单句）
      </label>
      <div class="row2">
        <label>模糊匹配相似度（0–100，100 = 只用精确匹配）
          <input v-model.number="pretrans.threshold" type="range" min="0" max="100" step="1" @change="savePretrans" />
          <span class="val">{{ pretrans.threshold }}</span>
        </label>
        <label class="check">
          <input v-model="pretrans.autoRecord" type="checkbox" @change="savePretrans" />
          自动记录机翻结果（之后可导出给 Luna）
        </label>
        <label class="check">
          <input v-model="pretrans.filterNewlines" type="checkbox" @change="savePretrans" />
          翻译前把多行压成一行（Luna 的「过滤换行符」）
        </label>
      </div>
      <p class="hint">文件位置：{{ pretrans.file || "（还没有数据）" }}</p>
    </section>

    <section>
      <h3>
        投屏窗口
        <HelpTip text="投屏窗只是镜像画面，不做识别；字幕和 OCR 都在预览画面上操作。适合把画面放到另一块屏/电视。" :width="300" />
      </h3>
      <div class="grid">
        <label>模式
          <select v-model="projector.mode" @change="applyProjectorMode">
            <option value="window">窗口化（可拖动 / 缩放）</option>
            <option value="fullscreen">全屏（铺满当前显示器）</option>
          </select>
        </label>
        <label>状态
          <div class="row">
            <button @click="toggleProjector">{{ projectorOpen ? "关闭投屏窗口" : "打开投屏窗口" }}</button>
          </div>
        </label>
      </div>
    </section>

    <section>
      <h3>
        翻译器小窗
        <HelpTip
          text="窗口捕捉时主界面只是镜像、点不动游戏本身。把翻译器单独开着并置顶、主界面最小化，就能一边正常点游戏一边看译文。它有自己的历史（最近 6 句），拖标题栏可移动、双击标题栏切置顶。"
          :width="340"
        />
      </h3>
      <div class="grid">
        <label>界面布局
          <select v-model="translator.layout" @change="applyTranslatorStyle">
            <option value="bar">标准（一排按钮）</option>
            <option value="luna">卢娜 Luna 风格（列表 + 图标条）</option>
          </select>
        </label>
        <label>窗口置顶
          <select v-model="translator.alwaysOnTop" @change="applyTranslatorTop">
            <option :value="true">置顶（浮在游戏上面）</option>
            <option :value="false">不置顶（普通窗口）</option>
          </select>
        </label>
        <label>状态
          <div class="row">
            <button @click="toggleTranslator">{{ translatorOpen ? "关闭翻译器" : "打开翻译器" }}</button>
          </div>
        </label>
        <label>字号
          <input v-model.number="translator.fontSize" type="number" min="12" max="48" @change="applyTranslatorStyle" />
        </label>
        <label>背景不透明度
          <input v-model.number="translator.opacity" type="number" min="0" max="1" step="0.05" @change="applyTranslatorStyle" />
        </label>
        <label>文字颜色
          <input v-model="translator.textColor" type="color" @change="applyTranslatorStyle" />
        </label>
        <label>外观
          <button type="button" class="mini" title="恢复成 92% 背景不透明度 + 白色文字" @click="resetTranslatorLook">恢复默认外观</button>
        </label>
        <label>鼠标穿透
          <select v-model="translator.passThrough" @change="applyTranslatorPassThrough">
            <option :value="false">不穿透（能点按钮）</option>
            <option :value="true">穿透（点击落到游戏里）</option>
          </select>
        </label>
      </div>
    </section>

    <section>
      <h3>OCR 与采集</h3>
      <div class="grid">
        <label>识别语言
          <select v-model="ocr.lang">
            <option value="ja">日文</option>
            <option value="zh-Hans">简体中文</option>
            <option value="zh-Hant">繁體中文</option>
            <option value="en">英文</option>
            <option value="ko">韩文</option>
            <option value="fr">法文</option>
            <option value="de">德文</option>
            <option value="es">西班牙文</option>
            <option value="ru">俄文</option>
            <option value="it">意大利文</option>
            <option value="pt">葡萄牙文</option>
          </select>
        </label>
        <label>音画静态偏移（ms）
          <input v-model.number="avOffsetMs" type="number" />
        </label>
        <label class="row">
          <input v-model="ocr.autoFullFrame" type="checkbox" />
          没框选区时也自动整屏识别（费额度，默认关）
        </label>
        <label class="row">
          <input v-model="ocr.retryVariants" type="checkbox" />
          识别不准时自动换二值化图再试一次（能纠正「こ」被认成「3」这类，默认开）
        </label>
        <label class="row">
          <input v-model="ocr.vertical" type="checkbox" true-value="auto" false-value="off" />
          竖排日文自动旋转识别（窄高选区按「右→左」拼句，默认开）
        </label>
        <label class="row">
          <input v-model="ocr.showRegion" type="checkbox" @change="applyRegionVisible" />
          在主界面画出选区框（关掉只是不显示，识别区域仍然有效）
        </label>
      </div>
      <p class="hint">系统已安装语言包：{{ langs.join(" / ") || "检测失败" }}</p>

      <h4 class="sub">
        OCR 语言包
        <HelpTip
          text="Windows 的识别语言是系统的「可选功能」：没装的语言点「下载安装」，系统会弹一次管理员确认，装完刷新就能选。"
          :width="320"
        />
      </h4>
      <table class="packs">
        <tr v-for="p in langPacks" :key="p.tag">
          <td>{{ p.label }}</td>
          <td class="st" :class="{ on: p.installed }">{{ p.installed ? "已安装" : "未安装" }}</td>
          <td>
            <button v-if="!p.installed" class="mini" :disabled="installing.size > 0" @click="installPack(p.tag)">
              {{ installing.has(p.tag) ? "安装中…" : "下载安装" }}
            </button>
          </td>
        </tr>
      </table>
      <p class="hint">
        <button class="mini" @click="refreshPacks">刷新语言包状态</button>
        <button class="mini" @click="showPackLog(ocr.lang)">查看安装结果/日志</button>
        <button class="mini" @click="openWindowsLang">打开 Windows 语言设置</button>
        <span v-if="packMsg" class="msg">{{ packMsg }}</span>
      </p>
    </section>

    <section>
      <h3>
        外观
        <HelpTip
          text="主题只有深色/浅色两套底座；更多主题（含自定义主题）在左侧「扩展」→ 主题里换。\n穿透时鼠标点不到字幕窗——把鼠标移到字幕窗最上面那条工具栏，它会自动浮出来；拖工具栏左边的 ⠿ 可以移动。"
          :width="340"
        />
      </h3>
      <div class="grid">
        <label>主题
          <select v-model="ui.theme" @change="applyTheme">
            <option value="dark">深色（默认）</option>
            <option value="light">浅色</option>
          </select>
        </label>
        <label>字幕窗鼠标穿透
          <select v-model="overlay.passThrough" @change="applyOverlayLive">
            <option :value="true">穿透（不挡游戏操作，推荐）</option>
            <option :value="false">可操作（能拖动、划过字幕查词）</option>
          </select>
        </label>
        <label>字幕显示原文
          <select v-model="overlay.showSource" @change="applyOverlayLive">
            <option :value="true">显示（原文+中文，方便划选查词）</option>
            <option :value="false">隐藏（只看中文）</option>
          </select>
        </label>
        <label>字幕字号
          <input v-model.number="overlay.fontSize" type="number" min="12" max="48" @change="applyOverlayLive" />
        </label>
        <label>字幕底色不透明度（0~1）
          <input v-model.number="overlay.opacity" type="number" min="0" max="1" step="0.05" @change="applyOverlayLive" />
        </label>
        <label>字幕底色
          <input v-model="overlay.bgColor" type="color" @change="applyOverlayLive" />
        </label>
      </div>
      <p>
        <button @click="openGlossary">在主界面右侧栏打开术语表</button>
        <button @click="openGlossaryWindow">在独立窗口打开（适合成批整理）</button>
      </p>
    </section>

    <section>
      <h3>
        存储位置
        <HelpTip
          text="截图与录制目录立即生效；台词数据换目录时会把已有记录一起搬过去。选到不可写的磁盘会直接拒绝。"
          :width="320"
        />
      </h3>
      <div class="path-row" v-for="row in storageRows" :key="row.kind">
        <span class="path-label">{{ row.label }}</span>
        <input class="path-input" :value="storagePaths[row.kind]" readonly :title="storagePaths[row.kind]" />
        <button @click="chooseDir(row.kind)">更改</button>
        <button @click="openDir(row.kind)">打开</button>
        <button @click="resetDir(row.kind)">默认</button>
      </div>
      <p v-if="storageMsg" class="warn">{{ storageMsg }}</p>
    </section>

    <section>
      <h3>
        热键
        <HelpTip
          text="写法：Ctrl+Alt+S；也可以写 Ctrl+Shift+F2。保存后立即生效，留空表示禁用。\n同一组合键不能绑定到两个功能。"
          :width="320"
        />
      </h3>
      <div class="hotkeys">
        <label v-for="(label, action) in hotkeyLabels" :key="action">
          {{ label }}
          <input v-model="hotkeys[action]" :class="{ invalid: invalid[action] }" @blur="validate(action)" />
          <span v-if="invalid[action]" class="error">{{ invalid[action] }}</span>
        </label>
      </div>
    </section>

    <section>
      <h3>预检</h3>
      <div class="row">
        <button @click="runCheck">运行预检</button>
        <button class="primary" @click="save">保存设置</button>
        <span v-if="saved" class="ok">已保存</span>
        <span v-if="saveError" class="bad">{{ saveError }}</span>
      </div>
      <ul class="checks">
        <li v-for="c in checks" :key="c.id" :class="c.level">{{ c.message }}</li>
      </ul>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import HelpTip from "../components/HelpTip.vue";

const hotkeyLabels = {
  screenshotCg: "截图 CG",
  ocrSnapshot: "OCR 快照",
  historyToggle: "回看台词",
  overlayToggle: "开关字幕窗",
  openHistory: "打开台词历史",
  forceTranslate: "强制翻译本条",
  translatorPassThrough: "翻译器穿透开关",
  overlayDict: "字幕窗查词",
  openGlossary: "打开术语表",
  translatorToggle: "开关翻译器小窗",
};

const translate = reactive({
  pool: ["youdao", "transmart", "caiyun", "mymemory", "bilibili"],
  provider: "youdao",
  targetLang: "zh",
  sourceLang: "ja",
  mymemoryEmail: "",
  deeplApiKey: "",
  googleApiKey: "",
  openaiApiKey: "",
  openaiModel: "gpt-4o-mini",
  deepseekApiKey: "",
  deepseekModel: "deepseek-chat",
  deepseekBaseUrl: "",
  doubaoApiKey: "",
  doubaoModel: "doubao-seed-translation",
  doubaoBaseUrl: "",
  localBaseUrl: "http://127.0.0.1:11434/v1",
  localModel: "qwen2.5:7b",
  libreUrl: "https://libretranslate.com",
  libreApiKey: "",
});
const testState = reactive({ running: false, result: null, error: "" });
const pretrans = reactive({ total: 0, file: "", threshold: 100, autoRecord: true, filterNewlines: true, auto: true });
const pretransMsg = ref("");

async function refreshPretrans() {
  try {
    const st = await window.studio.pretransStats();
    pretrans.total = st.total || 0;
    pretrans.file = st.file || "";
    pretransMsg.value = "";
  } catch (err) {
    pretransMsg.value = `预翻译统计读取失败：${err.message || err}`;
  }
}

async function importPretrans() {
  pretransMsg.value = "";
  try {
    const r = await window.studio.pretransImport();
    if (!r || r.canceled) return;
    if (!r.ok) {
      pretransMsg.value = `导入失败：${r.error || r.reason}`;
      return;
    }
    pretransMsg.value = `导入完成：新增 ${r.added} 条、更新 ${r.updated} 条、跳过 ${r.skipped} 条，现在共 ${r.total} 条`;
    await refreshPretrans();
  } catch (err) {
    pretransMsg.value = `导入失败：${err.message}`;
  }
}

async function exportPretrans() {
  pretransMsg.value = "";
  try {
    const r = await window.studio.pretransExport();
    if (!r || r.canceled) return;
    pretransMsg.value = r.ok ? `已导出 ${r.total} 条到 ${r.file}` : `导出失败：${r.error || r.reason}`;
  } catch (err) {
    pretransMsg.value = `导出失败：${err.message}`;
  }
}

async function clearPretrans() {
  if (pretransClearing.value) return;
  if (!window.confirm(`确定清空全部 ${pretrans.total} 条预翻译？`)) return;
  pretransClearing.value = true;
  try {
    const r = await window.studio.pretransClear();
    pretransMsg.value = `已清空 ${r.removed || 0} 条`;
    await refreshPretrans();
  } catch (err) {
    pretransMsg.value = `清空失败：${err.message}`;
  } finally {
    pretransClearing.value = false;
  }
}

async function savePretrans() {
  try {
    const res = await window.studio.pretransSet({
      threshold: Number.isFinite(Number(pretrans.threshold))
        ? Math.max(0, Math.min(100, Number(pretrans.threshold)))
        : 100,
      autoRecord: Boolean(pretrans.autoRecord),
      filterNewlines: Boolean(pretrans.filterNewlines),
      auto: Boolean(pretrans.auto),
    });
    if (res && res.ok === false) throw new Error(res.reason || "pre-trans save failed");
    if (res && res.threshold != null) pretrans.threshold = res.threshold;
    return true;
  } catch (err) {
    saveError.value = `预翻译设置保存失败：${err.message || err}`;
    return false;
  }
}

async function testTranslate() {
  testState.running = true;
  testState.result = null;
  testState.error = "";
  try {
    const r = await window.studio.testTranslate({
      text: "こんにちは、世界。今日はいい天気ですね。",
      cfg: plain(translate),
    });
    testState.result = r;
  } catch (err) {
    testState.error = err.message || String(err);
  } finally {
    testState.running = false;
  }
}
const ocr = reactive({ lang: "ja", autoFullFrame: false, retryVariants: true, showRegion: true, vertical: "auto" });
const overlay = reactive({ passThrough: true, showSource: true, fontSize: 18, opacity: 0.62, bgColor: "#000000" });
const projector = reactive({ mode: "window" });
const projectorOpen = ref(false);
const translator = reactive({
  passThrough: false,
  alwaysOnTop: true,
  fontSize: 20,
  opacity: 0.92,
  textColor: "#ffffff",
  layout: "bar",
});
const translatorOpen = ref(false);
const ui = reactive({ theme: "dark" });
const hotkeys = reactive({});
const avOffsetMs = ref(0);
const langs = ref([]);
const langPacks = ref([]);
const installing = ref(new Set());
const packMsg = ref("");

async function refreshPacks() {
  try {
    const res = await window.studio.ocrLangPacks();
    langPacks.value = (res && res.packs) || [];
    langs.value = (res && res.installed) || [];
    packMsg.value = "";
  } catch (err) {
    packMsg.value = `读取失败：${err.message}`;
  }
}

async function installPack(tag) {
  installing.value.add(tag);
  installing.value = new Set(installing.value);
  packMsg.value = "正在请求管理员权限：如果弹出 UAC 窗口请点「是」，装完会在管理员窗口里显示结果…";
  try {
    const res = await window.studio.ocrLangInstall(tag);
    if (!res || !res.ok) {
      packMsg.value = res?.hint || `安装失败：${(res && res.reason) || "未知原因"}`;
    } else {
      packMsg.value = "已启动安装（管理员窗口里可以看到进度）。装好后点「刷新状态」；没弹窗的话，用管理员身份重新打开本软件再试。";
    }
  } catch (err) {
    packMsg.value = `安装失败：${err.message}`;
  } finally {
    installing.value.delete(tag);
  installing.value = new Set(installing.value);
  }
}

async function showPackLog(tag) {
  try {
    const res = await window.studio.ocrLangLog?.(tag);
    if (res?.ok && res.text) packMsg.value = res.text.trim().slice(-600);
    else packMsg.value = "还没有安装日志：可能是提权被系统拦截，或压根没启动安装程序。";
  } catch (err) {
    packMsg.value = `读取日志失败：${err.message}`;
  }
}

async function openWindowsLang() {
  try {
    const res = await window.studio.openUrl?.("ms-settings:regionlanguage");
    if (res && res.ok === false) packMsg.value = "打不开系统设置，请在开始菜单里搜索「语言设置」。";
  } catch {
    packMsg.value = "打不开系统设置，请在开始菜单里搜索「语言设置」。";
  }
}
const checks = ref([]);
const invalid = reactive({});
const saved = ref(false);
const saving = ref(false);
const pretransClearing = ref(false);
const saveError = ref("");

const storageRows = [
  { kind: "screenshotDir", label: "截图 CG" },
  { kind: "recordDir", label: "录制片段" },
  { kind: "dataDir", label: "台词数据" },
];
const storagePaths = reactive({ screenshotDir: "", recordDir: "", dataDir: "" });
const storageMsg = ref("");

async function loadPaths() {
  try {
    const res = await window.studio.storagePaths();
    Object.assign(storagePaths, res.paths || {});
  } catch (err) {
    storageMsg.value = `读取路径失败：${err.message}`;
  }
}

async function chooseDir(kind) {
  storageMsg.value = "";
  try {
    const res = await window.studio.storageChoose(kind);
    if (res && res.ok) {
      Object.assign(storagePaths, res.paths || {});
      storageMsg.value = "已更新";
      setTimeout(() => (storageMsg.value = ""), 1500);
    } else if (res && res.reason && res.reason !== "canceled") {
      storageMsg.value = res.reason === "not-writable" ? "该目录不可写，请换一个" : `失败：${res.reason}`;
    }
  } catch (err) {
    storageMsg.value = `选择目录失败：${err.message}`;
  }
}

async function openDir(kind) {
  try {
    const res = await window.studio.storageOpen(kind);
    if (!res || !res.ok) storageMsg.value = `打开失败：${(res && res.reason) || "未知原因"}`;
  } catch (err) {
    storageMsg.value = `打开失败：${err.message || err}`;
  }
}

async function resetDir(kind) {
  try {
    const res = await window.studio.storageReset(kind);
    if (res && res.ok) {
      Object.assign(storagePaths, res.paths || {});
      storageMsg.value = "已恢复默认";
      setTimeout(() => (storageMsg.value = ""), 1500);
    } else {
      storageMsg.value = `恢复默认失败：${(res && res.reason) || "未知原因"}`;
    }
  } catch (err) {
    storageMsg.value = `恢复默认失败：${err.message || err}`;
  }
}

let offSettingsEnter = null;

async function load() {
  let cfg = null;
  try {
    cfg = await window.studio.getSettings("default");
  } catch (err) {
    saveError.value = `读取设置失败：${err.message}`;
    cfg = {};
  }
  Object.assign(translate, cfg.translate || {});
  Object.assign(ocr, cfg.ocr || {});
  Object.assign(overlay, cfg.overlay || {});
  Object.assign(projector, cfg.projector || {});
  Object.assign(translator, cfg.translator || {});
  Object.assign(ui, cfg.ui || {});
  previewTheme();
  Object.assign(hotkeys, cfg.hotkeys || {});
  avOffsetMs.value = cfg.avOffsetMs || 0;
  const pt = (cfg.translate || {}).pretrans || {};
  pretrans.threshold = pt.threshold ?? 100;
  pretrans.autoRecord = pt.autoRecord !== false;
  pretrans.filterNewlines = (cfg.translate || {}).filterNewlines !== false;
  pretrans.auto = (cfg.translate || {}).auto !== false;
  await refreshPretrans();
  await refreshPacks();
  await loadPaths();
  await refreshProjector();
  await refreshTranslator();
}

async function openGlossary() {
  try {
    await window.studio.openGlossary();
  } catch (err) {
    saveError.value = `打开术语表失败：${err.message || err}`;
  }
}

async function openGlossaryWindow() {
  try {
    await window.studio.openGlossaryWindow?.();
  } catch (err) {
    saveError.value = `打开术语表窗口失败：${err.message}`;
  }
}


async function refreshProjector() {
  try {
    const st = await window.studio.projectorStatus();
    projectorOpen.value = Boolean(st && st.open);
    if (st && st.mode) projector.mode = st.mode;
  } catch {
    projectorOpen.value = false;
  }
}

async function applyProjectorMode() {
  await window.studio.projectorSetMode(projector.mode).catch(() => {});
}

async function toggleProjector() {
  try {
    if (projectorOpen.value) await window.studio.projectorClose();
    else await window.studio.projectorOpen({});
  } catch {
  }
  await refreshProjector();
}


async function refreshTranslator() {
  try {
    const st = await window.studio.translatorStatus?.();
    if (!st) return;
    translatorOpen.value = Boolean(st.open);
    translator.alwaysOnTop = st.alwaysOnTop !== false;
    translator.fontSize = st.fontSize || 20;
    translator.opacity = st.opacity || 0.92;
    translator.passThrough = Boolean(st.passThrough);
    if (st.layout) translator.layout = st.layout;
    if (typeof st.textColor === "string") translator.textColor = st.textColor;
  } catch {
    translatorOpen.value = false;
  }
}

async function applyRegionVisible() {
  await window.studio.setOcrRegionVisible?.(Boolean(ocr.showRegion)).catch(() => {});
}

async function applyTranslatorPassThrough() {
  await window.studio.translatorSetPassThrough?.(Boolean(translator.passThrough)).catch(() => {});
}

async function applyTranslatorTop() {
  await window.studio.translatorSetTop(Boolean(translator.alwaysOnTop)).catch(() => {});
}

async function applyTranslatorStyle() {
  try {
    const st = await window.studio.translatorStyle({
      fontSize: Number(translator.fontSize),
      opacity: Number(translator.opacity),
      textColor: translator.textColor,
      layout: translator.layout,
    });
    if (st && st.fontSize != null) translator.fontSize = st.fontSize;
    if (st && st.opacity != null) translator.opacity = st.opacity;
    if (st && st.textColor) translator.textColor = st.textColor;
    if (st && st.layout) translator.layout = st.layout;
  } catch (err) {
    saveError.value = `翻译器小窗设置失败：${err.message || err}`;
  }
}

async function resetTranslatorLook() {
  translator.opacity = 0.92;
  translator.textColor = "#ffffff";
  translator.fontSize = 20;
  await applyTranslatorStyle();
}

async function toggleTranslator() {
  try {
    if (translatorOpen.value) await window.studio.translatorClose();
    else await window.studio.translatorOpen();
  } catch {
  }
  await refreshTranslator();
}

const THEMES = ["dark", "light"];

const POOL_CHOICES = [
  { id: "youdao", label: "有道（质量好，1 秒 1 次）" },
  { id: "transmart", label: "腾讯交互（快，多语言）" },
  { id: "caiyun", label: "彩云（限流严格）" },
  { id: "mymemory", label: "MyMemory（兜底）" },
  { id: "bilibili", label: "B站翻译（免费，翻译专用模型）" },
];

function togglePool(id, next) {
  const list = Array.isArray(translate.pool) ? translate.pool.slice() : [];
  const idx = list.indexOf(id);
  if (next && idx < 0) list.push(id);
  if (!next && idx >= 0) list.splice(idx, 1);
  if (!list.length) {
    translate.pool = [id];
    return;
  }
  translate.pool = list;
}

const CHANNEL_TIPS = {
  pool:
    "自动在「有道 / 腾讯交互 / 彩云 / MyMemory / B站」之间轮换：哪条通道空闲就用哪条，某条被限流就立刻换下一条。\n单句通常 150–400ms，比固定用一条通道快很多，也不容易被限流卡住。\n所有通道都失败时才会报错。",
  youdao:
    "有道智云免费接口，无需 Key；译成简体中文时质量比 MyMemory 好。\n频率限制约 1 秒一次，连续字幕会排队等——想快就用上面的「免费轮换」。\n只支持译成简体中文——目标语言选英文/日文/韩文等会自动改用 MyMemory。",
  transmart:
    "腾讯交互翻译网页端接口，无需 Key；实测 150–350ms，速度接近有道，且支持译成英文/日文等。\n偶尔会被限流，撞上会自动冷却。",
  caiyun: "彩云小译网页 demo token：质量不错，但限流很严（连发几次就 403），只适合低频使用。",
  mymemory:
    "免费公共接口：不填邮箱约 1000 词/天，填了约 1 万词/天。\n超限返回 429，不会产出假译文；质量一般、速度偏慢（0.6–1.3s）。",
  bilibili:
    "B站翻译公共接口，无需 Key，走翻译专用模型 Index-Translate，中文语感较好。\n偶发限流时会短暂冷却，建议配合「免费轮换」使用。",
  googlefree: "走 translate.googleapis.com 网页端接口，无需 Key；国内网络通常无法直连。",
  libre: "可自建实例，也可填公共实例；公共实例现在多数需要 API Key。",
  deepl: "DeepL API（Free 或 Pro）：需要填 Key，质量最好的一档。",
  google: "Google Cloud Translation：需要 API Key，按量计费。",
  openai: "OpenAI 兼容接口：填 Key 和模型名，可接第三方中转。",
  deepseek:
    "DeepSeek：OpenAI 兼容接口，价格很低，中文质量好。\n默认模型 deepseek-chat；也可填自己的中转地址。",
  doubao:
    "豆包 / 火山方舟：OpenAI 兼容接口，需要 API Key。\n模型可填 doubao-seed-translation（翻译专用），或控制台创建的推理接入点 ep-xxxxxxxx。",
  local: "本地模型（Ollama 等）：填服务地址和模型名，不联网、不消耗额度。",
};
const channelTip = computed(() => CHANNEL_TIPS[translate.provider] || "");
const translateTip = computed(() =>
  ["换通道后旧译文会失效，不用手动清缓存。", channelTip.value].filter(Boolean).join("\n\n")
);

function previewTheme() {
  const next = THEMES.includes(ui.theme) ? ui.theme : "dark";
  document.documentElement.dataset.theme = next;
  document.documentElement.style.colorScheme = next === "light" ? "light" : "dark";
}

function applyTheme() {
  const next = THEMES.includes(ui.theme) ? ui.theme : "dark";
  ui.theme = next;
  ui.customTheme = "";
  previewTheme();
  window.studio.setSettings({ groupKey: "default", patch: { ui: { theme: next, customTheme: "" } } }).catch(() => {});
  document.getElementById("mgs-custom-theme")?.remove();
}

async function validate(action) {
  const value = String(hotkeys[action] || "").trim();
  delete invalid[action];
  if (!value) return;
  try {
    const res = await window.studio.validateHotkey(value);
    if (!res || !res.ok) invalid[action] = (res && res.message) || "格式不正确";
    else hotkeys[action] = res.accelerator;
  } catch {
    invalid[action] = "校验失败";
  }
}

async function applyOverlayLive() {
  const clamp = (v, min, max, fallback) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  overlay.fontSize = clamp(overlay.fontSize, 12, 48, 20);
  overlay.opacity = clamp(overlay.opacity, 0, 1, 0.62);
  await window.studio
    .setSettings({
      groupKey: "default",
      patch: {
        overlay: {
          fontSize: overlay.fontSize,
          opacity: overlay.opacity,
          bgColor: overlay.bgColor || "#000000",
          showSource: overlay.showSource !== false,
          passThrough: overlay.passThrough !== false,
        },
      },
    })
    .catch(() => {});
  await window.studio.overlaySetPassThrough(overlay.passThrough !== false).catch(() => {});
  await window.studio
    .overlaySetStyle({
      fontSize: overlay.fontSize,
      opacity: overlay.opacity,
      bgColor: overlay.bgColor || "#000000",
      showSource: overlay.showSource !== false,
    })
    .catch(() => {});
}

const plain = (value) => JSON.parse(JSON.stringify(value ?? null));

async function save() {
  for (const action of Object.keys(hotkeyLabels)) await validate(action);

  const seen = new Map();
  for (const [action, value] of Object.entries(hotkeys)) {
    const key = String(value || "").trim().toLowerCase();
    if (!key) continue;
    if (seen.has(key)) {
      invalid[action] = `和「${hotkeyLabels[seen.get(key)] || seen.get(key)}」重复`;
      invalid[seen.get(key)] = `和「${hotkeyLabels[action] || action}」重复`;
    } else {
      seen.set(key, action);
    }
  }
  if (Object.keys(invalid).length > 0) {
    saveError.value = "有设置没通过校验，已在对应项下面标出";
    return;
  }
  saveError.value = "";
  if (saving.value) return;
  saving.value = true;
  try {
    await window.studio.setSettings({
      groupKey: "default",
      patch: {
        translate: plain(translate),
        ocr: plain(ocr),
        ui: { theme: ui.theme, customTheme: ui.customTheme || "" },
        hotkeys: plain(hotkeys),
        avOffsetMs: Number(avOffsetMs.value) || 0,
      },
    });

    const preOk = await savePretrans();
    if (!preOk) throw new Error(saveError.value || "预翻译设置未保存");

    saved.value = true;
    setTimeout(() => (saved.value = false), 1500);
  } catch (err) {
    saveError.value = `保存失败：${err.message}`;
  } finally {
    saving.value = false;
  }
}

async function runCheck() {
  try {
    const result = await window.studio.runPreflight();
    checks.value = (result && result.checks) || [];
  } catch (err) {
    checks.value = [{ id: "error", level: "error", message: `预检失败：${err.message}` }];
  }
}

onMounted(() => {
  load();
  const onEnter = () => load();
  window.addEventListener("mgs:settings-enter", onEnter);
  offSettingsEnter = () => window.removeEventListener("mgs:settings-enter", onEnter);
});

onBeforeUnmount(() => {
  offSettingsEnter?.();
});

</script>

<style scoped>
.settings {
  padding: 16px;
  display: grid;
  gap: 16px;
  overflow-y: auto;
  height: 100%;
}
section {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 14px;
  background: var(--bg-1);
}
h3 {
  margin: 0 0 12px;
  font-size: 14px;
  color: var(--text);
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px;
}
label {
  display: grid;
  gap: 6px;
  font-size: 13px;
  color: var(--muted);
  margin-bottom: 10px;
}
.hotkeys {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 10px;
}
.invalid {
  border-color: var(--danger);
}
.error {
  color: var(--danger);
  font-size: 12px;
}
.row {
  display: flex;
  gap: 8px;
  align-items: center;
}
.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.ok {
  color: var(--ok);
  font-size: 13px;
}
.hint {
  color: var(--dim);
  font-size: 12px;
  margin: 6px 0 0;
  line-height: 1.6;
}
.pool-pick {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin: 10px 0 2px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--bg-2);
}
.pool-ttl {
  font-size: 12px;
  color: var(--muted);
}
.pool-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text);
}
.pool-item input {
  accent-color: var(--accent);
}
.pool-hint {
  font-size: 11px;
  color: var(--dim);
}
.test-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-top: 10px;
}
.test-out {
  font-size: 12px;
  color: var(--ok);
  line-height: 1.5;
  word-break: break-word;
}
.test-out.bad {
  color: var(--danger);
}
.row2 {
  display: flex;
  flex-wrap: wrap;
  gap: 14px 22px;
  margin-top: 12px;
  align-items: flex-end;
}
.row2 label {
  min-width: 240px;
}
.row2 input[type="range"] {
  width: 100%;
}
.row2 .val {
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.check {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--muted);
}
.check input {
  width: auto;
  margin: 0;
}
.warn {
  color: var(--warn);
  font-size: 12px;
  margin: 8px 0 0;
}
.path-row {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-bottom: 8px;
}
.path-label {
  width: 84px;
  flex: none;
  font-size: 13px;
  color: var(--muted);
}
.path-input {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  color: var(--text);
}
.checks {
  list-style: none;
  padding: 0;
  margin: 12px 0 0;
  font-size: 13px;
  line-height: 1.9;
}
.checks .ok {
  color: var(--ok);
}
.checks .warn {
  color: var(--warn);
}
.checks .error {
  color: var(--danger);
}
h4.sub {
  margin: 18px 0 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}
.packs {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
  margin: 6px 0 8px;
}
.packs td {
  padding: 5px 6px;
  border-bottom: 1px solid var(--line);
  color: var(--muted);
}
.packs td.st {
  width: 80px;
  color: var(--dim);
}
.packs td.st.on {
  color: var(--ok);
}
.packs td:last-child {
  width: 96px;
  text-align: right;
}
button.mini {
  padding: 3px 10px;
  font-size: 12px;
  border-radius: 6px;
  border: 1px solid var(--line);
  background: var(--bg-2);
  color: var(--text);
}
button.mini:hover {
  border-color: var(--accent);
  color: var(--accent);
}
button.mini:disabled {
  opacity: 0.5;
}
.msg {
  margin-left: 8px;
  color: var(--muted);
  font-size: 12px;
}

</style>