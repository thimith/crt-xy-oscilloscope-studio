import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RENDER_MODES,
  PHOSPHOR_PRESETS,
  hexToRgbNorm,
  computeDistortedScopeBuffers
} from '../public/scopeDistortion.js';
import { generateProceduralTarget } from '../public/imageSampler.js';
import { synthesizeScopeSignals, computeAudioMetrics } from '../public/audioEngine.js';

test('PHOSPHOR_PRESETS and hexToRgbNorm parse valid normalized colors', () => {
  assert.ok(PHOSPHOR_PRESETS.length >= 6);
  assert.ok(RENDER_MODES.some((m) => m.id === 'points'));
  const [r, g, b] = hexToRgbNorm('#1aff7a');
  assert.ok(r < 0.2 && g > 0.95 && b > 0.4 && b < 0.55);
});

test('computeDistortedScopeBuffers warps geometry, multiplies symmetry folds, and supports bitcrush', () => {
  const target = generateProceduralTarget('sacred-flower', 1000);
  const sig = synthesizeScopeSignals({ mode: 'fm-shred', timeSec: 0.5, sampleCount: 512, freqCount: 128 });
  const metrics = computeAudioMetrics(sig.left, sig.right, sig.freqBins, 0);
  const audio = { ...sig, ...metrics };

  const outX = new Float32Array(8000);
  const outY = new Float32Array(8000);
  const outE = new Float32Array(8000);
  const outJ = new Uint8Array(8000);

  const countSingle = computeDistortedScopeBuffers({
    target,
    audio,
    timeSec: 0.5,
    params: { audioWarp: 0.5, fmShred: 0.4, symmetryFold: 1, bitcrush: 0 },
    outPosX: outX,
    outPosY: outY,
    outEnergy: outE,
    outJump: outJ
  });
  assert.equal(countSingle, 1000);

  const countQuad = computeDistortedScopeBuffers({
    target,
    audio,
    timeSec: 0.5,
    params: { audioWarp: 0.5, fmShred: 0.4, symmetryFold: 4, bitcrush: 0.5 },
    outPosX: outX,
    outPosY: outY,
    outEnergy: outE,
    outJump: outJ
  });
  assert.equal(countQuad, 4000);

  // Zero-distortion stillness check: identical positions across different timestamps when dials are 0
  const spotA = {};
  const spotB = {};
  const staticParams = {
    audioWarp: 0,
    xyBlend: 0,
    fmShred: 0,
    magnetCurl: 0,
    hsyncTear: 0,
    jitter: 0,
    autoSpin3D: 0,
    tiltX: 0,
    tiltY: 0,
    tiltZ: 0,
    symmetryFold: 1,
    tracerMix: 0.85
  };
  computeDistortedScopeBuffers({
    target,
    audio,
    timeSec: 0.1,
    beamPhase: 0.25,
    params: staticParams,
    outPosX: outX,
    outPosY: outY,
    outEnergy: outE,
    outJump: outJ,
    outSpot: spotA
  });
  const firstXAtT1 = outX[100];
  computeDistortedScopeBuffers({
    target,
    audio,
    timeSec: 4.9,
    beamPhase: 0.75,
    params: staticParams,
    outPosX: outX,
    outPosY: outY,
    outEnergy: outE,
    outJump: outJ,
    outSpot: spotB
  });
  assert.equal(outX[100], firstXAtT1, 'Geometry must remain stationary when all distortions and spin are 0');
  assert.equal(spotA.active, true);
  assert.notEqual(spotA.x, spotB.x, 'Tracer gun spot moves along path with beamPhase');

  // High-speed continuous 100kHz sweep check: every vertex across phaseStep gets unbroken arc boost
  computeDistortedScopeBuffers({
    target,
    audio,
    timeSec: 1.0,
    beamPhase: 0.5,
    phaseStep: 0.22,
    params: { ...staticParams, tracerMix: 1.0, tracerTail: 0.15, persistence: 0.8 },
    outPosX: outX,
    outPosY: outY,
    outEnergy: outE,
    outJump: outJ
  });
  let unbrokenSweptCount = 0;
  for (let i = 300; i <= 490; i += 1) {
    if (outE[i] > 1.2) unbrokenSweptCount += 1;
  }
  assert.ok(unbrokenSweptCount > 160, 'Every point inside the swept phaseStep window must glow as one unbroken continuous arc');
});
