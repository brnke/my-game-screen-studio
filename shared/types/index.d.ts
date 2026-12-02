
// 跨进程类型约定（JSDoc / TS 风格，纯 JS 项目可直接参考）

/** @typedef {'window' | 'uvc'} SourceType */

/**
 * @typedef {Object} CaptureSource
 * @property {string} id
 * @property {SourceType} type
 * @property {string} title          // 窗口标题 / 设备名
 * @property {string} [deviceId]     // UVC 设备路径
 * @property {string} [windowHandle]  // 窗口句柄标识
 */

/**
 * @typedef {Object} StreamCaps
 * @property {number} width
 * @property {number} height
 * @property {number} fps
 * @property {string} format          // NV12 / YUY2 / MJPEG ...
 * @property {boolean} hdcpBlocked
 */

/**
 * @typedef {Object} OcrRegion
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} height
 * @property {boolean} followWindow   // window 源跟随窗口；uvc 静态选区
 */

/**
 * @typedef {Object} OcrQuality
 * @property {number} score           // 0~1
 * @property {string[]} flags         // low-contrast / noisy / vertical-text ...
 */

/**
 * @typedef {Object} OcrResult
 * @property {string} id
 * @property {SourceType} sourceType
 * @property {string} originalText
 * @property {OcrRegion} region
 * @property {OcrQuality} quality
 * @property {number} timestamp
 * @property {boolean} duplicated
 */

/**
 * @typedef {Object} TranslationResult
 * @property {string} originalText
 * @property {string} translatedText
 * @property {string} provider
 * @property {boolean} cacheHit
 * @property {boolean} glossaryHit
 * @property {number} timestamp
 */

/**
 * @typedef {Object} LineRecord
 * @property {string} id
 * @property {string} groupKey        // 按游戏 / 采集设备分组
 * @property {SourceType} sourceType
 * @property {number} timestamp
 * @property {string} originalText
 * @property {string} [translatedText]
 * @property {OcrQuality} quality
 * @property {boolean} manuallyKept
 */

/**
 * @typedef {Object} GlossaryEntry
 * @property {string} id
 * @property {string} groupKey
 * @property {string} source
 * @property {string} target
 * @property {string} [note]
 */

/** @typedef {'hook' | 'fallback'} HotkeyMode */
