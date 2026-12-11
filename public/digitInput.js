/**
 * Precision 4-decimal numeric value formatting & cursor-digit ArrowUp/ArrowDown stepping.
 */

export function clampParamDecimals(value, { min = -Infinity, max = Infinity, integer = false } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const clamped = Math.max(min, Math.min(max, num));
  if (integer) return Math.round(clamped) || 0;
  return (Math.round(clamped * 10000) / 10000) || 0;
}

export function formatParamBoxValue(value, { integer = false, minDecimals = 2 } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num)) return integer ? '0' : '0.00';
  if (integer) return String(Math.round(num) || 0);
  const rounded = (Math.round(num * 10000) / 10000) || 0;
  let fixed = rounded.toFixed(4);
  const dotIdx = fixed.indexOf('.');
  while (fixed.length - dotIdx - 1 > minDecimals && fixed.endsWith('0')) {
    fixed = fixed.slice(0, -1);
  }
  return fixed;
}

/**
 * Determine decimal place index (`dotOffset`) and power-of-10 step for the selected/focused digit.
 * Positive `placeFromDot` -> digits left of '.' (1 = 1s, 2 = 10s, ...).
 * Negative `placeFromDot` -> digits right of '.' (-1 = 0.1, -2 = 0.01, -3 = 0.001, -4 = 0.0001).
 */
export function resolveDigitStep(valueStr, selStart = 0, selEnd = selStart, { integer = false, fallbackStep = 0.01 } = {}) {
  const s = String(valueStr || '0');
  const start = Math.max(0, Math.min(s.length, Number(selStart) || 0));
  const end = Math.max(start, Math.min(s.length, Number(selEnd) || 0));

  let digitIdx = -1;
  if (end > start) {
    // Prefer rightmost selected digit if multiple digits were highlighted (e.g. "34" -> 0.01)
    for (let i = end - 1; i >= start; i -= 1) {
      if (s[i] >= '0' && s[i] <= '9') {
        digitIdx = i;
        break;
      }
    }
  } else {
    // Caret with no highlight: prefer digit directly under/right of caret, else left of caret
    if (start < s.length && s[start] >= '0' && s[start] <= '9') {
      digitIdx = start;
    } else if (start > 0 && s[start - 1] >= '0' && s[start - 1] <= '9') {
      digitIdx = start - 1;
    }
  }

  if (digitIdx < 0) {
    const stepUnit = integer ? 1 : fallbackStep;
    const decMatch = /\.\d+/.exec(s);
    const decimals = integer ? 0 : Math.min(4, decMatch ? decMatch[0].length - 1 : 2);
    return { stepUnit, decimals, placeFromDot: null };
  }

  const dotIdx = s.indexOf('.');
  if (dotIdx === -1) {
    let digitsRight = 0;
    for (let i = digitIdx + 1; i < s.length; i += 1) {
      if (s[i] >= '0' && s[i] <= '9') digitsRight += 1;
    }
    return {
      stepUnit: Math.pow(10, digitsRight),
      decimals: 0,
      placeFromDot: digitsRight + 1
    };
  }

  const currentDecimals = Math.min(4, Math.max(0, s.length - dotIdx - 1));
  if (digitIdx < dotIdx) {
    const power = dotIdx - 1 - digitIdx;
    return {
      stepUnit: Math.pow(10, power),
      decimals: currentDecimals,
      placeFromDot: power + 1
    };
  }

  const fracIdx = Math.min(4, digitIdx - dotIdx);
  return {
    stepUnit: Math.pow(10, -fracIdx),
    decimals: Math.min(4, Math.max(currentDecimals, fracIdx)),
    placeFromDot: -fracIdx
  };
}

export function stepNumericInputText(
  valueStr,
  selStart,
  selEnd,
  direction,
  { min = -Infinity, max = Infinity, integer = false, shift = false, fallbackStep = 0.01 } = {}
) {
  const s = String(valueStr || '0');
  const parsed = Number(s);
  const baseVal = Number.isFinite(parsed) ? parsed : 0;
  const info = resolveDigitStep(s, selStart, selEnd, { integer, fallbackStep });
  let stepUnit = info.stepUnit;
  if (integer && stepUnit < 1) stepUnit = 1;
  if (shift && !integer && info.placeFromDot === null) stepUnit *= 0.1;

  const rawNext = baseVal + (direction >= 0 ? 1 : -1) * stepUnit;
  const nextVal = clampParamDecimals(rawNext, { min, max, integer });
  if (nextVal === null) return null;

  const nextText = integer
    ? String(nextVal)
    : nextVal.toFixed(Math.min(4, Math.max(2, info.decimals)));

  let nextSelStart = selStart;
  let nextSelEnd = selEnd;
  const hadSelection = selEnd > selStart;

  if (info.placeFromDot !== null) {
    const newDotIdx = nextText.indexOf('.');
    const targetCharIdx =
      newDotIdx === -1
        ? nextText.length - info.placeFromDot
        : info.placeFromDot > 0
          ? newDotIdx - info.placeFromDot
          : newDotIdx - info.placeFromDot;
    const clampedIdx = Math.max(0, Math.min(nextText.length - 1, targetCharIdx));
    if (hadSelection) {
      nextSelStart = clampedIdx;
      nextSelEnd = Math.min(nextText.length, clampedIdx + 1);
    } else {
      nextSelStart = clampedIdx;
      nextSelEnd = clampedIdx;
    }
  } else if (!hadSelection) {
    nextSelStart = nextText.length;
    nextSelEnd = nextText.length;
  }

  return { text: nextText, value: nextVal, selStart: nextSelStart, selEnd: nextSelEnd };
}
