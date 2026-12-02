"use strict";

function decodeDataUrl(dataUrl) {
  if (typeof dataUrl !== "string") return null;
  const match = /^data:image\/(png|jpeg);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  try {
    const buf = Buffer.from(match[2], "base64");
    return buf.length > 8 ? buf : null;
  } catch {
    return null;
  }
}

function toBuffer(value) {
  if (!value) return null;
  if (Buffer.isBuffer(value)) return value.length ? value : null;
  if (value instanceof ArrayBuffer) return value.byteLength ? Buffer.from(value) : null;
  if (ArrayBuffer.isView(value)) return value.byteLength ? Buffer.from(value.buffer, value.byteOffset, value.byteLength) : null;
  if (Array.isArray(value)) return value.length ? Buffer.from(value) : null;
  return null;
}

module.exports = { decodeDataUrl, toBuffer };
