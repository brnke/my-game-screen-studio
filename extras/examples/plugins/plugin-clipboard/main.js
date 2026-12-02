module.exports = (api) => {
  const LIMIT = 24;

  function clean(raw) {
    return String(raw || "")
      .replace(/^[\s「」『』（）()、。,.!?！？…・~〜\-—]+/, "")
      .replace(/[\s「」『』（）()、。,.!?！？…・~〜\-—]+$/, "")
      .trim();
  }

  // 读剪贴板并去空：为空时提示并返回 { empty: true }
  function readClipboard(emptyHint) {
    const text = String(api.clipboard.read() || "").trim();
    if (!text) {
      api.notify(emptyHint || "剪贴板是空的，先复制一段文本");
      return { empty: true, text: "" };
    }
    return { empty: false, text };
  }

  api.command({
    id: "translate-clipboard",
    title: "翻译剪贴板",
    description: "把剪贴板里的文本翻译后写回剪贴板",
    run: async () => {
      const { empty, text } = readClipboard();
      if (empty) {
        return { ok: false, reason: "empty-clipboard" };
      }
      if (text.length > 400) {
        api.notify(`剪贴板内容太长（${text.length} 字），只翻前 400 字`);
      }
      const input = text.slice(0, 400);
      const res = await api.translate(input, { force: true });
      if (!res || !res.ok) {
        api.notify(`翻译失败：${(res && (res.hint || res.error)) || "未知原因"}`);
        return { ok: false, error: (res && res.error) || "translate-failed" };
      }
      api.clipboard.write(res.translatedText || "");
      api.notify(`已翻译（${res.provider || "?"}）：${res.translatedText}`);
      return { ok: true, provider: res.provider || "", text: res.translatedText || "" };
    },
  });

  api.command({
    id: "translate-clipboard-append",
    title: "翻译剪贴板并追加原文",
    description: "译文 + 换行 + 原文，一起写回剪贴板（方便贴到笔记里）",
    run: async () => {
      const { empty, text } = readClipboard();
      if (empty) {
        return { ok: false, reason: "empty-clipboard" };
      }
      const res = await api.translate(text.slice(0, 400), { force: true });
      if (!res || !res.ok) {
        api.notify(`翻译失败：${(res && (res.hint || res.error)) || "未知原因"}`);
        return { ok: false, error: (res && res.error) || "translate-failed" };
      }
      const out = `${res.translatedText}\n\n${text}`;
      api.clipboard.write(out);
      api.notify("已写回剪贴板（译文 + 原文）");
      return { ok: true, provider: res.provider || "" };
    },
  });

  api.command({
    id: "lookup-clipboard",
    title: "查剪贴板单词",
    description: "查剪贴板里的词：读音 + 词性 + 中文释义，并写回剪贴板",
    run: async () => {
      const word = clean(api.clipboard.read());
      if (!word) {
        api.notify("剪贴板是空的，先复制一个词");
        return { ok: false, reason: "empty-clipboard" };
      }
      if (word.length > LIMIT) {
        api.notify(`「${word.slice(0, 12)}…」太长（${word.length} 字），请只复制一个词`);
        return { ok: false, reason: "too-long" };
      }
      const res = await api.lookup(word, {});
      if (!res || !res.ok) {
        api.notify(`没查到：${(res && res.reason) || "unknown"}`);
        return { ok: false, reason: (res && res.reason) || "not-found" };
      }
      const pos = (res.pos || []).join("·");
      const mean = (res.meanings || []).slice(0, 3).join("；");
      const line = [res.word, res.reading ? `（${res.reading}）` : "", pos ? ` ${pos}` : "", mean ? `：${mean}` : ""]
        .filter(Boolean)
        .join("");
      api.clipboard.write(line);
      api.notify(line);
      return { ok: true, word: res.word, reading: res.reading || "", meanings: res.meanings || [], source: res.source || "" };
    },
  });

  api.command({
    id: "lookup-clipboard-sentence",
    title: "给剪贴板句子注音查词",
    description: "句子太长时逐词查太重，这里只取前 3 个片段提示；建议配合术语表使用",
    run: async () => {
      const text = String(api.clipboard.read() || "").trim();
      if (!text) {
        api.notify("剪贴板是空的");
        return { ok: false, reason: "empty-clipboard" };
      }
      const parts = text.split(/[\s、。,.!?！？]+/).filter((x) => x && x.length <= LIMIT).slice(0, 3);
      if (!parts.length) {
        api.notify("没有可查的短词（这句太长或没有分词）");
        return { ok: false, reason: "no-words" };
      }
      const lines = [];
      for (const part of parts) {
        const res = await api.lookup(part, {});
        if (res && res.ok) {
          lines.push(`${res.word}${res.reading ? `（${res.reading}）` : ""}：${(res.meanings || [])[0] || ""}`);
        } else {
          lines.push(`${part}：（没查到）`);
        }
      }
      api.clipboard.write(lines.join("\n"));
      api.notify(lines.join("\n"));
      return { ok: true, lines };
    },
  });

  api.log("剪贴板工具箱插件已激活");
};
