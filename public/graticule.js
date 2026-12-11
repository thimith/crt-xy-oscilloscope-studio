/**
 * Precision CRT Oscilloscope Overlay Grid (Graticule) Renderer.
 * Renders Tektronix 10x8 divided graticule + tick crosshairs, polar radar rings,
 * precision dot matrix, or brutalist crosshair calibration lines over the WebGL2 CRT.
 */

export const GRATICULE_STYLES = [
  { id: 'tektronix', label: 'Tektronix 10x8 Graticule' },
  { id: 'radar', label: 'Polar Vector Rings' },
  { id: 'dot-matrix', label: 'Precision Dot Matrix' },
  { id: 'brutalist', label: 'Brutalist Telemetry Crosshair' },
  { id: 'off', label: 'Grid Off' }
];

export function computeGraticuleGeometry(style, width, height, divisions = 10) {
  const safeDiv = Math.max(4, Math.min(24, Math.round(divisions)));
  const margin = Math.round(Math.min(width, height) * 0.045);
  const w = Math.max(32, width - margin * 2);
  const h = Math.max(32, height - margin * 2);
  const x0 = margin;
  const y0 = margin;
  const cx = x0 + w * 0.5;
  const cy = y0 + h * 0.5;
  const rows = Math.max(4, Math.round(safeDiv * (h / Math.max(1, w))));

  return {
    style,
    x0,
    y0,
    w,
    h,
    cx,
    cy,
    cols: safeDiv,
    rows,
    stepX: w / safeDiv,
    stepY: h / rows
  };
}

