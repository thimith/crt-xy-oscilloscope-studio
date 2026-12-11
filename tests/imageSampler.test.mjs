import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_TARGETS,
  TRACE_MODES,
  generateProceduralTarget,
  extractPointsFromImageData
} from '../public/imageSampler.js';

test('generateProceduralTarget produces expected ring & jump structures for all targets', () => {
  for (const target of BUILTIN_TARGETS) {
    const res = generateProceduralTarget(target.id, 4096);
    assert.equal(res.count, 4096);
    assert.equal(res.x.length, 4096);
    assert.equal(res.jump[0], 1);
    let finite = 0;
    for (let i = 0; i < res.count; i += 1) {
      if (Number.isFinite(res.x[i]) && Number.isFinite(res.y[i])) finite += 1;
    }
    assert.equal(finite, 4096);
  }
});

test('extractPointsFromImageData extracts edges, halftone points, and scanlines cleanly from RGBA buffer', () => {
  const w = 64;
  const h = 64;
  const rgba = new Uint8ClampedArray(w * h * 4);
  // Draw bright high-contrast centered box
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      const inside = x >= 16 && x <= 48 && y >= 16 && y <= 48 ? 255 : 0;
      rgba[idx] = inside;
      rgba[idx + 1] = inside;
      rgba[idx + 2] = inside;
      rgba[idx + 3] = 255;
    }
  }

  for (const mode of TRACE_MODES.map((m) => m.id)) {
    const pts = extractPointsFromImageData(rgba, w, h, {
      traceMode: mode,
      maxPoints: 2048,
      threshold: 0.2,
      scanLineCount: 24
    });
    assert.ok(pts.count > 100, `Expected >100 extracted points for trace mode ${mode}`);
    assert.equal(pts.x.length, pts.count);
    assert.equal(pts.y.length, pts.count);
    assert.equal(pts.jump[0], 1);
  }
});
