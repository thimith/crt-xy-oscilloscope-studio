/**
 * Real-time Stereo XY & Spectral Audio Engine for Oscilloscope Art Studio.
 * Supports:
 * - Internal Modular XY Synth (instant waveforms + optional live speaker synthesis)
 * - Stereo Audio File (true L/R XY channels for Oscilloscope Music + FFT spectral bands)
 * - Microphone / Line-In / Modular CV interface (raw stereo capture, DSP disabled)
 * - Computer / Browser Tab Audio via getDisplayMedia
 */

export const SYNTH_MODES = [
  { id: 'waveshaper', label: 'Dual Wave Synth (Sine/Sq/Saw/Fold)' },
  { id: 'flower', label: 'Sacred Flower XY (Modular)' },
  { id: 'lissajous', label: 'Harmonic Lissajous' },
  { id: 'fm-shred', label: 'FM Shred Carrier' },
  { id: 'sub-pulse', label: 'Sub-Bass Impact Pulse' },
  { id: 'chaos-ring', label: 'Ring-Mod Attractor' }
];

export const WAVE_SHAPES = [
  { id: 'sine', label: 'Sine' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'sawtooth', label: 'Sawtooth' },
  { id: 'square', label: 'Square (Box)' },
  { id: 'pulse', label: 'PWM Pulse' },
  { id: 'spiral', label: 'Harmonic Fold' }
];

export const LFO_SHAPES = [
  { id: 'sine', label: 'Sine' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'saw', label: 'Saw' },
  { id: 'square', label: 'Square' },
  { id: 's&h', label: 'Sample & Hold' }
];

export const LFO_TARGETS = [
  { id: 'none', label: 'Off (None)' },
  { id: 'phase', label: 'XY Phase Spin' },
  { id: 'wavefold', label: 'Wavefold Morph' },
  { id: 'fmAmount', label: 'FM Shred Depth' },
  { id: 'ringMod', label: 'Ring Mod Balance' },
  { id: 'radius', label: 'Scale / Pulse' },
  { id: 'detune', label: 'Freq Detune' }
];

export const HARMONIC_RATIOS = [
  { id: '1:1', label: '1 : 1 (Unison)', rx: 1, ry: 1 },
  { id: '3:2', label: '3 : 2 (Fifth)', rx: 3, ry: 2 },
  { id: '4:3', label: '4 : 3 (Fourth)', rx: 4, ry: 3 },
  { id: '5:4', label: '5 : 4 (Major 3rd)', rx: 5, ry: 4 },
  { id: '7:5', label: '7 : 5 (Tritone)', rx: 7, ry: 5 },
  { id: '8:5', label: '8 : 5 (Minor 6th)', rx: 8, ry: 5 },
  { id: '13:8', label: '13 : 8 (Fibonacci)', rx: 13, ry: 8 },
  { id: '7:1', label: '7 : 1 (Spiral Harm)', rx: 7, ry: 1 }
];

export function resolveRatio(ratioId) {
  return HARMONIC_RATIOS.find((item) => item.id === ratioId) || HARMONIC_RATIOS[1];
}

export function evalOsc(shape, phaseRad) {
  const twopi = Math.PI * 2;
  const p = ((phaseRad % twopi) + twopi) % twopi;
  const norm = p / twopi;
  if (shape === 'square') {
    // Band-limited softened corner transitions trace cleanly on a CRT beam!
    return Math.tanh(Math.sin(p) * 9.0);
  }
  if (shape === 'pulse') {
    return Math.tanh((norm < 0.28 ? 1 : -1) * 0.9 + Math.sin(p) * 0.2);
  }
  if (shape === 'triangle') {
    return 1 - 4 * Math.abs(Math.round(norm - 0.25) - (norm - 0.25));
  }
  if (shape === 'sawtooth') {
    return 2 * norm - 1;
  }
  if (shape === 'spiral') {
    return Math.sin(p) * 0.72 + Math.sin(p * 3.0) * 0.28;
  }
  return Math.sin(p);
}

export function evalLfo(shape, timeSec, rateHz) {
  if (rateHz <= 0.001) return 0;
  const cyc = (timeSec * rateHz) % 1;
  if (shape === 'triangle') return 1 - 4 * Math.abs(cyc - 0.5);
  if (shape === 'saw') return 2 * cyc - 1;
  if (shape === 'square') return cyc < 0.5 ? 1 : -1;
  if (shape === 's&h') {
    const step = Math.floor(timeSec * rateHz);
    const s = Math.sin(step * 91.3 + 17.1) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  }
  return Math.sin(timeSec * rateHz * Math.PI * 2);
}

export const EQ_BAND_PRESETS = [
  { id: 'flat', label: 'Full Mix (Flat)', eqBassGain: 1.0, eqMidGain: 1.0, eqHighGain: 1.0, eqLowHz: 140, eqHighHz: 2400 },
  { id: 'isolate-kick', label: 'Isolate Kick (Sub/Bass)', eqBassGain: 1.75, eqMidGain: 0.0, eqHighGain: 0.0, eqLowHz: 115, eqHighHz: 2200 },
  { id: 'isolate-mid', label: 'Isolate Mids (Snare/Synth)', eqBassGain: 0.0, eqMidGain: 1.6, eqHighGain: 0.0, eqLowHz: 170, eqHighHz: 2600 },
  { id: 'isolate-high', label: 'Isolate Highs (Hats/Air)', eqBassGain: 0.0, eqMidGain: 0.0, eqHighGain: 1.8, eqLowHz: 180, eqHighHz: 3200 },
  { id: 'sub-club', label: 'Scooped Kick + Crisp Highs', eqBassGain: 1.55, eqMidGain: 0.18, eqHighGain: 1.35, eqLowHz: 125, eqHighHz: 2800 }
];

export function resolveEqPreset(id) {
  return EQ_BAND_PRESETS.find((p) => p.id === id) || EQ_BAND_PRESETS[0];
}

