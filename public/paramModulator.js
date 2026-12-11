/**
 * Bidirectional Parameter Modulation Matrix.
 * Links any Face / Head / Body tracking channel to any Oscilloscope slider parameter,
 * computes smooth runtime modulated values without mutating user base slider positions,
 * and persists mappings cleanly in localStorage & presets.
 */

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

  assignLink(paramKey, channelId, { amount = 0.75, invert = false } = {}) {
    if (!paramKey) return null;
    if (!channelId) {
      return this.clearLink(paramKey);
    }
    const clampedAmount = Math.max(-1.5, Math.min(1.5, Number(amount) || 0.75));
    this.links[paramKey] = {
      channelId: String(channelId),
      amount: clampedAmount,
      invert: Boolean(invert)
    };
    this.persist();
    return this.links[paramKey];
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
  evaluateState(baseState, signals = {}, sliderBounds = {}) {
    const out = { ...baseState };
    for (const [paramKey, cfg] of Object.entries(this.links)) {
      if (!cfg || !cfg.channelId || !(paramKey in baseState)) continue;
      const bounds = sliderBounds[paramKey];
      if (!bounds) continue;
      const rawSig = Math.max(0, Math.min(1, Number(signals[cfg.channelId]) || 0));
      const sig = cfg.invert ? 1 - rawSig : rawSig;
      const span = bounds.max - bounds.min;
      let val = Number(baseState[paramKey]) + sig * cfg.amount * span;
      val = Math.max(bounds.min, Math.min(bounds.max, val));
      if (bounds.integer) val = Math.round(val);
      out[paramKey] = val;
    }
    return out;
  }
}
