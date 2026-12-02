
class OverlayChannel {
  constructor() {
    this.settings = {
      x: 0.1,
      y: 0.8,
      fontSize: 20,
      bgColor: "#000000",
      opacity: 0.6,
      showSource: true,
    };
    this.visible = true;
    this.current = null;
    this.listeners = [];
  }

  initWith(cfg = {}) {
    if (cfg && typeof cfg.visible === 'boolean') this.visible = cfg.visible;
    if (cfg && cfg.settings) Object.assign(this.settings, cfg.settings);
  }

  setSettings(patch) { Object.assign(this.settings, patch); this._emit(); }
  toggle() { this.visible = !this.visible; this._emit(); }

  push(translation) { this.current = translation; this._emit(); }
  subscribe(cb) { this.listeners.push(cb); cb(this.snapshot()); }

  snapshot() { return { visible: this.visible, settings: this.settings, current: this.current }; }
  _emit() { const s = this.snapshot(); this.listeners.forEach((cb) => cb(s)); }
}

module.exports = { OverlayChannel };
