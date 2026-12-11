/**
 * Oscilloscope Distortion DSP, Color Phosphors, and Render Mode Definitions.
 * Transforms extracted image vertices + live stereo audio/FFT data into
 * distorted XY/3D beam coordinates and intensities ready for GPU rendering.
 */

export const RENDER_MODES = [
  { id: 'beam', label: 'Vector Beam (Analog CRT)' },
  { id: 'points', label: 'Point Cloud (Phosphor Dots)' },
  { id: 'hybrid', label: 'Hybrid Beam + Hot Nodes' },
  { id: 'rutt-etra', label: 'Rutt-Etra 3D Scan Extrude' },
  { id: 'xy-morph', label: 'XY Audio + Image Morph' }
];

export const PHOSPHOR_PRESETS = [
  {
    id: 'p31-green',
    label: 'Tektronix P31 Emerald',
    coreColor: '#d9ffe6',
    glowColor: '#1aff7a',
    bgColor: '#03110a'
  },
  {
    id: 'p11-cyan',
    label: 'Tektronix P11 Electric Cyan',
    coreColor: '#e6ffff',
    glowColor: '#00f0ff',
    bgColor: '#030d14'
  },
  {
    id: 'p3-amber',
    label: 'Amber Radar P3',
    coreColor: '#fff1c2',
    glowColor: '#ff9500',
    bgColor: '#120902'
  },
  {
    id: 'plasma-acid',
    label: 'Plasma Magenta / Cyan',
    coreColor: '#ffccf9',
    glowColor: '#ff2a9d',
    bgColor: '#0b0311'
  },
  {
    id: 'toxic-lime',
    label: 'Acid Uranium Lime',
    coreColor: '#f5ffb8',
    glowColor: '#a6ff00',
    bgColor: '#081002'
  },
  {
    id: 'blood-scope',
    label: 'Crimson Sub-Mod',
    coreColor: '#ffd4d4',
    glowColor: '#ff1e3c',
    bgColor: '#130205'
  },
  {
    id: 'silver-bw',
    label: 'Silver P4 Monochrome B&W',
    coreColor: '#ffffff',
    glowColor: '#b8c7d4',
    bgColor: '#050608'
  }
];

export function resolvePhosphorPreset(id) {
  return PHOSPHOR_PRESETS.find((p) => p.id === id) || PHOSPHOR_PRESETS[0];
}

export function hexToRgbNorm(hex) {
  const clean = String(hex || '#1aff7a').replace('#', '');
  const full = clean.length === 3
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return [0.1, 1.0, 0.48];
  return [(num >> 16 & 255) / 255, (num >> 8 & 255) / 255, (num & 255) / 255];
}

function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

// Precomputed exp(-x) LUT for x in [0, 8] to avoid 14,000+ Math.exp calls/frame on CPU
const EXP_LUT_MAX = 8.0;
const EXP_LUT_SIZE = 512;
const EXP_LUT_STEP = EXP_LUT_SIZE / EXP_LUT_MAX;
const EXP_LUT = new Float32Array(EXP_LUT_SIZE + 2);
for (let i = 0; i < EXP_LUT.length; i += 1) {
  EXP_LUT[i] = Math.exp(-i / EXP_LUT_STEP);
}
function fastExpNeg(x) {
  if (x <= 0) return 1.0;
  if (x >= EXP_LUT_MAX) return 0.0;
  const idx = x * EXP_LUT_STEP;
  const i0 = idx | 0;
  const frac = idx - i0;
  return EXP_LUT[i0] + (EXP_LUT[i0 + 1] - EXP_LUT[i0]) * frac;
}

/**
 * Computes deformed XY coordinates, intensity energy, and discontinuity flags
 * into pre-allocated typed arrays (`outPosX`, `outPosY`, `outEnergy`, `outJump`).
 *
 * Output layout supports seamless GPU upload for both Point Clouds and Instanced Beam Quads.
 */
