"use strict";


module.exports = (api) => {
  api.log("时间戳插件已激活", api.plugin.version);

  api.command({
    id: "insert-timestamp",
    title: "插入时间戳",
    description: "返回当前时间的 ISO 字符串（示例，改 run 就能做别的事）",
    run: () => ({ at: new Date().toISOString() }),
  });

  api.command({
    id: "count-clicks",
    title: "累计点击次数",
    run: () => {
      const next = Number(api.getSetting("clicks", 0)) + 1;
      api.setSetting("clicks", next);
      return { clicks: next };
    },
  });

};
