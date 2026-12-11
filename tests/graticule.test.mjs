import test from 'node:test';
import assert from 'node:assert/strict';
import { GRATICULE_STYLES, computeGraticuleGeometry, renderGraticule } from '../public/graticule.js';

test('computeGraticuleGeometry and renderGraticule draw cleanly without errors across styles', () => {
  const geom = computeGraticuleGeometry('tektronix', 1000, 800, 10);
  assert.equal(geom.cols, 10);
  assert.equal(geom.rows, 8);

  let strokes = 0;
  let rects = 0;
  let texts = 0;
  const fakeCtx = {
    clearRect() {},
    save() {},
    restore() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    setLineDash() {},
    stroke() { strokes += 1; },
    strokeRect() { rects += 1; },
    fillRect() { rects += 1; },
    fillText() { texts += 1; },
    globalAlpha: 1,
    strokeStyle: '#fff',
    fillStyle: '#fff',
    lineWidth: 1,
    font: '',
    textBaseline: 'top',
    textAlign: 'left'
  };

  for (const s of GRATICULE_STYLES.map((item) => item.id)) {
    renderGraticule(fakeCtx, 1000, 800, { gridStyle: s, gridOpacity: 0.4 });
  }
  assert.ok(strokes > 0 && rects > 0 && texts > 0);
});
