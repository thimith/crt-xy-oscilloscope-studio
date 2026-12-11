import test from 'node:test';
import assert from 'node:assert/strict';
import { ParamModulator } from '../public/paramModulator.js';

function createMockStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v))
  };
}

test('ParamModulator assigns links, evaluates runtime parameters without mutating base state, and persists', () => {
  const mod = new ParamModulator(createMockStorage());
  mod.assignLink('magnetCurl', 'jawOpen', { amount: 0.5, invert: false });
  mod.assignLink('symmetryFold', 'leftHandRaise', { amount: 1.0, invert: false });

  const baseState = { magnetCurl: 0.1, symmetryFold: 1, unaltered: 42 };
  const signals = { jawOpen: 0.8, leftHandRaise: 0.5 };
  const bounds = {
    magnetCurl: { min: -1.5, max: 1.5, integer: false },
    symmetryFold: { min: 1, max: 8, integer: true }
  };

  const out = mod.evaluateState(baseState, signals, bounds);
  // magnetCurl: 0.1 + 0.8 * 0.5 * 3.0 = 1.3
  assert.ok(Math.abs(out.magnetCurl - 1.3) < 0.001);
  // symmetryFold: round(1 + 0.5 * 1.0 * 7) = 5
  assert.equal(out.symmetryFold, 5);
  assert.equal(out.unaltered, 42);
  // Base state remains completely unchanged
  assert.equal(baseState.magnetCurl, 0.1);
  assert.equal(baseState.symmetryFold, 1);

  // Verify persistence
  const reloaded = new ParamModulator(mod.storage);
  assert.equal(reloaded.getLink('magnetCurl').channelId, 'jawOpen');
  assert.equal(reloaded.getLinksForChannel('jawOpen').length, 1);
  reloaded.clearLink('magnetCurl');
  assert.equal(reloaded.getLink('magnetCurl'), null);
});

test('ParamModulator evaluates bipolar opposite-axis channels symmetrically around base value', () => {
  const mod = new ParamModulator(createMockStorage());
  mod.assignLink('tiltY', 'headYawAxis', { amount: 1.0, invert: false });

  const baseState = { tiltY: 0 };
  const bounds = { tiltY: { min: -180, max: 180, integer: true } };

  assert.equal(mod.evaluateState(baseState, { headYawAxis: 0.5 }, bounds).tiltY, 0);
  assert.equal(mod.evaluateState(baseState, { headYawAxis: 1.0 }, bounds).tiltY, 180);
  assert.equal(mod.evaluateState(baseState, { headYawAxis: 0.0 }, bounds).tiltY, -180);
});

test('ParamModulator applies per-link sensitivity scaling finely (<1x) and amplified (>1x)', () => {
  const mod = new ParamModulator(createMockStorage());
  mod.assignLink('tiltX', 'headPitchAxis', { amount: 1.0, sensitivity: 0.4, invert: false });
  mod.assignLink('audioWarp', 'jawOpen', { amount: 1.0, sensitivity: 2.5, invert: false });

  const baseState = { tiltX: 0, audioWarp: 0 };
  const bounds = {
    tiltX: { min: -100, max: 100, integer: true },
    audioWarp: { min: 0, max: 1, integer: false }
  };

  // Full +1.0 pitch tilt with 0.4x sensitivity yields +40 instead of +100
  assert.equal(mod.evaluateState(baseState, { headPitchAxis: 1.0, jawOpen: 0 }, bounds).tiltX, 40);
  // Subtle 0.25 jawOpen with 2.5x sensitivity yields 0.625 warp
  assert.ok(Math.abs(mod.evaluateState(baseState, { headPitchAxis: 0.5, jawOpen: 0.25 }, bounds).audioWarp - 0.625) < 0.001);

  // Turning off link temporarily pauses modulation while retaining settings
  mod.setLinkEnabled('tiltX', false);
  assert.equal(mod.evaluateState(baseState, { headPitchAxis: 1.0, jawOpen: 0.25 }, bounds).tiltX, 0);
  mod.setChannelEnabled('headPitchAxis', true);
  assert.equal(mod.evaluateState(baseState, { headPitchAxis: 1.0, jawOpen: 0.25 }, bounds).tiltX, 40);
});

test('ParamModulator smooth option damps step noise progressively across frames', () => {
  const mod = new ParamModulator(createMockStorage());
  mod.assignLink('audioWarp', 'jawOpen', { amount: 1.0, sensitivity: 1.0, smooth: 0.8 });

  const baseState = { audioWarp: 0 };
  const bounds = { audioWarp: { min: 0, max: 1, integer: false } };

  // Seed filter at 0, then apply sudden noise spike to 1.0
  assert.equal(mod.evaluateState(baseState, { jawOpen: 0 }, bounds, 1 / 60).audioWarp, 0);
  const firstStep = mod.evaluateState(baseState, { jawOpen: 1.0 }, bounds, 1 / 60).audioWarp;
  const secondStep = mod.evaluateState(baseState, { jawOpen: 1.0 }, bounds, 1 / 60).audioWarp;
  assert.ok(firstStep > 0 && firstStep < 0.2, `Expected strong noise damping on first frame, got ${firstStep}`);
  assert.ok(secondStep > firstStep && secondStep < 0.4, `Expected smooth monotonic rise, got ${secondStep}`);
});
