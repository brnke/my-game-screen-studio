
# 台词日志

## 存储结构

每条记录 `LineRecord`：

- `id`、`gameOrSource`（按游戏 / 采集设备分组）、`sourceType`（window / uvc）
- `timestamp`、`originalText`、`translatedText`、`quality`、`region`
- `glossaryHit`、`cacheHit` 等辅助标记

## 功能

- 按游戏 / 设备分组；时间轴浏览。
- 全文搜索原文 / 译文；复制单条；导出（文本 / JSON）。
- 热键唤出历史侧栏；低质识别结果默认不写入，可手动保留。

## 模块

- 存储与查询：`main/assistant/line-history.js`
- IPC：`main/ipc/history.js`
- 界面：`renderer/views/History.vue`