export function computeDistortedScopeBuffers({
  target,
  audio,
  timeSec = 0,
  beamPhase = 0,
  phaseStep = 0.02,
  params = {},
  outPosX,
  outPosY,
  outEnergy,
  outJump,
  outSpot = null
}) {
  const baseCount = target?.count || 0;
  if (baseCount === 0) {
    if (outSpot) outSpot.active = false;
    return 0;
  }

  const left = audio?.left || null;
  const right = audio?.right || null;
  const freqBins = audio?.freqBins || null;
  const leftLen = left?.length || 0;
  const rightLen = right?.length || 0;
  const freqLen = freqBins?.length || 0;
  const bass = audio?.bass || 0;
  const mid = audio?.mid || 0;
  const high = audio?.high || 0;
  const transient = audio?.transient || 0;

  const scale = Number.isFinite(params.imageScale) ? params.imageScale : 0.88;
  const rotRad = ((Number(params.imageRotation) || 0) * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  const renderMode = params.renderMode || 'beam';
  const xyBlend = Number.isFinite(params.xyBlend) ? params.xyBlend : 0;
  const audioWarp = Number.isFinite(params.audioWarp) ? params.audioWarp : 0;
  const fmShred = Number.isFinite(params.fmShred) ? params.fmShred : 0;
  const bitcrush = Number.isFinite(params.bitcrush) ? params.bitcrush : 0;
  const hsyncTear = Number.isFinite(params.hsyncTear) ? params.hsyncTear : 0;
  const magnetCurl = Number.isFinite(params.magnetCurl) ? params.magnetCurl : 0;
  const symmetryFold = Math.max(1, Math.min(8, Math.round(params.symmetryFold || 1)));
  const ruttDepth = Number.isFinite(params.ruttDepth) ? params.ruttDepth : 0.45;
  const autoSpin3D = Number.isFinite(params.autoSpin3D) ? params.autoSpin3D : 0;
  const tiltX = ((Number(params.tiltX) || 0) * Math.PI) / 180;
  const tiltY = ((Number(params.tiltY) || 0) * Math.PI) / 180 + timeSec * autoSpin3D * 1.1;
  const tiltZ = ((Number(params.tiltZ) || 0) * Math.PI) / 180;
  const retraceGlitch = Number.isFinite(params.retraceGlitch) ? params.retraceGlitch : 0;
  const jitter = Number.isFinite(params.jitter) ? params.jitter : 0;

  // High-speed continuous 100kHz analog CRT electron beam sweep integration
  const tracerMix = Math.max(0, Math.min(1, Number.isFinite(params.tracerMix) ? params.tracerMix : 0.85));
  const tracerTail = Math.max(0.02, Math.min(0.95, Number.isFinite(params.tracerTail) ? params.tracerTail : 0.28));
  const persistenceVal = Math.max(0.1, Math.min(0.95, Number.isFinite(params.persistence) ? params.persistence : 0.78));
  const normPhase = ((beamPhase % 1) + 1) % 1;
  const sweepSpan = Math.max(0.001, Math.min(0.95, Math.abs(phaseStep || 0.02)));
  const decayK = (1.0 - persistenceVal) * 2.4 + 0.15;
  const startDecay = Math.exp(-decayK) * 1.85;
  const invSweepSpan = 1.0 / sweepSpan;
  const invTracerTail = 1.0 / tracerTail;

  const isPureXy = params.targetId === 'pure-xy';
  const has3DZ = Boolean(target.is3D && target.z);
  const cosTx = Math.cos(tiltX);
  const sinTx = Math.sin(tiltX);
  const cosTy = Math.cos(tiltY);
  const sinTy = Math.sin(tiltY);
  const cosTz = Math.cos(tiltZ);
  const sinTz = Math.sin(tiltZ);

  // If bitcrush > 0, quantize both spatial steps and sample cadence
  const quantSteps = bitcrush > 0.01 ? Math.max(6, Math.round(140 * Math.pow(1 - Math.min(0.95, bitcrush), 2.1))) : 0;
  const stepHold = bitcrush > 0.25 ? Math.max(1, Math.floor(bitcrush * 14)) : 1;

  // Symmetry folds can multiply drawn geometry cleanly within buffer capacity while striding dense clouds to stay 120fps
  const maxOutLen = outPosX.length;
  const folds = symmetryFold > 1 && baseCount >= 64 ? symmetryFold : 1;
  const pointStride = folds > 1 && baseCount * folds > 18000 ? Math.max(1, Math.ceil((baseCount * folds) / 18000)) : 1;

  let writeIdx = 0;
  let heldX = 0;
  let heldY = 0;
  let bestSpotDist = Infinity;
  let bestSpotX = 0;
  let bestSpotY = 0;

  for (let f = 0; f < folds; f += 1) {
    const foldAngle = (f / folds) * Math.PI * 2;
    const foldCos = Math.cos(foldAngle);
    const foldSin = Math.sin(foldAngle);
    const mirrorSign = f % 2 === 1 && folds % 2 === 0 ? -1 : 1;

    for (let i = 0; i < baseCount; i += pointStride) {
      if (writeIdx >= maxOutLen) break;

      const u = i / Math.max(1, baseCount - 1);
      let sL = 0;
      if (leftLen > 1) {
        const fIdxL = u * (leftLen - 1);
        const iL0 = fIdxL | 0;
        const iL1 = iL0 + 1 < leftLen ? iL0 + 1 : iL0;
        sL = left[iL0] + (left[iL1] - left[iL0]) * (fIdxL - iL0);
      } else if (leftLen === 1) {
        sL = left[0];
      }
      let sR = 0;
      if (rightLen > 1) {
        const fIdxR = u * (rightLen - 1);
        const iR0 = fIdxR | 0;
        const iR1 = iR0 + 1 < rightLen ? iR0 + 1 : iR0;
        sR = right[iR0] + (right[iR1] - right[iR0]) * (fIdxR - iR0);
      } else if (rightLen === 1) {
        sR = right[0];
      }
      const specIdx = freqLen > 0 ? Math.min(freqLen - 1, Math.floor(u * (freqLen - 1) * 0.72)) : 0;
      const fftVal = freqLen > 0 ? freqBins[specIdx] / 255 : 0;

      let px = target.x[i] * scale;
      let py = target.y[i] * scale;
      let pz = has3DZ ? target.z[i] * scale : 0;
      const lum = target.luma[i];
      const edg = target.edge[i];
      const nx = target.nx[i];
      const ny = target.ny[i];

      // Image rotation (2D screen roll + optional tiltZ)
      if (rotRad !== 0 || tiltZ !== 0) {
        const totalR = rotRad + tiltZ;
        const cr = rotRad !== 0 && tiltZ === 0 ? cosR : Math.cos(totalR);
        const sr = rotRad !== 0 && tiltZ === 0 ? sinR : Math.sin(totalR);
        const rx = px * cr - py * sr;
        const ry = px * sr + py * cr;
        px = rx;
        py = ry;
      }

      // 1. XY Morph / Pure XY blend
      if (isPureXy) {
        px = sL * (0.82 + audioWarp * 0.25 * bass);
        py = sR * (0.82 + audioWarp * 0.25 * bass);
      } else if (renderMode === 'xy-morph' || xyBlend > 0.005) {
        const morph = renderMode === 'xy-morph' ? Math.max(0.32, xyBlend) : xyBlend * 0.65;
        px = px * (1 - morph) + sL * 0.85 * morph;
        py = py * (1 - morph) + sR * 0.85 * morph;
      }

      // 2. 3D Mesh Perspective OR Rutt-Etra 3D Scan Extrusion (no phantom spin when angles & spin are 0!)
      if (has3DZ || renderMode === 'rutt-etra' || Math.abs(tiltX) > 0.005 || Math.abs(tiltY) > 0.005) {
        if (!has3DZ) {
          const zSignal = (lum * 0.85 + sL * 0.35 + fftVal * 0.28) * ruttDepth;
          pz = zSignal - ruttDepth * 0.42;
        }
        if (renderMode === 'rutt-etra') {
          py += lum * ruttDepth * (0.36 + bass * 0.4) + sR * audioWarp * 0.16;
        }
        // Rotate around X & Y axes cleanly
        const y1 = py * cosTx - pz * sinTx;
        const z1 = py * sinTx + pz * cosTx;
        const x2 = px * cosTy + z1 * sinTy;
        const z2 = -px * sinTy + z1 * cosTy;
        const persp = 1.8 / Math.max(0.55, 1.8 - z2 * 0.65);
        px = x2 * persp;
        py = y1 * persp;
      }

      // 3. Audio Normal & Waveform Warp
      if (audioWarp > 0.001) {
        const rad = Math.hypot(px, py) || 1;
        const normX = Math.abs(nx) + Math.abs(ny) > 0.05 ? nx : px / rad;
        const normY = Math.abs(nx) + Math.abs(ny) > 0.05 ? ny : py / rad;
        const wavePush = (sL * 0.65 + sR * 0.35) * audioWarp * 0.48;
        const specPush = fftVal * audioWarp * (0.28 + transient * 0.38);
        px += normX * (wavePush + specPush * 0.5) + sL * audioWarp * 0.12;
        py += normY * (wavePush + specPush * 0.5) + sR * audioWarp * 0.12;
      }

      // 4. FM / Carrier Shred (serrated high-frequency harmonic fuzz)
      if (fmShred > 0.001) {
        const carrierFreq = 26 + mid * 48 + high * 64;
        const modOsc = Math.sin(u * Math.PI * 2 * carrierFreq + timeSec * 22.0 + sL * 8.0);
        const modOrtho = Math.cos(u * Math.PI * 2 * (carrierFreq * 0.5 + 3.0) - timeSec * 15.0);
        const shredAmp = fmShred * (0.09 + high * 0.22 + bass * 0.12);
        px += modOsc * shredAmp;
        py += modOrtho * shredAmp;
      }

      // 5. Magnetic Coil / Curl Swirl (steady curl — zero phantom sinusoidal rocking)
      if (Math.abs(magnetCurl) > 0.001) {
        const r = Math.hypot(px, py);
        const bassPull = audioWarp > 0.01 ? bass * 0.45 * audioWarp : 0;
        const theta = magnetCurl * (1.45 * Math.exp(-r * 1.15) + bassPull);
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        const sx = px * c - py * s;
        const sy = px * s + py * c;
        px = sx;
        py = sy;
      }

      // 6. VHS / H-Sync Tear & Rolling Glitch
      if (hsyncTear > 0.001) {
        const band = Math.floor((py + 1.0) * 14.0 + timeSec * 5.5);
        const bandNoise = hash1(band + Math.floor(timeSec * 24.0) * 0.13) - 0.5;
        const tearTrig = Math.abs(bandNoise) > 0.33 - bass * 0.18 || transient > 0.28 ? 1 : 0.22;
        px += bandNoise * hsyncTear * 0.52 * tearTrig * (0.6 + bass * 0.9);
        if (transient > 0.42 && hash1(band * 7.3) > 0.65) {
          py += bandNoise * hsyncTear * 0.08;
        }
      }

      // 7. Electron beam grit / thermal jitter
      if (jitter > 0.001) {
        const jSeed = i * 0.017 + timeSec * 47.0;
        const jx = (hash1(jSeed) - 0.5) * 2.0;
        const jy = (hash1(jSeed + 19.3) - 0.5) * 2.0;
        const jAmp = jitter * (0.045 + transient * 0.065);
        px += jx * jAmp;
        py += jy * jAmp;
      }

      // 8. Bitcrush / Sample-and-Hold quantize
      if (stepHold > 1) {
        if (i % stepHold === 0) {
          heldX = px;
          heldY = py;
        } else {
          px = heldX;
          py = heldY;
        }
      }
      if (quantSteps > 0) {
        px = Math.round(px * quantSteps) / quantSteps;
        py = Math.round(py * quantSteps) / quantSteps;
      }

      // 9. Kaleido / Symmetry Fold
      if (folds > 1) {
        const mx = px * mirrorSign;
        const fx = mx * foldCos - py * foldSin;
        const fy = mx * foldSin + py * foldCos;
        px = fx;
        py = fy;
      }

      // 10. Continuous 100kHz Analytical Swept Electron Arc + Comet Tail
      let beamBoost = 1.0;
      if (tracerMix > 0.01) {
        const rawBehind = normPhase - u;
        const behind = rawBehind < 0 ? rawBehind + 1.0 : rawBehind;
        let arcGlow = 0.0;
        if (behind <= sweepSpan) {
          // Every point physically swept between prevBeamPhase and beamPhase forms one unbroken hot arc
          const subAge = behind * invSweepSpan; // 0 = leading wavefront, 1 = trailing start of this frame
          const waveFrontBoost = subAge < 0.08 ? 0.55 * (1.0 - subAge * 12.5) : 0.0;
          arcGlow = fastExpNeg(subAge * decayK) * 1.85 + waveFrontBoost;
        } else {
          const tailAge = behind - sweepSpan;
          arcGlow = startDecay * fastExpNeg(tailAge * invTracerTail);
        }
        beamBoost = (1.0 - tracerMix * 0.78) + tracerMix * arcGlow;
        if (f === 0 && behind < bestSpotDist) {
          bestSpotDist = behind;
          bestSpotX = px;
          bestSpotY = py;
        }
      }

      outPosX[writeIdx] = px;
      outPosY[writeIdx] = py;
      outEnergy[writeIdx] = Math.max(0.08, Math.min(3.8, (0.45 + lum * 0.65 + edg * 0.4 + transient * 0.55) * beamBoost));
      const rawJump = target.jump[i] ? 1 : 0;
      const keepFlyback = retraceGlitch > 0.05 && hash1(i * 0.31 + timeSec * 12) < retraceGlitch ? 0 : rawJump;
      outJump[writeIdx] = i === 0 || (pointStride > 1 && rawJump) ? 1 : keepFlyback;
      writeIdx += 1;
    }
  }

  if (outSpot) {
    outSpot.active = tracerMix > 0.05 && writeIdx > 0;
    outSpot.x = bestSpotX;
    outSpot.y = bestSpotY;
  }

  return writeIdx;
}
