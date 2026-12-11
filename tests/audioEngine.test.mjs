import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SYNTH_MODES,
  HARMONIC_RATIOS,
  EQ_BAND_PRESETS,
  resolveEqPreset,
  computeAudioMetrics,
  synthesizeScopeSignals,
  ScopeAudioEngine
} from '../public/audioEngine.js';

test('SYNTH_MODES and HARMONIC_RATIOS expose valid options', () => {
  assert.ok(SYNTH_MODES.length >= 4);
  assert.ok(HARMONIC_RATIOS.some((r) => r.id === '3:2'));
});

test('synthesizeScopeSignals outputs finite normalized stereo XY samples and FFT bins', () => {
  for (const mode of SYNTH_MODES.map((m) => m.id)) {
    const out = synthesizeScopeSignals({ mode, timeSec: 1.25, sampleCount: 512, freqCount: 128 });
    assert.equal(out.left.length, 512);
    assert.equal(out.right.length, 512);
    assert.equal(out.freqBins.length, 128);
    let nonZero = 0;
    for (let i = 0; i < 512; i += 1) {
      assert.ok(Number.isFinite(out.left[i]) && out.left[i] >= -1 && out.left[i] <= 1);
      assert.ok(Number.isFinite(out.right[i]) && out.right[i] >= -1 && out.right[i] <= 1);
      if (Math.abs(out.left[i]) > 0.05) nonZero += 1;
    }
    assert.ok(nonZero > 50, `Expected active signal in synth mode ${mode}`);
  }
});

test('computeAudioMetrics calculates bass/mid/high energy and positive onset transients', () => {
  const l = new Float32Array(128).fill(0.5);
  const r = new Float32Array(128).fill(-0.5);
  const freq = new Uint8Array(64).fill(200);
  const m = computeAudioMetrics(l, r, freq, 0.1);
  assert.ok(m.rms > 0.45 && m.rms < 0.55);
  assert.ok(m.bass > 0.7);
  assert.ok(m.transient > 0.3);
});

test('ScopeAudioEngine retains stored audio file across teardown unless forgetLoadedFile is true', () => {
  const engine = new ScopeAudioEngine();
  const fakeFile = { name: 'my-osc-track.wav', size: 1024 };
  engine.setStoredFile(fakeFile);
  assert.equal(engine.hasLoadedFile(), true);
  assert.equal(engine.fileName, 'my-osc-track.wav');

  // Switching away should not clear loaded file
  engine.teardownAudioGraph();
  assert.equal(engine.hasLoadedFile(), true);
  assert.equal(engine.fileName, 'my-osc-track.wav');

  // Explicit clear removes it
  engine.teardownAudioGraph({ forgetLoadedFile: true });
  assert.equal(engine.hasLoadedFile(), false);
});

test('synthesizeScopeSignals supports Dual Wave Synth wavefolding, square shapes, and LFO modulation', () => {
  const sig = synthesizeScopeSignals({
    mode: 'waveshaper',
    waveX: 'square',
    waveY: 'sawtooth',
    wavefold: 1.4,
    ringMod: 0.35,
    lfo1Shape: 'triangle',
    lfo1Target: 'phase',
    lfo1Rate: 2.0,
    lfo1Amount: 0.8,
    timeSec: 1.3,
    sampleCount: 512,
    freqCount: 128
  });
  assert.equal(sig.left.length, 512);
  let peaks = 0;
  for (let i = 0; i < 512; i += 1) {
    if (Math.abs(sig.left[i]) > 0.3) peaks += 1;
  }
  assert.ok(peaks > 100);
});

test('EQ_BAND_PRESETS and computeAudioMetrics isolate kick bass while muting mid/high bands', () => {
  const kickPreset = resolveEqPreset('isolate-kick');
  assert.equal(kickPreset.eqMidGain, 0);
  assert.equal(kickPreset.eqHighGain, 0);
  assert.ok(kickPreset.eqBassGain > 1.2);

  const l = new Float32Array(128).fill(0.4);
  const r = new Float32Array(128).fill(0.4);
  const freq = new Uint8Array(256).fill(210);
  const isolated = computeAudioMetrics(l, r, freq, 0.0, {
    eqLowHz: kickPreset.eqLowHz,
    eqHighHz: kickPreset.eqHighHz,
    eqBassGain: kickPreset.eqBassGain,
    eqMidGain: kickPreset.eqMidGain,
    eqHighGain: kickPreset.eqHighGain,
    kickThreshold: 0.2
  });
  assert.ok(isolated.bass > 0.8 && isolated.kick > 0.7);
  assert.equal(isolated.mid, 0);
  assert.equal(isolated.high, 0);
});
