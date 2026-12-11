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
