
# OCR 引擎说明

## 覆盖语言

- 日文（`ja`）、繁中（`zh-Hant`）、简中（`zh-Hans`）。
- 引擎：Windows 平台优先 `Windows.Media.Ocr`（`windows-ocr.js`）；语言包在预检阶段检测缺失并提示安装。

## 难点与策略

| 难点 | 策略 |
| --- | --- |
| 描边小字 | 预处理放大 + 锐化 + 对比度拉伸；区域内只保留字幕带 |
| 竖排文本 | 竖排检测后旋转 / 切列识别，结果按阅读顺序拼回 |
| 自定义字体 / 艺术字 | 低质量结果进入质量评估，默认不入历史；可手动强制翻译 |
| 采集源噪点 | UVC 源走宽松去重阈值；降噪参数按源类型（window / uvc）分别加载 |

## 源差异

- **PC 窗口**：位图清晰、坐标稳定，预处理强度较低。
- **采集卡源**：可能存在压缩块效应、隔行闪烁、色彩溢色，预处理强度更高，去重更宽松以抵抗抖动带来的微小文本差异。

## 模块

- 调度：`main/assistant/ocr-engine.js`
- 预处理：`main/assistant/ocr-preprocess.js`
- 去重：`main/assistant/ocr-dedup.js`
- 质量：`main/assistant/ocr-quality.js`
- 限额：`main/assistant/ocr-limits.js`
