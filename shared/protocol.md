
# 进程间通信协议（IPC）

主进程 ↔ 渲染进程通道清单；preload 通过 `contextBridge` 暴露白名单 API。

## 捕获 `capture`

| 通道 | 方向 | 说明 |
| --- | --- | --- |
| `capture:list-sources` | renderer → main | 枚举窗口 / UVC 设备 |
| `capture:start` | renderer → main | 按来源开始取流 |
| `capture:stop` | renderer → main | 停止取流 |
| `capture:frame` | main → renderer | 预览帧 / 状态推送 |
| `capture:status` | main → renderer | 状态机变更（ok/black/minimized/...） |

## OCR `ocr`

| 通道 | 方向 | 说明 |
| --- | --- | --- |
| `ocr:set-region` | renderer → main | 设置选区 |
| `ocr:snapshot` | renderer → main | 强制识别一帧 |
| `ocr:result` | main → renderer | 识别结果 + 质量标记 |
| `ocr:limits` | main → renderer | 当前触发频率 / CPU 状态 |

## 翻译 `translate`

| 通道 | 方向 | 说明 |
| --- | --- | --- |
| `translate:request` | renderer → main | 请求翻译（可强制低质条目） |
| `translate:result` | main → renderer | 译文 / 缓存 / 术语表命中 |
| `translate:glossary:list` | renderer → main | 读取术语表 |
| `translate:glossary:upsert` | renderer → main | 新增 / 更新术语 |

## 历史 `history`

| 通道 | 方向 | 说明 |
| --- | --- | --- |
| `history:query` | renderer → main | 按分组 / 关键词查询 |
| `history:export` | renderer → main | 导出文本 / JSON |
| `history:record` | main → renderer | 新台词入库推送 |

## 设置 `settings`

| 通道 | 方向 | 说明 |
| --- | --- | --- |
| `settings:get` | renderer → main | 读取当前分组配置 |
| `settings:set` | renderer → main | 写入配置（选区 / 热键 / 引擎 / 预处理参数） |
| `settings:preflight` | renderer → main | 触发预检（DPI / 权限 / 语言包 / 带宽 / HDCP） |
