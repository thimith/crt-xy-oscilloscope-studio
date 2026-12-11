import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampParamDecimals,
  formatParamBoxValue,
  resolveDigitStep,
  stepNumericInputText
} from '../public/digitInput.js';

test('clampParamDecimals supports up to 4 decimals cleanly within bounds', () => {
  assert.equal(clampParamDecimals('0.12345', { min: 0, max: 1 }), 0.1235);
  assert.equal(clampParamDecimals('-0.9999', { min: -1, max: 1 }), -0.9999);
  assert.equal(clampParamDecimals('42.9', { min: 1, max: 100, integer: true }), 43);
  assert.equal(clampParamDecimals('not-a-number', { min: 0, max: 1 }), null);
});

test('formatParamBoxValue preserves 4-decimal user entries cleanly', () => {
  assert.equal(formatParamBoxValue(0.5), '0.50');
  assert.equal(formatParamBoxValue(0.1234), '0.1234');
  assert.equal(formatParamBoxValue(12, { integer: true }), '12');
});

test('stepNumericInputText increments and decrements the exact selected digit across 4 decimals', () => {
  // Select the 4th decimal digit ('4' at index 5 in "0.1234") -> step 0.0001
  const s1 = stepNumericInputText('0.1234', 5, 6, +1, { min: -2, max: 2 });
  assert.equal(s1.value, 0.1235);
  assert.equal(s1.text, '0.1235');
  assert.equal(s1.selStart, 5);
  assert.equal(s1.selEnd, 6);

  // Select the tens digit ('1' at index 0 in "12.34") -> step 10, keeping cursor locked on fractional tens/units cleanly
  const s2 = stepNumericInputText('12.34', 0, 1, -1, { min: -180, max: 180 });
  assert.equal(s2.value, 2.34);
  assert.equal(s2.text, '2.34');

  // Crossing 9 -> 10 on units digit keeps selection on units digit!
  const s3 = stepNumericInputText('9.50', 0, 1, +1, { min: 0, max: 100 });
  assert.equal(s3.value, 10.5);
  assert.equal(s3.text, '10.50');
  assert.equal(s3.text.slice(s3.selStart, s3.selEnd), '0');

  // Select 3rd decimal digit ('0' at index 4 in "0.000") -> step 0.001
  const info = resolveDigitStep('0.000', 4, 5);
  assert.ok(Math.abs(info.stepUnit - 0.001) < 1e-9);
});