export function computeAudioMetrics(
  leftSamples,
  rightSamples,
  freqBins,
  prevEnergy = 0,
  {
    sampleRate = 48000,
    eqLowHz = 140,
    eqHighHz = 2400,
    eqBassGain = 1.0,
    eqMidGain = 1.0,
    eqHighGain = 1.0,
    kickThreshold = 0.25
  } = {}
) {
  const len = Math.min(leftSamples?.length || 0, rightSamples?.length || 0);
  let sumSq = 0;
  let peak = 0;
  if (len > 0) {
    for (let i = 0; i < len; i += 1) {
      const l = leftSamples[i];
      const r = rightSamples[i];
      const m = 0.5 * (l * l + r * r);
      sumSq += m;
      const a = Math.max(Math.abs(l), Math.abs(r));
      if (a > peak) peak = a;
    }
  }
  const rms = len > 0 ? Math.min(1.5, Math.sqrt(sumSq / len)) : 0;

  let bass = 0;
  let mid = 0;
  let high = 0;
  if (freqBins && freqBins.length > 0) {
    const n = freqBins.length;
    const nyquist = Math.max(8000, sampleRate * 0.5);
    const bassEnd = Math.max(1, Math.min(n - 2, Math.round((eqLowHz / nyquist) * n * 2.2)));
    const midEnd = Math.max(bassEnd + 1, Math.min(n - 1, Math.round((eqHighHz / nyquist) * n * 1.15)));
    for (let i = 0; i < bassEnd; i += 1) bass += freqBins[i] / 255;
    for (let i = bassEnd; i < midEnd; i += 1) mid += freqBins[i] / 255;
    for (let i = midEnd; i < n; i += 1) high += freqBins[i] / 255;
    bass = (bass / bassEnd) * Math.max(0, eqBassGain);
    mid = (mid / Math.max(1, midEnd - bassEnd)) * Math.max(0, eqMidGain);
    high = (high / Math.max(1, n - midEnd)) * Math.max(0, eqHighGain);
  } else {
    bass = Math.min(1, rms * 1.15 * Math.max(0, eqBassGain));
    mid = Math.min(1, rms * 0.85 * Math.max(0, eqMidGain));
    high = Math.min(1, peak * 0.65 * Math.max(0, eqHighGain));
  }

  const clampBass = Math.min(1, bass);
  const clampMid = Math.min(1, mid);
  const clampHigh = Math.min(1, high);
  const gate = Math.max(0, Math.min(0.95, kickThreshold));
  const kickLevel = clampBass > gate ? Math.min(1, (clampBass - gate) / Math.max(0.08, 1 - gate)) : 0;

  const instantEnergy = Math.min(1, clampBass * 0.55 + clampMid * 0.25 + clampHigh * 0.2 + rms * 0.35);
  const transient = Math.max(0, Math.min(1, (instantEnergy - prevEnergy) * 2.8));

  return {
    rms,
    peak,
    bass: clampBass,
    mid: clampMid,
    high: clampHigh,
    kick: kickLevel,
    energy: instantEnergy,
    transient
  };
}

/**
 * Pure deterministic stereo XY & spectral generator used by Internal Synth mode.
 * Supports X/Y oscillator shapes, wavefold/ring/crush distortions, and dual LFOs.
 */
