/**
 * Factory & User Preset Store for Oscilloscope Art Studio.
 * Includes curated factory presets covering Tektronix XY, Gnarly Point Clouds,
 * Rutt-Etra 3D Scans, VHS Sync Shred, and Monochrome Brutalist B&W.
 */

export const STORAGE_KEY = 'oscilloscope_art_presets_v1';
export const DEFAULT_PRESET_KEY = 'oscilloscope_art_default_preset_v1';

export const FACTORY_PRESETS = [
  {
    id: 'factory-tektronix-flower',
    name: 'Tektronix P31 Flower',
    hotkey: '1',
    settings: {
      targetId: 'sacred-flower',
      traceMode: 'edges',
      synthMode: 'waveshaper',
      waveX: 'sine',
      waveY: 'sine',
      phaseDeg: 90,
      ratioId: '3:2',
      fmAmount: 0.0,
      wavefold: 0.0,
      ringMod: 0.0,
      detune: 0.0,
      renderMode: 'beam',
      beamWidth: 2.5,
      pointSize: 5.5,
      pointOverlay: 0.0,
      persistence: 0.78,
      feedbackZoom: 0.0,
      bloomAmount: 1.05,
      intensity: 1.0,
      tracerMix: 0.85,
      tracerSpeed: 12.0,
      tracerTail: 0.22,
      audioWarp: 0.0,
      fmShred: 0.0,
      bitcrush: 0.0,
      hsyncTear: 0.0,
      magnetCurl: 0.0,
      symmetryFold: 1,
      xyBlend: 0.0,
      autoSpin3D: 0.0,
      tiltX: 0,
      tiltY: 0,
      tiltZ: 0,
      ruttDepth: 0.45,
      jitter: 0.0,
      rgbSplit: 0.12,
      grit: 0.16,
      scanlines: 0.22,
      curvature: 0.28,
      phosphorId: 'p31-green',
      coreColor: '#d9ffe6',
      glowColor: '#1aff7a',
      bgColor: '#03110a',
      monochrome: false,
      invertColors: false,
      gridStyle: 'tektronix',
      gridOpacity: 0.36
    }
  },
  {
    id: 'factory-gnarly-point-cloud',
    name: 'Gnarly Toxic Point Cloud',
    hotkey: '2',
    settings: {
      targetId: 'glitch-skull',
      traceMode: 'halftone',
      synthMode: 'fm-shred',
      ratioId: '7:5',
      fmAmount: 0.62,
      renderMode: 'points',
      pointSize: 5.2,
      pointShape: 'ring',
      persistence: 0.64,
      bloomAmount: 0.75,
      intensity: 0.85,
      audioWarp: 0.48,
      fmShred: 0.44,
      bitcrush: 0.22,
      hsyncTear: 0.24,
      magnetCurl: 0.32,
      symmetryFold: 1,
      xyBlend: 0.18,
      tiltX: 12,
      tiltY: -10,
      jitter: 0.14,
      rgbSplit: 0.42,
      grit: 0.45,
      scanlines: 0.32,
      curvature: 0.36,
      phosphorId: 'toxic-lime',
      coreColor: '#f5ffb8',
      glowColor: '#a6ff00',
      bgColor: '#081002',
      monochrome: false,
      invertColors: false,
      gridStyle: 'brutalist',
      gridOpacity: 0.42
    }
  },
  {
    id: 'factory-rutt-etra-scan',
    name: 'Rutt-Etra 3D Shred',
    hotkey: '3',
    settings: {
      targetId: 'halftone-eye',
      traceMode: 'scanlines',
      scanLineCount: 72,
      synthMode: 'sub-pulse',
      ratioId: '5:4',
      fmAmount: 0.4,
      renderMode: 'rutt-etra',
      beamWidth: 2.3,
      pointSize: 5.0,
      pointOverlay: 0.0,
      persistence: 0.65,
      bloomAmount: 1.1,
      intensity: 1.05,
      audioWarp: 0.38,
      fmShred: 0.16,
      bitcrush: 0.0,
      hsyncTear: 0.16,
      magnetCurl: 0.0,
      symmetryFold: 1,
      xyBlend: 0.12,
      tiltX: 28,
      tiltY: -18,
      ruttDepth: 0.78,
      jitter: 0.05,
      rgbSplit: 0.3,
      grit: 0.26,
      scanlines: 0.28,
      curvature: 0.22,
      phosphorId: 'p11-cyan',
      coreColor: '#e6ffff',
      glowColor: '#00f0ff',
      bgColor: '#030d14',
      monochrome: false,
      invertColors: false,
      gridStyle: 'radar',
      gridOpacity: 0.3
    }
  },
  {
    id: 'factory-plasma-chaos',
    name: 'Plasma Kaleido Melt',
    hotkey: '4',
    settings: {
      targetId: 'torus-lattice',
      traceMode: 'edges',
      synthMode: 'chaos-ring',
      ratioId: '13:8',
      fmAmount: 0.75,
      renderMode: 'xy-morph',
      beamWidth: 2.3,
      pointSize: 5.5,
      pointOverlay: 0.0,
      persistence: 0.74,
      bloomAmount: 0.9,
      intensity: 0.95,
      audioWarp: 0.45,
      fmShred: 0.28,
      bitcrush: 0.08,
      hsyncTear: 0.14,
      magnetCurl: 0.48,
      symmetryFold: 2,
      xyBlend: 0.34,
      tiltX: 16,
      tiltY: 16,
      jitter: 0.12,
      rgbSplit: 0.55,
      grit: 0.32,
      scanlines: 0.2,
      curvature: 0.32,
      phosphorId: 'plasma-acid',
      coreColor: '#ffccf9',
      glowColor: '#ff2a9d',
      bgColor: '#0b0311',
      monochrome: false,
      invertColors: false,
      gridStyle: 'dot-matrix',
      gridOpacity: 0.35
    }
  },
  {
    id: 'factory-bw-brutalist',
    name: 'Monochrome Silver Grit',
    hotkey: '5',
    settings: {
      targetId: 'sacred-flower',
      traceMode: 'edges',
      synthMode: 'lissajous',
      ratioId: '4:3',
      fmAmount: 0.45,
      renderMode: 'beam',
      beamWidth: 3.1,
      pointSize: 6.5,
      pointOverlay: 0.0,
      persistence: 0.76,
      bloomAmount: 0.85,
      intensity: 1.12,
      audioWarp: 0.36,
      fmShred: 0.28,
      bitcrush: 0.32,
      hsyncTear: 0.38,
      magnetCurl: 0.18,
      symmetryFold: 1,
      xyBlend: 0.28,
      tiltX: 0,
      tiltY: 0,
      jitter: 0.1,
      rgbSplit: 0.0,
      grit: 0.52,
      scanlines: 0.45,
      curvature: 0.34,
      phosphorId: 'silver-bw',
      coreColor: '#ffffff',
      glowColor: '#b8c7d4',
      bgColor: '#050608',
      monochrome: true,
      invertColors: false,
      gridStyle: 'tektronix',
      gridOpacity: 0.38
    }
  },
  {
    id: 'factory-wavefold-synth',
    name: 'Dual Wavefold LFO Geometry',
    hotkey: '6',
    settings: {
      targetId: 'pure-xy',
      synthMode: 'waveshaper',
      waveX: 'square',
      waveY: 'sawtooth',
      ratioId: '7:5',
      phaseDeg: 45,
      wavefold: 1.35,
      fmAmount: 0.22,
      ringMod: 0.25,
      lfo1Shape: 'triangle',
      lfo1Target: 'phase',
      lfo1Rate: 0.65,
      lfo1Amount: 0.55,
      lfo2Shape: 'sine',
      lfo2Target: 'wavefold',
      lfo2Rate: 1.4,
      lfo2Amount: 0.45,
      renderMode: 'beam',
      beamWidth: 2.5,
      tracerMix: 0.72,
      tracerSpeed: 36.0,
      tracerTail: 0.32,
      persistence: 0.8,
      bloomAmount: 1.15,
      phosphorId: 'p11-cyan',
      coreColor: '#e6ffff',
      glowColor: '#00f0ff',
      bgColor: '#030d14',
      monochrome: false,
      gridStyle: 'radar',
      gridOpacity: 0.35
    }
  },
  {
    id: 'factory-3d-torus-sweep',
    name: '3D Torus 100kHz Sweep',
    hotkey: '7',
    settings: {
      targetId: 'obj-torus',
      meshSampleMode: 'wireframe',
      renderMode: 'beam',
      beamWidth: 2.4,
      pointSize: 4.5,
      pointOverlay: 0.0,
      targetFps: 100000,
      tracerMix: 0.85,
      tracerSpeed: 40.0,
      tracerTail: 0.28,
      persistence: 0.82,
      bloomAmount: 1.1,
      tiltX: 28,
      tiltY: -22,
      tiltZ: 0,
      autoSpin3D: 0.25,
      audioWarp: 0.28,
      magnetCurl: 0.0,
      phosphorId: 'p3-amber',
      coreColor: '#fff1c2',
      glowColor: '#ff9500',
      bgColor: '#120902',
      monochrome: false,
      gridStyle: 'tektronix',
      gridOpacity: 0.32
    }
  }
];

