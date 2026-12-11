/**
 * Bidirectional Parameter Modulation Matrix.
 * Links any Face / Head / Body tracking channel to any Oscilloscope slider parameter,
 * computes smooth runtime modulated values without mutating user base slider positions,
 * and persists mappings cleanly in localStorage & presets.
 */

import { resolveTrackingChannel } from './faceBodyTracker.js';

export const MOD_STORAGE_KEY = 'oscilloscope_art_mod_links_v1';

export class ParamModulator {
  constructor(storage = typeof window !== 'undefined' ? window.localStorage : null) {
    this.storage = storage;
    // Map: paramKey -> { channelId, amount (-1..1), invert (boolean) }
    this.links = this.load();
    this.smoothedChannels = {};
  }

  load() {
    if (!this.storage) return {};
    try {
      const raw = this.storage.getItem(MOD_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  persist() {
    if (!this.storage) return;
    try {
      this.storage.setItem(MOD_STORAGE_KEY, JSON.stringify(this.links));
    } catch {
      // Ignore storage quota issues
    }
  }

  assignLink(paramKey, channelId, { amount = 0.75, sensitivity = 1.0, smooth = 0.0, invert = false, enabled = true } = {}) {
    if (!paramKey) return null;
    if (!channelId) {
      return this.clearLink(paramKey);
    }
    const clampedAmount = Math.max(-1.5, Math.min(1.5, Number(amount) || 0.75));
    const clampedSens = Math.max(0.1, Math.min(4.0, Number(sensitivity ?? 1.0) || 1.0));
    const clampedSmooth = Math.max(0.0, Math.min(0.95, Number(smooth ?? 0.0) || 0.0));
    this.links[paramKey] = {
      channelId: String(channelId),
      amount: clampedAmount,
      sensitivity: clampedSens,
      smooth: clampedSmooth,
      invert: Boolean(invert),
      enabled: enabled !== false
    };
    this.persist();
    return this.links[paramKey];
  }

  setLinkEnabled(paramKey, enabled) {
    const cfg = this.links[paramKey];
    if (!cfg) return false;
    cfg.enabled = Boolean(enabled);
    this.persist();
    return cfg.enabled;
  }

  setChannelEnabled(channelId, enabled) {
    let changed = false;
    for (const cfg of Object.values(this.links)) {
      if (cfg && cfg.channelId === channelId) {
        cfg.enabled = Boolean(enabled);
        changed = true;
      }
    }
    if (changed) this.persist();
    return changed;
  }

  clearLink(paramKey) {
    if (paramKey in this.links) {
      delete this.links[paramKey];
      this.persist();
      return true;
    }
    return false;
  }

  clearAll() {
    this.links = {};
    this.persist();
  }

  getLink(paramKey) {
    return this.links[paramKey] || null;
  }

  getLinksForChannel(channelId) {
    return Object.entries(this.links)
      .filter(([, cfg]) => cfg && cfg.channelId === channelId)
      .map(([paramKey, cfg]) => ({ paramKey, ...cfg }));
  }

  setLinksMap(nextLinks = {}) {
    this.links = JSON.parse(JSON.stringify(nextLinks || {}));
    this.persist();
  }

  exportLinksMap() {
    return JSON.parse(JSON.stringify(this.links));
  }

  /**
   * Produces a shallow modulated copy of `baseState` driven by live `signals` [0..1]
   * and slider range definitions `sliderBounds` (`{ [paramKey]: { min, max, integer } }`).
   */
  evaluateState(baseState, signals = {}, sliderBounds = {}, dtSec = 1 / 60) {
    const out = { ...baseState };
    for (const [paramKey, cfg] of Object.entries(this.links)) {
      if (!cfg || !cfg.channelId || cfg.enabled === false || !(paramKey in baseState)) continue;
      const bounds = sliderBounds[paramKey];
      if (!bounds) continue;
      const ch = resolveTrackingChannel(cfg.channelId);
      const rawSig = Math.max(0, Math.min(1, Number(signals[cfg.channelId] ?? (ch?.bipolar ? 0.5 : 0))));
      const sens = Math.max(0.1, Math.min(4.0, Number(cfg.sensitivity ?? 1.0)));
      const smooth = Math.max(0.0, Math.min(0.95, Number(cfg.smooth ?? 0.0)));
      const span = bounds.max - bounds.min;

      let targetSig;
      if (ch?.bipolar) {
        const signed = Math.max(-1, Math.min(1, (rawSig - 0.5) * 2.0 * sens));
        targetSig = cfg.invert ? -signed : signed;
      } else {
        const scaled = Math.max(0, Math.min(1, rawSig * sens));
        targetSig = cfg.invert ? 1 - scaled : scaled;
      }

      let effectiveSig = targetSig;
      if (smooth > 0.005) {
        const cutoffHz = Math.max(0.5, 24.0 * (1.0 - smooth));
        const alpha = Math.min(1, 1 - Math.exp(-cutoffHz * Math.max(0.001, dtSec)));
        const prev = paramKey in this.smoothedChannels ? this.smoothedChannels[paramKey] : targetSig;
        effectiveSig = prev + (targetSig - prev) * alpha;
      }
      this.smoothedChannels[paramKey] = effectiveSig;

      let val = ch?.bipolar
        ? Number(baseState[paramKey]) + effectiveSig * cfg.amount * span * 0.5
        : Number(baseState[paramKey]) + effectiveSig * cfg.amount * span;
      val = Math.max(bounds.min, Math.min(bounds.max, val));
      if (bounds.integer) val = Math.round(val);
      out[paramKey] = val;
    }
    return out;
  }
}