export function synthesizeScopeSignals({
  mode = 'waveshaper',
  timeSec = 0,
  sampleCount = 1024,
  freqCount = 256,
  baseFreq = 110,
  ratioId = '3:2',
  waveX = 'sine',
  waveY = 'sine',
  phaseDeg = 90,
  fmAmount = 0.0,
  wavefold = 0.0,
  ringMod = 0.0,
  synthCrush = 0.0,
  detune = 0.0,
  lfo1Shape = 'sine',
  lfo1Rate = 0.8,
  lfo1Amount = 0.0,
  lfo1Target = 'phase',
  lfo2Shape = 'triangle',
  lfo2Rate = 2.1,
  lfo2Amount = 0.0,
  lfo2Target = 'wavefold',
  bpm = 124,
  drive = 1.0,
  leftOut = new Float32Array(sampleCount),
  rightOut = new Float32Array(sampleCount),
  freqOut = new Uint8Array(freqCount)
} = {}) {
  const { rx, ry } = resolveRatio(ratioId);
  const beatHz = Math.max(0.4, bpm / 60);
  const beatFrac = (timeSec * beatHz) % 1;
  const beatPulse = Math.exp(-beatFrac * 5.2);

  // Evaluate Dual LFO modulations
  const modAdd = { phase: 0, wavefold: 0, fmAmount: 0, ringMod: 0, radius: 0, detune: 0 };
  const l1 = lfo1Target !== 'none' && lfo1Amount > 0 ? evalLfo(lfo1Shape, timeSec, lfo1Rate) * lfo1Amount : 0;
  const l2 = lfo2Target !== 'none' && lfo2Amount > 0 ? evalLfo(lfo2Shape, timeSec, lfo2Rate) * lfo2Amount : 0;
  if (lfo1Target in modAdd) modAdd[lfo1Target] += l1;
  if (lfo2Target in modAdd) modAdd[lfo2Target] += l2;

  const effFm = Math.max(0, fmAmount + modAdd.fmAmount * 0.85);
  const effFold = Math.max(0, wavefold + modAdd.wavefold * 1.4);
  const effRing = Math.max(0, Math.min(1, ringMod + modAdd.ringMod * 0.6));
  const effDetune = detune + modAdd.detune * 0.04;
  const phaseOffsetRad = (phaseDeg * Math.PI) / 180 + modAdd.phase * Math.PI + timeSec * effDetune * 12.0;
  const radiusGain = Math.max(0.25, 0.82 + modAdd.radius * 0.28);

  const omegaBase = (baseFreq / 55) * Math.PI * 2;
  const crushStep = synthCrush > 0.01 ? Math.max(1, Math.floor(synthCrush * 22)) : 1;
  let heldX = 0;
  let heldY = 0;

  for (let i = 0; i < sampleCount; i += 1) {
    const u = i / Math.max(1, sampleCount - 1);
    const theta = u * Math.PI * 2;
    let lx = 0;
    let ryVal = 0;

    if (mode === 'waveshaper') {
      const fmSig = effFm * 1.8 * Math.sin(theta * (rx + ry) + phaseOffsetRad * 0.5);
      lx = evalOsc(waveX, theta * rx + fmSig) * radiusGain;
      ryVal = evalOsc(waveY, theta * ry + phaseOffsetRad + fmSig * 0.65) * radiusGain;
    } else if (mode === 'flower') {
      const petals = Math.max(3, Math.round(rx + ry));
      const rRing = 0.42 + effFm * 0.16;
      const orbit = 0.44 + modAdd.radius * 0.14;
      const carrier = theta * petals + phaseOffsetRad;
      lx = Math.cos(theta) * orbit + evalOsc(waveX, carrier + Math.PI * 0.5) * rRing;
      ryVal = Math.sin(theta) * orbit + evalOsc(waveY, carrier) * rRing;
    } else if (mode === 'fm-shred') {
      const mod = Math.sin(theta * (rx * 3 + 2) + phaseOffsetRad) * (0.4 + effFm * 2.4);
      lx = evalOsc(waveX, theta * rx + mod) * radiusGain;
      ryVal = evalOsc(waveY, theta * ry + mod * 0.85 + phaseOffsetRad) * radiusGain;
    } else if (mode === 'sub-pulse') {
      const kickEnv = 0.5 + 0.5 * beatPulse;
      const ring = Math.sin(theta * 12 + timeSec * 18) * beatPulse * effFm * 0.45;
      lx = evalOsc(waveX, theta * rx + Math.PI * 0.5 + phaseOffsetRad * 0.25) * (0.72 * kickEnv + ring);
      ryVal = evalOsc(waveY, theta * ry + phaseOffsetRad * 0.25) * (0.72 * kickEnv + ring);
    } else if (mode === 'chaos-ring') {
      const rMod = 0.52 + 0.32 * Math.sin(theta * rx + phaseOffsetRad) * Math.cos(theta * ry - phaseOffsetRad * 0.5);
      const warp = effFm * 0.35 * Math.sin(theta * 17 + omegaBase * 0.15 + phaseOffsetRad);
      lx = Math.cos(theta) * rMod + warp;
      ryVal = Math.sin(theta + phaseOffsetRad * 0.2) * rMod - warp * 0.7;
    } else {
      // Pure Lissajous
      const fm = effFm * 0.9 * Math.sin(theta * (rx + ry) + phaseOffsetRad * 0.35);
      lx = evalOsc(waveX, theta * rx + fm) * radiusGain;
      ryVal = evalOsc(waveY, theta * ry + phaseOffsetRad + fm * 0.5) * radiusGain;
    }

    // Ring modulation carrier multiplication
    if (effRing > 0.005) {
      const rModSig = Math.sin(theta * (rx * 4 + 3) - phaseOffsetRad);
      lx = lx * (1 - effRing * 0.5) + lx * rModSig * effRing * 1.1;
      ryVal = ryVal * (1 - effRing * 0.5) + ryVal * rModSig * effRing * 1.1;
    }

    // Serge/Buchla Wavefolder distortion!
    if (effFold > 0.005) {
      const foldGain = 1 + effFold * 2.8;
      lx = Math.sin(lx * foldGain);
      ryVal = Math.sin(ryVal * foldGain);
    }

    // Sample-and-hold synth step crush
    if (crushStep > 1) {
      if (i % crushStep === 0) {
        heldX = lx;
        heldY = ryVal;
      } else {
        lx = heldX;
        ryVal = heldY;
      }
    }

    const g = Math.max(0.15, drive);
    leftOut[i] = Math.tanh(lx * g);
    rightOut[i] = Math.tanh(ryVal * g);
  }

  for (let i = 0; i < freqCount; i += 1) {
    const fNorm = i / Math.max(1, freqCount - 1);
    const lowPeak = Math.exp(-fNorm * 9.0) * (0.45 + Math.abs(modAdd.radius) * 0.35 + beatPulse * 0.25);
    const midHarm = Math.exp(-Math.pow((fNorm - 0.24) * 5.2, 2)) * (0.3 + effFm * 0.4 + effFold * 0.25);
    const highSizzle = Math.exp(-Math.pow((fNorm - 0.65) * 4.0, 2)) * (0.1 + effFm * 0.5 + effFold * 0.45);
    const val = Math.max(0, Math.min(1, (lowPeak + midHarm + highSizzle) * Math.min(1.4, drive)));
    freqOut[i] = Math.round(val * 255);
  }

  return {
    left: leftOut,
    right: rightOut,
    freqBins: freqOut,
    beatPulse
  };
}

export class ScopeAudioEngine {
  constructor() {
    this.audioCtx = null;
    this.analyserL = null;
    this.analyserR = null;
    this.analyserMix = null;
    this.splitter = null;
    this.gainNode = null;
    this.silentGain = null;
    this.stream = null;
    this.sourceNode = null;
    this.fileAudioEl = null;
    this.fileObjectUrl = null;
    this.fileName = '';
    this.loadedFile = null;
    this.lastFileTimeSec = 0;

    // 3-Band Stereo Biquad EQ Network
    this.eqNodes = [];
    this.eqLowFilters = [];
    this.eqMidFilters = [];
    this.eqHighFilters = [];
    this.eqLowGains = [];
    this.eqMidGains = [];
    this.eqHighGains = [];
    this.speakerDryGain = null;
    this.speakerWetGain = null;
    this.masterSpeakerGain = null;

    // Synth audio monitor nodes
    this.synthSpeakerOn = false;
    this.synthWorkletNode = null;
    this.synthWorkletUrl = null;
    this.synthOscX = null;
    this.synthOscY = null;
    this.synthMod = null;
    this.synthModGain = null;
    this.synthMonitorGain = null;

    this.fftSize = 2048;
    this.leftBuf = new Float32Array(this.fftSize);
    this.rightBuf = new Float32Array(this.fftSize);
    this.freqBuf = new Uint8Array(this.fftSize / 2);

    this.synthLeft = new Float32Array(4096);
    this.synthRight = new Float32Array(4096);
    this.synthFreq = new Uint8Array(256);

    this.sourceType = 'synth'; // 'synth' | 'file' | 'mic' | 'system'
    this.active = true;
    this.error = null;
    this.prevEnergy = 0;

    this.params = {
      synthMode: 'waveshaper',
      baseFreq: 110,
      ratioId: '3:2',
      waveX: 'sine',
      waveY: 'sine',
      phaseDeg: 90,
      fmAmount: 0.0,
      wavefold: 0.0,
      ringMod: 0.0,
      synthCrush: 0.0,
      detune: 0.0,
      lfo1Shape: 'sine',
      lfo1Rate: 0.8,
      lfo1Amount: 0.0,
      lfo1Target: 'phase',
      lfo2Shape: 'triangle',
      lfo2Rate: 2.1,
      lfo2Amount: 0.0,
      lfo2Target: 'wavefold',
      bpm: 124,
      drive: 1.0,
      inputGain: 1.0,
      eqPresetId: 'flat',
      eqLowHz: 140,
      eqHighHz: 2400,
      eqBassGain: 1.0,
      eqMidGain: 1.0,
      eqHighGain: 1.0,
      kickThreshold: 0.22,
      eqHearFiltered: false,
      speakerVolume: 0.85,
      speakerMuted: false
    };
  }