export class ScopePresetStore {
  constructor(storage = typeof window !== 'undefined' ? window.localStorage : null) {
    this.storage = storage;
    this.userPresets = this.load();
  }

  load() {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  persist() {
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.userPresets));
    } catch {
      // Ignore quota issues cleanly
    }
  }

  getAll() {
    return [
      ...FACTORY_PRESETS.map((p) => ({ ...p, factory: true })),
      ...this.userPresets.map((p) => ({ ...p, factory: false }))
    ];
  }

  saveUserPreset(name, settings, hotkey = '', modLinks = null) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return null;
    const rawCopy = { ...(settings || {}) };
    // Never serialize heavy raw media blobs, global listening volume, or live Pause Viewer state
    delete rawCopy.speakerVolume;
    delete rawCopy.speakerMuted;
    delete rawCopy.scopePaused;
    delete rawCopy.uploadedImage;
    delete rawCopy.uploadedObj;
    delete rawCopy.uploadedGlb;
    delete rawCopy.uploaded3dFile;
    const clone = JSON.parse(JSON.stringify(rawCopy));
    const linksClone = modLinks ? JSON.parse(JSON.stringify(modLinks)) : null;
    const idx = this.userPresets.findIndex((p) => p.name.toLowerCase() === cleanName.toLowerCase());
    if (idx >= 0) {
      this.userPresets[idx] = {
        ...this.userPresets[idx],
        name: cleanName,
        hotkey: hotkey || this.userPresets[idx].hotkey || '',
        settings: clone,
        modLinks: linksClone || this.userPresets[idx].modLinks || null
      };
      this.persist();
      return this.userPresets[idx];
    }
    const created = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      hotkey: String(hotkey || '').slice(0, 1),
      settings: clone,
      modLinks: linksClone
    };
    this.userPresets.push(created);
    this.persist();
    return created;
  }

  deleteUserPreset(id) {
    const before = this.userPresets.length;
    this.userPresets = this.userPresets.filter((p) => p.id !== id);
    if (this.userPresets.length !== before) {
      if (this.getDefaultPresetId() === id) {
        this.setDefaultPresetId('');
      }
      this.persist();
      return true;
    }
    return false;
  }

  renameUserPreset(id, nextName) {
    const clean = String(nextName || '').trim();
    if (!clean) return null;
    const target = this.userPresets.find((p) => p.id === id);
    if (!target) return null;
    target.name = clean;
    this.persist();
    return target;
  }

  getDefaultPresetId() {
    if (!this.storage) return '';
    try {
      return String(this.storage.getItem(DEFAULT_PRESET_KEY) || '');
    } catch {
      return '';
    }
  }

  setDefaultPresetId(id = '') {
    if (!this.storage) return '';
    const clean = String(id || '').trim();
    try {
      if (!clean) {
        this.storage.removeItem?.(DEFAULT_PRESET_KEY);
        if (!this.storage.removeItem) this.storage.setItem(DEFAULT_PRESET_KEY, '');
      } else {
        this.storage.setItem(DEFAULT_PRESET_KEY, clean);
      }
    } catch {
      // Ignore storage errors
    }
    return clean;
  }

  resolveDefaultPreset() {
    const defId = this.getDefaultPresetId();
    return defId ? this.getById(defId) : null;
  }

  assignHotkey(id, hotkey = '') {
    const cleanKey = /^[0-9]$/.test(String(hotkey || '').trim()) ? String(hotkey).trim() : '';
    // Ensure unique assignment across user presets
    if (cleanKey) {
      for (const p of this.userPresets) {
        if (p.hotkey === cleanKey) p.hotkey = '';
      }
    }
    const target = this.userPresets.find((p) => p.id === id);
    if (!target) return null;
    target.hotkey = cleanKey;
    this.persist();
    return target;
  }

  exportJson() {
    return JSON.stringify(this.userPresets, null, 2);
  }

  importJson(jsonText) {
    const parsed = JSON.parse(String(jsonText || '[]'));
    if (!Array.isArray(parsed)) {
      throw new Error('Preset JSON must be an array.');
    }
    let imported = 0;
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || !item.name || !item.settings) continue;
      this.saveUserPreset(item.name, item.settings, item.hotkey || '', item.modLinks || null);
      imported += 1;
    }
    return imported;
  }

  getById(id) {
    return this.getAll().find((p) => p.id === id) || null;
  }

  getByHotkey(digit) {
    const clean = String(digit || '').trim();
    if (!clean) return null;
    // Numeral hotkeys 1-9, 0 are reserved exclusively for Saved User Patches (no clash with Factory Presets)
    const userMatch = this.userPresets.find((p) => p.hotkey === clean);
    return userMatch ? { ...userMatch, factory: false } : null;
  }
}

