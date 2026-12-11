/**
 * Web MIDI CC & Learn Controller for Live Hardware VJ Decks
 * Maps physical knobs/faders cleanly onto any oscilloscope parameter slider
 * and persists bindings in localStorage.
 */

export const MIDI_STORAGE_KEY = 'oscilloscope_art_midi_map_v1';

export function parseMidiMessage(data) {
  if (!data || data.length < 3) return null;
  const status = data[0] & 0xf0;
  const channel = (data[0] & 0x0f) + 1;
  const controller = data[1] & 0x7f;
  const rawValue = data[2] & 0x7f;

  if (status === 0xb0) {
    return {
      type: 'cc',
      channel,
      controller,
      key: `ch${channel}:cc${controller}`,
      normValue: rawValue / 127
    };
  }
  if (status === 0x90 && rawValue > 0) {
    return {
      type: 'note',
      channel,
      controller,
      key: `ch${channel}:note${controller}`,
      normValue: rawValue / 127
    };
  }
  return null;
}

export class MidiController {
  constructor(storage = typeof window !== 'undefined' ? window.localStorage : null) {
    this.storage = storage;
    this.mappings = this.load(); // midiKey -> { midiKey, paramKey, label }
    this.learning = false;
    this.pendingParam = null; // { paramKey, label }
    this.access = null;
    this.connectedInputs = [];
    this.supported = typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
    this.onParamChange = null;
    this.onLearnBound = null;
    this.onStatusChange = null;
  }

  load() {
    if (!this.storage) return {};
    try {
      const raw = this.storage.getItem(MIDI_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  persist() {
    if (!this.storage) return;
    try {
      this.storage.setItem(MIDI_STORAGE_KEY, JSON.stringify(this.mappings));
    } catch {
      // Ignore storage quota issues
    }
  }

  setLearning(enabled) {
    this.learning = Boolean(enabled);
    if (!this.learning) this.pendingParam = null;
    this.onStatusChange?.(this.getStatusSummary());
  }

  selectPendingParam(paramKey, label = '') {
    if (!this.learning || !paramKey) return false;
    this.pendingParam = { paramKey, label: label || paramKey };
    this.onStatusChange?.(this.getStatusSummary());
    return true;
  }

  assignMapping(midiKey, paramKey, label = '') {
    if (!midiKey || !paramKey) return;
    // Remove prior mapping to same paramKey so 1:1 MIDI learn stays crisp
    for (const [k, v] of Object.entries(this.mappings)) {
      if (v.paramKey === paramKey) delete this.mappings[k];
    }
    this.mappings[midiKey] = { midiKey, paramKey, label: label || paramKey };
    this.persist();
  }

  clearParamMapping(paramKey) {
    for (const [k, v] of Object.entries(this.mappings)) {
      if (v.paramKey === paramKey) delete this.mappings[k];
    }
    this.persist();
  }

  clearAll() {
    this.mappings = {};
    this.persist();
    this.onStatusChange?.(this.getStatusSummary());
  }

  getBindingForParam(paramKey) {
    for (const v of Object.values(this.mappings)) {
      if (v.paramKey === paramKey) return v;
    }
    return null;
  }

  handleMidiBytes(data) {
    const msg = parseMidiMessage(data);
    if (!msg) return null;

    if (this.learning && this.pendingParam) {
      this.assignMapping(msg.key, this.pendingParam.paramKey, this.pendingParam.label);
      const bound = { ...this.pendingParam, midiKey: msg.key };
      this.pendingParam = null;
      this.onLearnBound?.(bound);
      this.onStatusChange?.(this.getStatusSummary());
    }

    const mapping = this.mappings[msg.key];
    if (mapping) {
      this.onParamChange?.(mapping.paramKey, msg.normValue, msg.key);
    }
    return msg;
  }

  getStatusSummary() {
    return {
      supported: this.supported,
      devices: this.connectedInputs.length,
      bindings: Object.keys(this.mappings).length,
      learning: this.learning,
      pendingLabel: this.pendingParam?.label || ''
    };
  }

  async connect() {
    if (!this.supported) return false;
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
      const bindInputs = () => {
        this.connectedInputs = [];
        for (const input of this.access.inputs.values()) {
          input.onmidimessage = (ev) => this.handleMidiBytes(ev.data);
          this.connectedInputs.push(input.name || 'MIDI Input');
        }
        this.onStatusChange?.(this.getStatusSummary());
      };
      this.access.onstatechange = bindInputs;
      bindInputs();
      return true;
    } catch {
      return false;
    }
  }
}