  setParams(partial = {}) {
    Object.assign(this.params, partial);
    if (this.gainNode) {
      this.gainNode.gain.value = Math.max(0.05, Math.min(5, this.params.inputGain || 1));
    }
    this.syncEqNodes();
    this.syncLiveSynthNodes();
  }

  getSpeakerGainScalar() {
    if (this.params.speakerMuted) return 0.0;
    const v = Math.max(0, Math.min(1.5, Number(this.params.speakerVolume ?? 0.85)));
    if (v <= 0.002) return 0.0;
    return v <= 1.0 ? v * v : 1.0 + (v - 1.0) * 1.4;
  }

  async ensureResumed() {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }
  }

  syncEqNodes() {
    if (!this.audioCtx) return;
    const lowHz = Math.max(40, Math.min(500, Number(this.params.eqLowHz) || 140));
    const highHz = Math.max(lowHz + 200, Math.min(12000, Number(this.params.eqHighHz) || 2400));
    const lowG = Math.max(0, Math.min(3.5, Number(this.params.eqBassGain ?? 1.0)));
    const midG = Math.max(0, Math.min(3.5, Number(this.params.eqMidGain ?? 1.0)));
    const highG = Math.max(0, Math.min(3.5, Number(this.params.eqHighGain ?? 1.0)));
    const spkVol = this.getSpeakerGainScalar();
    const hearEq = Boolean(this.params.eqHearFiltered);

    const eqKey = `${lowHz.toFixed(1)}:${highHz.toFixed(1)}:${lowG.toFixed(3)}:${midG.toFixed(3)}:${highG.toFixed(3)}:${spkVol.toFixed(3)}:${hearEq}`;
    if (eqKey === this._lastEqKey) return;
    this._lastEqKey = eqKey;

    const now = this.audioCtx.currentTime;
    for (const flt of this.eqLowFilters) flt.frequency.setTargetAtTime(lowHz, now, 0.015);
    for (const flt of this.eqMidFilters) {
      const target = flt.type === 'highpass' ? lowHz : highHz;
      flt.frequency.setTargetAtTime(target, now, 0.015);
    }
    for (const flt of this.eqHighFilters) flt.frequency.setTargetAtTime(highHz, now, 0.015);
    for (const g of this.eqLowGains) g.gain.setTargetAtTime(lowG, now, 0.015);
    for (const g of this.eqMidGains) g.gain.setTargetAtTime(midG, now, 0.015);
    for (const g of this.eqHighGains) g.gain.setTargetAtTime(highG, now, 0.015);

    if (this.masterSpeakerGain) {
      this.masterSpeakerGain.gain.cancelScheduledValues(now);
      this.masterSpeakerGain.gain.setTargetAtTime(spkVol, now, 0.015);
    }
    if (this.speakerDryGain && this.speakerWetGain) {
      this.speakerDryGain.gain.setTargetAtTime(hearEq ? 0.0 : 1.0, now, 0.02);
      this.speakerWetGain.gain.setTargetAtTime(hearEq ? 1.0 : 0.0, now, 0.02);
    }
  }

  syncLiveSynthNodes() {
    if (!this.audioCtx) return;
    const { rx, ry } = resolveRatio(this.params.ratioId);
    const f = Math.max(24, Math.min(880, Number(this.params.baseFreq) || 110));
    const spkVol = this.getSpeakerGainScalar();
    const synthKey = [
      f.toFixed(2),
      rx,
      ry,
      this.params.waveX,
      this.params.waveY,
      Number(this.params.phaseDeg).toFixed(1),
      Number(this.params.fmAmount).toFixed(3),
      Number(this.params.wavefold).toFixed(3),
      Number(this.params.ringMod).toFixed(3),
      Number(this.params.synthCrush).toFixed(3),
      Number(this.params.detune).toFixed(3),
      this.params.lfo1Shape,
      Number(this.params.lfo1Rate).toFixed(2),
      Number(this.params.lfo1Amount).toFixed(3),
      this.params.lfo1Target,
      this.params.lfo2Shape,
      Number(this.params.lfo2Rate).toFixed(2),
      Number(this.params.lfo2Amount).toFixed(3),
      this.params.lfo2Target,
      Number(this.params.drive).toFixed(3),
      this.synthSpeakerOn ? 1 : 0,
      spkVol.toFixed(3)
    ].join('|');
    if (synthKey === this._lastSynthKey) return;
    this._lastSynthKey = synthKey;

    const now = this.audioCtx.currentTime;

    if (this.synthWorkletNode) {
      this.synthWorkletNode.port.postMessage({
        type: 'params',
        baseFreq: f,
        rx,
        ry,
        waveX: this.params.waveX,
        waveY: this.params.waveY,
        phaseDeg: this.params.phaseDeg,
        fmAmount: this.params.fmAmount,
        wavefold: this.params.wavefold,
        ringMod: this.params.ringMod,
        synthCrush: this.params.synthCrush,
        detune: this.params.detune,
        lfo1Shape: this.params.lfo1Shape,
        lfo1Rate: this.params.lfo1Rate,
        lfo1Amount: this.params.lfo1Amount,
        lfo1Target: this.params.lfo1Target,
        lfo2Shape: this.params.lfo2Shape,
        lfo2Rate: this.params.lfo2Rate,
        lfo2Amount: this.params.lfo2Amount,
        lfo2Target: this.params.lfo2Target,
        drive: this.params.drive
      });
    }

    if (this.synthOscX && this.synthOscY) {
      const safeType = (s) => (s === 'square' || s === 'sawtooth' || s === 'triangle' ? s : s === 'pulse' ? 'square' : 'sine');
      if (this.synthOscX.type !== safeType(this.params.waveX)) this.synthOscX.type = safeType(this.params.waveX);
      if (this.synthOscY.type !== safeType(this.params.waveY)) this.synthOscY.type = safeType(this.params.waveY);
      this.synthOscX.frequency.setTargetAtTime(f * rx, now, 0.02);
      this.synthOscY.frequency.setTargetAtTime(f * ry + (this.params.detune || 0) * 18, now, 0.02);
      if (this.synthMod && this.synthModGain) {
        this.synthMod.frequency.setTargetAtTime(f * 2.5, now, 0.02);
        this.synthModGain.gain.setTargetAtTime((this.params.fmAmount || 0) * f * 1.4, now, 0.02);
      }
    }

    if (this.synthMonitorGain) {
      this.synthMonitorGain.gain.setTargetAtTime(this.synthSpeakerOn ? 0.3 : 0.0, now, 0.02);
    }
    if (this.masterSpeakerGain) {
      this.masterSpeakerGain.gain.setTargetAtTime(spkVol, now, 0.015);
    }
  }

  async setSynthSpeakerEnabled(enabled) {
    this.synthSpeakerOn = Boolean(enabled);
    if (this.sourceType !== 'synth') return;
    if (this.synthSpeakerOn && !this.audioCtx) {
      await this.startSynthSpeaker();
    } else {
      await this.ensureResumed();
      this.syncLiveSynthNodes();
    }
  }

  async startSynthSpeaker() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    this.teardownAudioGraph();
    this.audioCtx = new AudioCtx();
    await this.ensureResumed();

    this.synthMonitorGain = this.audioCtx.createGain();
    this.masterSpeakerGain = this.audioCtx.createGain();
    this.synthMonitorGain.connect(this.masterSpeakerGain);
    this.masterSpeakerGain.connect(this.audioCtx.destination);

    // Prefer custom AudioWorkletProcessor so speakers reproduce Wavefold/Pulse/FM/Ring/LFOs faithfully
    if (this.audioCtx.audioWorklet && typeof Blob !== 'undefined') {
      try {
        const processorCode = `
          function evalOsc(shape, p) {
            const twopi = 6.28318530718;
            p = ((p % twopi) + twopi) % twopi;
            const norm = p / twopi;
            if (shape === 'square') return Math.tanh(Math.sin(p) * 9.0);
            if (shape === 'pulse') return Math.tanh((norm < 0.28 ? 1 : -1) * 0.9 + Math.sin(p) * 0.2);
            if (shape === 'triangle') return 1 - 4 * Math.abs(Math.round(norm - 0.25) - (norm - 0.25));
            if (shape === 'sawtooth') return 2 * norm - 1;
            if (shape === 'spiral') return Math.sin(p) * 0.72 + Math.sin(p * 3.0) * 0.28;
            return Math.sin(p);
          }
          function evalLfo(shape, t, rate) {
            if (rate <= 0.001) return 0;
            const cyc = (t * rate) % 1;
            if (shape === 'triangle') return 1 - 4 * Math.abs(cyc - 0.5);
            if (shape === 'saw') return 2 * cyc - 1;
            if (shape === 'square') return cyc < 0.5 ? 1 : -1;
            if (shape === 's&h') {
              const s = Math.sin(Math.floor(t * rate) * 91.3 + 17.1) * 43758.5453;
              return (s - Math.floor(s)) * 2 - 1;
            }
            return Math.sin(t * rate * 6.28318530718);
          }
          class CrtSynthProcessor extends AudioWorkletProcessor {
            constructor() {
              super();
              this.phase = 0;
              this.t = 0;
              this.holdX = 0;
              this.holdY = 0;
              this.holdTick = 0;
              this.p = {
                baseFreq: 110, rx: 3, ry: 2, waveX: 'sine', waveY: 'sine',
                phaseDeg: 90, fmAmount: 0, wavefold: 0, ringMod: 0, synthCrush: 0, detune: 0,
                lfo1Shape: 'sine', lfo1Rate: 0.8, lfo1Amount: 0, lfo1Target: 'phase',
                lfo2Shape: 'triangle', lfo2Rate: 2.1, lfo2Amount: 0, lfo2Target: 'wavefold',
                drive: 1.0
              };
              this.port.onmessage = (ev) => {
                if (ev.data?.type === 'params') Object.assign(this.p, ev.data);
              };
            }
            process(inputs, outputs) {
              const out = outputs[0];
              if (!out || out.length === 0) return true;
              const chL = out[0];
              const chR = out[1] || out[0];
              const dt = 1 / sampleRate;
              const p = this.p;
              const crushEvery = p.synthCrush > 0.02 ? Math.max(1, Math.floor(p.synthCrush * 40)) : 1;

              for (let i = 0; i < chL.length; i++) {
                this.t += dt;
                this.phase += dt * p.baseFreq * 6.28318530718;
                if (this.phase > 628318.5) this.phase -= 628318.5;

                const modAdd = { phase: 0, wavefold: 0, fmAmount: 0, ringMod: 0, radius: 0, detune: 0 };
                if (p.lfo1Target !== 'none' && p.lfo1Amount > 0) modAdd[p.lfo1Target] += evalLfo(p.lfo1Shape, this.t, p.lfo1Rate) * p.lfo1Amount;
                if (p.lfo2Target !== 'none' && p.lfo2Amount > 0) modAdd[p.lfo2Target] += evalLfo(p.lfo2Shape, this.t, p.lfo2Rate) * p.lfo2Amount;

                const effFm = Math.max(0, p.fmAmount + modAdd.fmAmount * 0.85);
                const effFold = Math.max(0, p.wavefold + modAdd.wavefold * 1.4);
                const effRing = Math.max(0, Math.min(1, p.ringMod + modAdd.ringMod * 0.6));
                const effDet = p.detune + modAdd.detune * 0.04;
                const phaseOff = (p.phaseDeg * Math.PI) / 180 + modAdd.phase * Math.PI + this.t * effDet * 12.0;
                const gainR = Math.max(0.25, 0.82 + modAdd.radius * 0.28);

                const theta = this.phase;
                const fmSig = effFm * 1.8 * Math.sin(theta * (p.rx + p.ry) + phaseOff * 0.5);
                let lx = evalOsc(p.waveX, theta * p.rx + fmSig) * gainR;
                let ry = evalOsc(p.waveY, theta * p.ry + phaseOff + fmSig * 0.65) * gainR;

                if (effRing > 0.005) {
                  const rMod = Math.sin(theta * (p.rx * 4 + 3) - phaseOff);
                  lx = lx * (1 - effRing * 0.5) + lx * rMod * effRing * 1.1;
                  ry = ry * (1 - effRing * 0.5) + ry * rMod * effRing * 1.1;
                }
                if (effFold > 0.005) {
                  const fg = 1 + effFold * 2.8;
                  lx = Math.sin(lx * fg);
                  ry = Math.sin(ry * fg);
                }
                if (crushEvery > 1) {
                  if (this.holdTick % crushEvery === 0) {
                    this.holdX = lx;
                    this.holdY = ry;
                  } else {
                    lx = this.holdX;
                    ry = this.holdY;
                  }
                  this.holdTick++;
                }

                chL[i] = Math.tanh(lx * Math.max(0.15, p.drive)) * 0.55;
                chR[i] = Math.tanh(ry * Math.max(0.15, p.drive)) * 0.55;
              }
              return true;
            }
          }
          registerProcessor('crt-xy-synth-worklet', CrtSynthProcessor);
        `;
        const blob = new Blob([processorCode], { type: 'text/javascript' });
        this.synthWorkletUrl = URL.createObjectURL(blob);
        await this.audioCtx.audioWorklet.addModule(this.synthWorkletUrl);
        this.synthWorkletNode = new AudioWorkletNode(this.audioCtx, 'crt-xy-synth-worklet', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2]
        });
        this.synthWorkletNode.connect(this.synthMonitorGain);
        this.syncLiveSynthNodes();
        return true;
      } catch {
        // Fallback smoothly to Web Audio OscillatorNodes below
      }
    }

    this.synthOscX = this.audioCtx.createOscillator();
    this.synthOscY = this.audioCtx.createOscillator();
    this.synthMod = this.audioCtx.createOscillator();
    this.synthModGain = this.audioCtx.createGain();
    this.synthMod.type = 'sine';
    this.synthMod.connect(this.synthModGain);
    this.synthModGain.connect(this.synthOscX.frequency);
    this.synthModGain.connect(this.synthOscY.frequency);

    const panL = this.audioCtx.createStereoPanner ? this.audioCtx.createStereoPanner() : null;
    const panR = this.audioCtx.createStereoPanner ? this.audioCtx.createStereoPanner() : null;
    if (panL && panR) {
      panL.pan.value = -1;
      panR.pan.value = 1;
      this.synthOscX.connect(panL);
      this.synthOscY.connect(panR);
      panL.connect(this.synthMonitorGain);
      panR.connect(this.synthMonitorGain);
    } else {
      this.synthOscX.connect(this.synthMonitorGain);
      this.synthOscY.connect(this.synthMonitorGain);
    }

    this.syncLiveSynthNodes();
    this.synthOscX.start();
    this.synthOscY.start();
    this.synthMod.start();
    return true;
  }

  setupStereoAnalysers(sourceNode, { connectToSpeakers = false } = {}) {
    this.gainNode = this.audioCtx.createGain();
    this.gainNode.gain.value = Math.max(0.05, Math.min(5, this.params.inputGain || 1));

    this.splitter = this.audioCtx.createChannelSplitter(2);
    const eqMerger = this.audioCtx.createChannelMerger(2);
    this.analyserL = this.audioCtx.createAnalyser();
    this.analyserR = this.audioCtx.createAnalyser();
    this.analyserMix = this.audioCtx.createAnalyser();

    this.analyserL.fftSize = this.fftSize;
    this.analyserR.fftSize = this.fftSize;
    this.analyserMix.fftSize = this.fftSize;
    this.analyserL.smoothingTimeConstant = 0.25;
    this.analyserR.smoothingTimeConstant = 0.25;
    this.analyserMix.smoothingTimeConstant = 0.72;

    this.eqNodes = [eqMerger];
    this.eqLowFilters = [];
    this.eqMidFilters = [];
    this.eqHighFilters = [];
    this.eqLowGains = [];
    this.eqMidGains = [];
    this.eqHighGains = [];

    sourceNode.connect(this.gainNode);
    this.gainNode.connect(this.splitter);

    // Build parallel 24dB/oct Low (Kick) + Bandpass Mid + 24dB/oct High isolator per stereo channel
    const buildChannelEq = (chIndex) => {
      const chGainIn = this.audioCtx.createGain();
      const chSum = this.audioCtx.createGain();
      this.splitter.connect(chGainIn, chIndex);

      // Low/Kick (-24 dB/oct cascade)
      const lp1 = this.audioCtx.createBiquadFilter();
      const lp2 = this.audioCtx.createBiquadFilter();
      lp1.type = 'lowpass';
      lp2.type = 'lowpass';
      lp1.Q.value = 0.707;
      lp2.Q.value = 0.707;
      const gLow = this.audioCtx.createGain();
      chGainIn.connect(lp1);
      lp1.connect(lp2);
      lp2.connect(gLow);
      gLow.connect(chSum);

      // Mid (HP @ lowHz -> LP @ highHz)
      const midHp = this.audioCtx.createBiquadFilter();
      const midLp = this.audioCtx.createBiquadFilter();
      midHp.type = 'highpass';
      midLp.type = 'lowpass';
      midHp.Q.value = 0.707;
      midLp.Q.value = 0.707;
      const gMid = this.audioCtx.createGain();
      chGainIn.connect(midHp);
      midHp.connect(midLp);
      midLp.connect(gMid);
      gMid.connect(chSum);

      // High (-24 dB/oct cascade)
      const hp1 = this.audioCtx.createBiquadFilter();
      const hp2 = this.audioCtx.createBiquadFilter();
      hp1.type = 'highpass';
      hp2.type = 'highpass';
      hp1.Q.value = 0.707;
      hp2.Q.value = 0.707;
      const gHigh = this.audioCtx.createGain();
      chGainIn.connect(hp1);
      hp1.connect(hp2);
      hp2.connect(gHigh);
      gHigh.connect(chSum);

      this.eqLowFilters.push(lp1, lp2);
      this.eqMidFilters.push(midHp, midLp);
      this.eqHighFilters.push(hp1, hp2);
      this.eqLowGains.push(gLow);
      this.eqMidGains.push(gMid);
      this.eqHighGains.push(gHigh);
      this.eqNodes.push(chGainIn, chSum, lp1, lp2, midHp, midLp, hp1, hp2, gLow, gMid, gHigh);
      return chSum;
    };

    const sumL = buildChannelEq(0);
    const sumR = buildChannelEq(1);
    sumL.connect(this.analyserL);
    sumR.connect(this.analyserR);
    sumL.connect(eqMerger, 0, 0);
    sumR.connect(eqMerger, 0, 1);
    eqMerger.connect(this.analyserMix);

    if (connectToSpeakers) {
      const spkVol = this.getSpeakerGainScalar();
      const hearEq = Boolean(this.params.eqHearFiltered);
      this.speakerDryGain = this.audioCtx.createGain();
      this.speakerWetGain = this.audioCtx.createGain();
      this.masterSpeakerGain = this.audioCtx.createGain();
      this.speakerDryGain.gain.value = hearEq ? 0.0 : 1.0;
      this.speakerWetGain.gain.value = hearEq ? 1.0 : 0.0;
      this.masterSpeakerGain.gain.value = spkVol;
      sourceNode.connect(this.speakerDryGain);
      eqMerger.connect(this.speakerWetGain);
      this.speakerDryGain.connect(this.masterSpeakerGain);
      this.speakerWetGain.connect(this.masterSpeakerGain);
      this.masterSpeakerGain.connect(this.audioCtx.destination);
      this.eqNodes.push(this.speakerDryGain, this.speakerWetGain, this.masterSpeakerGain);
    } else {
      this.silentGain = this.audioCtx.createGain();
      this.silentGain.gain.value = 0;
      this.analyserMix.connect(this.silentGain);
      this.silentGain.connect(this.audioCtx.destination);
    }
    this._lastEqKey = '';
    this.syncEqNodes();
  }

  teardownAudioGraph({ forgetLoadedFile = false } = {}) {
    this._lastEqKey = '';
    this._lastSynthKey = '';
    if (this.fileAudioEl) {
      if (Number.isFinite(this.fileAudioEl.currentTime)) {
        this.lastFileTimeSec = this.fileAudioEl.currentTime;
      }
      this.fileAudioEl.pause();
      this.fileAudioEl = null;
    }
    if (forgetLoadedFile) {
      this.loadedFile = null;
      this.fileName = '';
      this.lastFileTimeSec = 0;
    }
    if (this.synthWorkletNode) {
      this.synthWorkletNode.disconnect();
      this.synthWorkletNode = null;
    }
    if (this.synthWorkletUrl) {
      URL.revokeObjectURL(this.synthWorkletUrl);
      this.synthWorkletUrl = null;
    }
    if (this.masterSpeakerGain) {
      this.masterSpeakerGain.disconnect();
      this.masterSpeakerGain = null;
    }
    if (this.synthOscX) {
      try { this.synthOscX.stop(); } catch {}
      this.synthOscX.disconnect();
      this.synthOscX = null;
    }
    if (this.synthOscY) {
      try { this.synthOscY.stop(); } catch {}
      this.synthOscY.disconnect();
      this.synthOscY = null;
    }
    if (this.synthMod) {
      try { this.synthMod.stop(); } catch {}
      this.synthMod.disconnect();
      this.synthMod = null;
    }
    if (this.synthModGain) {
      this.synthModGain.disconnect();
      this.synthModGain = null;
    }
    if (this.synthMonitorGain) {
      this.synthMonitorGain.disconnect();
      this.synthMonitorGain = null;
    }
    if (this.fileObjectUrl) {
      URL.revokeObjectURL(this.fileObjectUrl);
      this.fileObjectUrl = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.gainNode) {
      this.gainNode.disconnect();
      this.gainNode = null;
    }
    if (this.splitter) {
      this.splitter.disconnect();
      this.splitter = null;
    }
    if (this.silentGain) {
      this.silentGain.disconnect();
      this.silentGain = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    for (const node of this.eqNodes) {
      try { node.disconnect(); } catch {}
    }
    this.eqNodes = [];
    this.eqLowFilters = [];
    this.eqMidFilters = [];
    this.eqHighFilters = [];
    this.eqLowGains = [];
    this.eqMidGains = [];
    this.eqHighGains = [];
    this.speakerDryGain = null;
    this.speakerWetGain = null;
    this.analyserL = null;
    this.analyserR = null;
    this.analyserMix = null;
  }

  hasLoadedFile() {
    return Boolean(this.loadedFile);
  }

  setStoredFile(file, name = '') {
    if (!file) return;
    this.loadedFile = file;
    this.fileName = name || file.name || 'Saved Audio Track';
    this.lastFileTimeSec = 0;
  }

  async start(sourceType = 'synth', { deviceId = '', file = null, autoplay = true } = {}) {
    this.teardownAudioGraph();
    this.sourceType = sourceType;
    this.error = null;

    if (sourceType === 'synth') {
      this.active = true;
      if (this.synthSpeakerOn) {
        await this.startSynthSpeaker();
      }
      return true;
    }

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        this.error = 'Web Audio API unavailable in this browser.';
        return false;
      }

      if (sourceType === 'file') {
        const chosenFile = file || this.loadedFile;
        if (!chosenFile) {
          this.error = 'Choose an audio file (.wav, .mp3, .ogg, .flac) first.';
          this.sourceType = 'synth';
          this.active = true;
          return false;
        }
        const isNewFile = Boolean(file && file !== this.loadedFile);
        this.loadedFile = chosenFile;
        this.fileName = chosenFile.name || this.fileName || 'Audio Track';
        if (isNewFile) {
          this.lastFileTimeSec = 0;
        }

        this.audioCtx = new AudioCtx();
        if (autoplay && this.audioCtx.state === 'suspended') {
          await this.audioCtx.resume().catch(() => {});
        }
        this.fileObjectUrl = URL.createObjectURL(chosenFile);
        this.fileAudioEl = new Audio(this.fileObjectUrl);
        this.fileAudioEl.loop = true;
        this.fileAudioEl.crossOrigin = 'anonymous';
        this.sourceNode = this.audioCtx.createMediaElementSource(this.fileAudioEl);
        this.setupStereoAnalysers(this.sourceNode, { connectToSpeakers: true });

        if (this.lastFileTimeSec > 0) {
          this.fileAudioEl.addEventListener(
            'loadedmetadata',
            () => {
              if (this.fileAudioEl && Number.isFinite(this.fileAudioEl.duration) && this.lastFileTimeSec < this.fileAudioEl.duration) {
                this.fileAudioEl.currentTime = this.lastFileTimeSec;
              }
            },
            { once: true }
          );
        }

        if (autoplay) {
          try {
            await this.fileAudioEl.play();
          } catch (playErr) {
            // Browser autoplay policy blocked immediate sound on reload: keep file loaded cleanly!
            this.error = 'Audio file loaded — click Play / Pause (or CRT) to resume audio.';
          }
        }
        this.active = true;
        return true;
      }

      if (sourceType === 'system') {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          this.error = 'Tab/System audio share unavailable in this context.';
          this.sourceType = 'synth';
          this.active = true;
          return false;
        }
        try {
          this.stream = await navigator.mediaDevices.getDisplayMedia({
            video: { width: { ideal: 16 }, height: { ideal: 16 }, frameRate: { ideal: 1 } },
            audio: {
              channelCount: 2,
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
              suppressLocalAudioPlayback: false
            },
            systemAudio: 'include',
            surfaceSwitching: 'include',
            monitorTypeSurfaces: 'include',
            selfBrowserSurface: 'exclude'
          });
        } catch (primaryErr) {
          // Retry with minimal constraints for stricter Electron/OS drivers (unless user cancelled)
          if (primaryErr?.name === 'NotAllowedError' || primaryErr?.name === 'AbortError') {
            throw primaryErr;
          }
          this.stream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: true
          });
        }
        const audioTracks = this.stream.getAudioTracks();
        if (audioTracks.length === 0) {
          this.error = 'No audio track shared — select a YouTube tab ("Share tab audio") or Screen ("Share system audio").';
          this.teardownAudioGraph();
          this.sourceType = 'synth';
          this.active = true;
          return false;
        }
        this.systemTrackLabel = audioTracks[0]?.label || 'Windows / Tab Audio Loopback';
        // In Electron desktop loopback, stop the dummy screen video track so Windows WASAPI audio runs with zero video capture overhead
        if (typeof window !== 'undefined' && window.crtDesktop?.isElectron) {
          for (const vt of this.stream.getVideoTracks()) {
            try { vt.stop(); } catch {}
          }
        }
      } else {
        if (!navigator.mediaDevices?.getUserMedia) {
          this.error = 'Audio input unavailable in this browser.';
          this.sourceType = 'synth';
          this.active = true;
          return false;
        }
        const audioConstraints = deviceId
          ? {
              deviceId: { exact: deviceId },
              channelCount: 2,
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false
            }
          : {
              channelCount: 2,
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false
            };
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
      }

      this.audioCtx = new AudioCtx();
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      const audioStream = new MediaStream(this.stream.getAudioTracks());
      this.sourceNode = this.audioCtx.createMediaStreamSource(audioStream);
      this.setupStereoAnalysers(this.sourceNode, { connectToSpeakers: false });
      this.active = true;
      return true;
    } catch (err) {
      this.error = err?.message || 'Could not start audio input.';
      this.teardownAudioGraph();
      this.sourceType = 'synth';
      this.active = true;
      return false;
    }
  }

  toggleFilePlayback() {
    if (!this.fileAudioEl) return false;
    if (this.fileAudioEl.paused) {
      this.ensureResumed();
      this.fileAudioEl.play().catch(() => {});
      return true;
    }
    this.fileAudioEl.pause();
    return false;
  }

  seekFile(fraction) {
    if (!this.fileAudioEl || !Number.isFinite(this.fileAudioEl.duration) || this.fileAudioEl.duration <= 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(1, fraction));
    this.fileAudioEl.currentTime = clamped * this.fileAudioEl.duration;
  }

  getTransportState() {
    if (this.sourceType !== 'file' || !this.fileAudioEl) {
      return null;
    }
    return {
      fileName: this.fileName,
      playing: !this.fileAudioEl.paused,
      currentTime: this.fileAudioEl.currentTime || 0,
      duration: Number.isFinite(this.fileAudioEl.duration) ? this.fileAudioEl.duration : 0
    };
  }

  sample(nowSec) {
    if (this.sourceType !== 'synth' && this.analyserL && this.analyserR && this.analyserMix) {
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      this.analyserL.getFloatTimeDomainData(this.leftBuf);
      this.analyserR.getFloatTimeDomainData(this.rightBuf);
      this.analyserMix.getByteFrequencyData(this.freqBuf);

      const drive = Math.max(0.2, Number(this.params.drive) || 1);
      if (Math.abs(drive - 1) > 0.01) {
        for (let i = 0; i < this.leftBuf.length; i += 1) {
          this.leftBuf[i] = Math.tanh(this.leftBuf[i] * drive);
          this.rightBuf[i] = Math.tanh(this.rightBuf[i] * drive);
        }
      }

      const metrics = computeAudioMetrics(this.leftBuf, this.rightBuf, this.freqBuf, this.prevEnergy, {
        sampleRate: this.audioCtx?.sampleRate || 48000,
        eqLowHz: this.params.eqLowHz,
        eqHighHz: this.params.eqHighHz,
        eqBassGain: this.params.eqBassGain,
        eqMidGain: this.params.eqMidGain,
        eqHighGain: this.params.eqHighGain,
        kickThreshold: this.params.kickThreshold
      });
      this.prevEnergy = metrics.energy;
      return {
        sourceType: this.sourceType,
        left: this.leftBuf,
        right: this.rightBuf,
        freqBins: this.freqBuf,
        ...metrics
      };
    }

    const synth = synthesizeScopeSignals({
      mode: this.params.synthMode,
      timeSec: nowSec,
      sampleCount: this.synthLeft.length,
      freqCount: this.synthFreq.length,
      baseFreq: this.params.baseFreq,
      ratioId: this.params.ratioId,
      waveX: this.params.waveX,
      waveY: this.params.waveY,
      phaseDeg: this.params.phaseDeg,
      fmAmount: this.params.fmAmount,
      wavefold: this.params.wavefold,
      ringMod: this.params.ringMod,
      synthCrush: this.params.synthCrush,
      detune: this.params.detune,
      lfo1Shape: this.params.lfo1Shape,
      lfo1Rate: this.params.lfo1Rate,
      lfo1Amount: this.params.lfo1Amount,
      lfo1Target: this.params.lfo1Target,
      lfo2Shape: this.params.lfo2Shape,
      lfo2Rate: this.params.lfo2Rate,
      lfo2Amount: this.params.lfo2Amount,
      lfo2Target: this.params.lfo2Target,
      bpm: this.params.bpm,
      drive: this.params.drive,
      leftOut: this.synthLeft,
      rightOut: this.synthRight,
      freqOut: this.synthFreq
    });

    const metrics = computeAudioMetrics(synth.left, synth.right, synth.freqBins, this.prevEnergy, {
      sampleRate: 48000,
      eqLowHz: this.params.eqLowHz,
      eqHighHz: this.params.eqHighHz,
      eqBassGain: this.params.eqBassGain,
      eqMidGain: this.params.eqMidGain,
      eqHighGain: this.params.eqHighGain,
      kickThreshold: this.params.kickThreshold
    });
    this.prevEnergy = metrics.energy;
    return {
      sourceType: 'synth',
      left: synth.left,
      right: synth.right,
      freqBins: synth.freqBins,
      ...metrics,
      beatPulse: synth.beatPulse
    };
  }
}