const FACE_RIGS_KEY = 'oscilloscope_face_rigs_v1';

/**
 * Persistent store for Face/Body Motion Link Presets ("Rig Sets").
 */
export class FaceRigStore {
  constructor(storage = null) {
    this.storage = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    this.rigs = this.load();
  }

  load() {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(FACE_RIGS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((r) => r && typeof r === 'object' && r.name) : [];
    } catch {
      return [];
    }
  }

  persist() {
    if (!this.storage) return;
    try {
      this.storage.setItem(FACE_RIGS_KEY, JSON.stringify(this.rigs));
    } catch {
      // Ignore storage quota error
    }
  }

  saveRig(name, modLinks) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return null;
    const linksClone = JSON.parse(JSON.stringify(modLinks || {}));
    const idx = this.rigs.findIndex((r) => r.name.toLowerCase() === cleanName.toLowerCase());
    if (idx >= 0) {
      this.rigs[idx] = { ...this.rigs[idx], name: cleanName, modLinks: linksClone };
      this.persist();
      return this.rigs[idx];
    }
    const created = {
      id: `rig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      modLinks: linksClone
    };
    this.rigs.push(created);
    this.persist();
    return created;
  }

  renameRig(id, nextName) {
    const clean = String(nextName || '').trim();
    if (!clean) return null;
    const target = this.rigs.find((r) => r.id === id);
    if (!target) return null;
    target.name = clean;
    this.persist();
    return target;
  }

  deleteRig(id) {
    const before = this.rigs.length;
    this.rigs = this.rigs.filter((r) => r.id !== id);
    if (this.rigs.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }
}