export function renderGraticule(ctx, width, height, options = {}) {
  if (!ctx || width < 4 || height < 4) return;
  ctx.clearRect(0, 0, width, height);

  const style = options.gridStyle || 'tektronix';
  if (style === 'off') return;

  const opacity = Math.max(0, Math.min(1, options.gridOpacity ?? 0.36));
  if (opacity <= 0.005) return;

  const color = options.gridColor || '#38ff9c';
  const showLabels = options.gridLabels !== false;
  const geom = computeGraticuleGeometry(style, width, height, options.gridDivisions ?? 10);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1;

  if (style === 'tektronix') {
    // Outer calibrated bezel box
    ctx.globalAlpha = opacity * 0.9;
    ctx.strokeRect(geom.x0 + 0.5, geom.y0 + 0.5, geom.w, geom.h);

    // Major division lines
    ctx.globalAlpha = opacity * 0.42;
    ctx.beginPath();
    for (let c = 1; c < geom.cols; c += 1) {
      const gx = Math.round(geom.x0 + c * geom.stepX) + 0.5;
      ctx.moveTo(gx, geom.y0);
      ctx.lineTo(gx, geom.y0 + geom.h);
    }
    for (let r = 1; r < geom.rows; r += 1) {
      const gy = Math.round(geom.y0 + r * geom.stepY) + 0.5;
      ctx.moveTo(geom.x0, gy);
      ctx.lineTo(geom.x0 + geom.w, gy);
    }
    ctx.stroke();

    // Minor 0.2 subdiv tick marks along X=0 and Y=0 crosshairs
    ctx.globalAlpha = opacity * 0.85;
    ctx.beginPath();
    const tickLen = 4.5;
    const totalXTicks = geom.cols * 5;
    for (let i = 1; i < totalXTicks; i += 1) {
      const tx = geom.x0 + (i / totalXTicks) * geom.w;
      ctx.moveTo(tx, geom.cy - tickLen);
      ctx.lineTo(tx, geom.cy + tickLen);
    }
    const totalYTicks = geom.rows * 5;
    for (let i = 1; i < totalYTicks; i += 1) {
      const ty = geom.y0 + (i / totalYTicks) * geom.h;
      ctx.moveTo(geom.cx - tickLen, ty);
      ctx.lineTo(geom.cx + tickLen, ty);
    }
    // Center X/Y axes
    ctx.moveTo(geom.x0, Math.round(geom.cy) + 0.5);
    ctx.lineTo(geom.x0 + geom.w, Math.round(geom.cy) + 0.5);
    ctx.moveTo(Math.round(geom.cx) + 0.5, geom.y0);
    ctx.lineTo(Math.round(geom.cx) + 0.5, geom.y0 + geom.h);
    ctx.stroke();
  } else if (style === 'radar') {
    const maxR = Math.min(geom.w, geom.h) * 0.48;
    const rings = Math.max(3, Math.floor(geom.cols * 0.5));
    ctx.globalAlpha = opacity * 0.55;
    for (let i = 1; i <= rings; i += 1) {
      ctx.beginPath();
      ctx.arc(geom.cx, geom.cy, (i / rings) * maxR, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Spokes every 30 degrees
    ctx.globalAlpha = opacity * 0.4;
    ctx.beginPath();
    for (let a = 0; a < 12; a += 1) {
      const ang = (a / 12) * Math.PI * 2;
      ctx.moveTo(geom.cx, geom.cy);
      ctx.lineTo(geom.cx + Math.cos(ang) * maxR, geom.cy + Math.sin(ang) * maxR);
    }
    ctx.stroke();
  } else if (style === 'dot-matrix') {
    ctx.globalAlpha = opacity * 0.85;
    for (let r = 0; r <= geom.rows; r += 1) {
      for (let c = 0; c <= geom.cols; c += 1) {
        const dx = geom.x0 + c * geom.stepX;
        const dy = geom.y0 + r * geom.stepY;
        const isCenter = c === Math.floor(geom.cols / 2) || r === Math.floor(geom.rows / 2);
        const size = isCenter ? 2.4 : 1.5;
        ctx.fillRect(dx - size * 0.5, dy - size * 0.5, size, size);
      }
    }
  } else if (style === 'brutalist') {
    ctx.globalAlpha = opacity * 0.78;
    const br = 22;
    ctx.beginPath();
    // 4 heavy corner brackets
    ctx.moveTo(geom.x0, geom.y0 + br);
    ctx.lineTo(geom.x0, geom.y0);
    ctx.lineTo(geom.x0 + br, geom.y0);

    ctx.moveTo(geom.x0 + geom.w - br, geom.y0);
    ctx.lineTo(geom.x0 + geom.w, geom.y0);
    ctx.lineTo(geom.x0 + geom.w, geom.y0 + br);

    ctx.moveTo(geom.x0, geom.y0 + geom.h - br);
    ctx.lineTo(geom.x0, geom.y0 + geom.h);
    ctx.lineTo(geom.x0 + br, geom.y0 + geom.h);

    ctx.moveTo(geom.x0 + geom.w - br, geom.y0 + geom.h);
    ctx.lineTo(geom.x0 + geom.w, geom.y0 + geom.h);
    ctx.lineTo(geom.x0 + geom.w, geom.y0 + geom.h - br);

    // Center crosshair gap
    ctx.moveTo(geom.cx - 48, geom.cy);
    ctx.lineTo(geom.cx - 10, geom.cy);
    ctx.moveTo(geom.cx + 10, geom.cy);
    ctx.lineTo(geom.cx + 48, geom.cy);
    ctx.moveTo(geom.cx, geom.cy - 48);
    ctx.lineTo(geom.cx, geom.cy - 10);
    ctx.moveTo(geom.cx, geom.cy + 10);
    ctx.lineTo(geom.cx, geom.cy + 48);
    ctx.stroke();

    // Dashed diagonals
    ctx.globalAlpha = opacity * 0.28;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(geom.x0, geom.y0);
    ctx.lineTo(geom.x0 + geom.w, geom.y0 + geom.h);
    ctx.moveTo(geom.x0 + geom.w, geom.y0);
    ctx.lineTo(geom.x0, geom.y0 + geom.h);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (showLabels) {
    ctx.globalAlpha = Math.min(0.85, opacity * 1.15);
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textBaseline = 'top';
    ctx.fillText('CH1:X-IN  XY-MODE', geom.x0 + 8, geom.y0 + 7);
    ctx.textAlign = 'right';
    ctx.fillText(options.telemetryText || 'PHOSPHOR P31 // DC COUPLED', geom.x0 + geom.w - 8, geom.y0 + 7);
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${geom.cols}x${geom.rows} DIV`, geom.x0 + geom.w - 8, geom.y0 + geom.h - 6);
    ctx.textAlign = 'left';
    ctx.fillText(options.sourceLabel || 'OSC // WEBGL2', geom.x0 + 8, geom.y0 + geom.h - 6);
  }

  ctx.restore();
}
