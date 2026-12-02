"use strict";



const { SOURCE_TYPE } = require("../../../shared/constants.js");

const BLACK_FRAMES_FOR_HDCP = 15;

class SourceManager {
  constructor() {
    this.current = null;
    this.state = "idle";
    this.startedAt = null;
    this.caps = null;
    this.health = { luma: null, diff: 0, blackFrames: 0, fps: 0, at: null };
  }

  start(source = {}) {
    if (!source || !source.id) throw new Error("缺少来源 id");

    this.stop();

    const type = source.type === SOURCE_TYPE.UVC ? SOURCE_TYPE.UVC : SOURCE_TYPE.WINDOW;
    this.current = { id: source.id, type, title: source.title || source.name || "" };
    this.caps = source.caps || null;
    this.state = "ok";
    this.startedAt = Date.now();

    return this.status();
  }

  stop() {
    this.current = null;
    this.state = "idle";
    this.startedAt = null;
    this.caps = null;
    this.health = { luma: null, diff: 0, blackFrames: 0, fps: 0, at: null };
    return this.status();
  }

  updateHealth(health = {}) {
    this.health = {
      luma: Number.isFinite(health.luma) ? health.luma : null,
      diff: Number.isFinite(health.diff) ? health.diff : 0,
      blackFrames: Number.isFinite(health.blackFrames) ? health.blackFrames : 0,
      fps: Number.isFinite(health.fps) ? health.fps : 0,
      at: Date.now(),
    };
  }

  status() {
    return {
      current: this.current,
      state: this.state,
      sourceType: this.current ? this.current.type : null,
      startedAt: this.startedAt,
      caps: this.caps,
      health: { ...this.health },
      hdcpSuspected: this.health.blackFrames >= BLACK_FRAMES_FOR_HDCP,
    };
  }
}

module.exports = { SourceManager, BLACK_FRAMES_FOR_HDCP };
