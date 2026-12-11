/**
 * Image-to-Oscilloscope Vectorizer & Point Cloud Extractor + Built-in Procedural Targets.
 * Converts uploaded images or procedural geometry into ordered XY contour traces,
 * dense halftone point clouds, or Rutt-Etra raster scanline slices.
 */

export const BUILTIN_TARGETS = [
  { id: 'pure-xy', label: 'Pure Audio XY (No Image)' },
  { id: 'sacred-flower', label: 'Sacred Flower Rings (CRT Homage)' },
  { id: 'glitch-skull', label: 'Cyber Totem / Skull Vector' },
  { id: 'torus-lattice', label: '3D Torus Wire Lattice' },
  { id: 'halftone-eye', label: 'Surveillance Iris Grid' }
];

export const TRACE_MODES = [
  { id: 'edges', label: 'Sobel Edge Contour Trace' },
  { id: 'halftone', label: 'Luma Point Cloud Stipple' },
  { id: 'scanlines', label: 'Rutt-Etra Scanline Slices' },
  { id: 'contour-rings', label: 'Iso-Luma Topographic Bands' },
  { id: 'mixed', label: 'Edges + Fill Points Hybrid' }
];

/**
 * Generates normalized procedural point buffers without DOM dependencies
 * (works identically in browser and Node tests).
 */
export function generateProceduralTarget(targetId = 'sacred-flower', count = 12000) {
  const n = Math.max(256, Math.min(48000, Math.round(count)));
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  const luma = new Float32Array(n);
  const edge = new Float32Array(n);
  const nx = new Float32Array(n);
  const ny = new Float32Array(n);
  const jump = new Uint8Array(n);

  if (targetId === 'sacred-flower') {
    // Seed-of-Life interlocking phosphor rings (matches the Tektronix CRT photo)
    const rings = 7; // 1 center + 6 outer
    const perRing = Math.floor(n / rings);
    const orbitR = 0.27;
    const circleR = 0.285;
    let idx = 0;

    for (let r = 0; r < rings; r += 1) {
      const cx = r === 0 ? 0 : Math.cos(((r - 1) / 6) * Math.PI * 2) * orbitR;
      const cy = r === 0 ? 0 : Math.sin(((r - 1) / 6) * Math.PI * 2) * orbitR;
      const seg = r === rings - 1 ? n - idx : perRing;

      for (let i = 0; i < seg; i += 1) {
        const t = (i / Math.max(1, seg - 1)) * Math.PI * 2;
        const px = cx + Math.cos(t) * circleR;
        const py = cy + Math.sin(t) * circleR;
        x[idx] = px;
        y[idx] = py;
        luma[idx] = 0.95;
        edge[idx] = 1.0;
        nx[idx] = Math.cos(t);
        ny[idx] = Math.sin(t);
        jump[idx] = i === 0 ? 1 : 0;
        idx += 1;
      }
    }
    return { width: 512, height: 512, count: n, x, y, luma, edge, nx, ny, jump, sourceRgba: null };
  }

  if (targetId === 'torus-lattice') {
    const uLoops = 18;
    const perLoop = Math.floor(n / uLoops);
    const R = 0.5;
    const r = 0.24;
    let idx = 0;
    for (let u = 0; u < uLoops; u += 1) {
      const phi = (u / uLoops) * Math.PI * 2;
      const seg = u === uLoops - 1 ? n - idx : perLoop;
      for (let i = 0; i < seg; i += 1) {
        const theta = (i / Math.max(1, seg - 1)) * Math.PI * 2;
        const x3 = (R + r * Math.cos(theta)) * Math.cos(phi);
        const y3 = (R + r * Math.cos(theta)) * Math.sin(phi);
        const z3 = r * Math.sin(theta);
        // isometric projection
        const px = x3 * 0.85 - z3 * 0.25;
        const py = y3 * 0.58 + z3 * 0.72;
        const depth = 0.5 + 0.5 * ((z3 / r + 1) * 0.5);
        x[idx] = px;
        y[idx] = py;
        luma[idx] = depth;
        edge[idx] = 0.65 + 0.35 * depth;
        nx[idx] = Math.cos(phi);
        ny[idx] = Math.sin(theta);
        jump[idx] = i === 0 ? 1 : 0;
        idx += 1;
      }
    }
    return { width: 512, height: 512, count: n, x, y, luma, edge, nx, ny, jump, sourceRgba: null };
  }

  if (targetId === 'halftone-eye') {
    const rings = 22;
    const perRing = Math.floor(n / rings);
    let idx = 0;
    for (let r = 0; r < rings; r += 1) {
      const rad = 0.08 + (r / (rings - 1)) * 0.72;
      const seg = r === rings - 1 ? n - idx : perRing;
      for (let i = 0; i < seg; i += 1) {
        const t = (i / Math.max(1, seg - 1)) * Math.PI * 2;
        const eyelidPinch = 1.0 - 0.38 * Math.pow(Math.abs(Math.sin(t)), 1.6);
        const px = Math.cos(t) * rad;
        const py = Math.sin(t) * rad * (r > 11 ? eyelidPinch : 1.0);
        const irisFiber = 0.55 + 0.45 * Math.sin(t * 24 + r * 0.9);
        x[idx] = px;
        y[idx] = py;
        luma[idx] = r >= 3 && r <= 12 ? irisFiber : 0.85;
        edge[idx] = r % 3 === 0 ? 1.0 : 0.55;
        nx[idx] = Math.cos(t);
        ny[idx] = Math.sin(t);
        jump[idx] = i === 0 ? 1 : 0;
        idx += 1;
      }
    }
    return { width: 512, height: 512, count: n, x, y, luma, edge, nx, ny, jump, sourceRgba: null };
  }

  if (targetId === 'glitch-skull') {
    // Multi-contour brutalist vector mask: cranium dome, brow ridge, hollow sockets, teeth grille
    const segments = [
      // Cranium outline
      (t) => {
        const a = t * Math.PI * 2;
        const jaw = Math.sin(a) < -0.25 ? 0.56 : 0.76;
        return [Math.cos(a) * jaw, Math.sin(a) * 0.78 + 0.06, 1.0];
      },
      // Left eye socket
      (t) => {
        const a = t * Math.PI * 2;
        return [-0.25 + Math.cos(a) * 0.16, 0.12 + Math.sin(a) * 0.13, 0.95];
      },
      // Right eye socket
      (t) => {
        const a = t * Math.PI * 2;
        return [0.25 + Math.cos(a) * 0.16, 0.12 + Math.sin(a) * 0.13, 0.95];
      },
      // Nasal diamond
      (t) => {
        const a = t * Math.PI * 2;
        return [Math.cos(a) * 0.08 * Math.abs(Math.sin(a)), -0.1 + Math.sin(a) * 0.11, 0.85];
      },
      // Teeth grille horizontal + vertical slices
      (t) => {
        const col = Math.floor(t * 9);
        const frac = (t * 9) % 1;
        const tx = -0.32 + (col / 8) * 0.64;
        const ty = -0.45 + frac * 0.18;
        return [tx, ty, 0.9];
      },
      // Halo scanline rings
      (t) => {
        const a = t * Math.PI * 2;
        return [Math.cos(a) * 0.88, Math.sin(a) * 0.88, 0.5];
      }
    ];
    const perSeg = Math.floor(n / segments.length);
    let idx = 0;
    for (let s = 0; s < segments.length; s += 1) {
      const fn = segments[s];
      const countSeg = s === segments.length - 1 ? n - idx : perSeg;
      for (let i = 0; i < countSeg; i += 1) {
        const t = i / Math.max(1, countSeg - 1);
        const [px, py, lum] = fn(t);
        x[idx] = px;
        y[idx] = py;
        luma[idx] = lum;
        edge[idx] = 1.0;
        const len = Math.hypot(px, py) || 1;
        nx[idx] = px / len;
        ny[idx] = py / len;
        jump[idx] = i === 0 ? 1 : 0;
        idx += 1;
      }
    }
    return { width: 512, height: 512, count: n, x, y, luma, edge, nx, ny, jump, sourceRgba: null };
  }

  // Default pure-xy unit circle seed
  for (let i = 0; i < n; i += 1) {
    const t = (i / Math.max(1, n - 1)) * Math.PI * 2;
    x[i] = Math.cos(t) * 0.55;
    y[i] = Math.sin(t) * 0.55;
    luma[i] = 1.0;
    edge[i] = 1.0;
    nx[i] = Math.cos(t);
    ny[i] = Math.sin(t);
    jump[i] = i === 0 ? 1 : 0;
  }
  return { width: 512, height: 512, count: n, x, y, luma, edge, nx, ny, jump, sourceRgba: null };
}

/**
 * Extracts ordered oscilloscope beam vertices / point cloud samples from RGBA pixels.
 * Pure JS function operating on RGBA bytes so it can be unit-tested in Node cleanly.
 */
export function extractPointsFromImageData(
  rgba,
  width,
  height,
  {
    traceMode = 'edges',
    maxPoints = 16000,
    threshold = 0.22,
    invert = false,
    contrast = 1.15,
    scanLineCount = 96
  } = {}
) {
  const targetCount = Math.max(256, Math.min(48000, Math.round(maxPoints)));
  if (!rgba || width < 4 || height < 4) {
    return generateProceduralTarget('pure-xy', targetCount);
  }

  const totalPixels = width * height;
  const lumGrid = new Float32Array(totalPixels);
  for (let i = 0; i < totalPixels; i += 1) {
    const off = i * 4;
    const alpha = (rgba[off + 3] ?? 255) / 255;
    let l = (0.299 * rgba[off] + 0.587 * rgba[off + 1] + 0.114 * rgba[off + 2]) / 255;
    l *= alpha;
    if (invert) l = 1 - l;
    l = Math.max(0, Math.min(1, (l - 0.5) * contrast + 0.5));
    lumGrid[i] = l;
  }

  // Sobel gradient magnitude + normal field
  const gradMag = new Float32Array(totalPixels);
  const gradNx = new Float32Array(totalPixels);
  const gradNy = new Float32Array(totalPixels);
  let maxGrad = 0.001;

  for (let py = 1; py < height - 1; py += 1) {
    const row = py * width;
    for (let px = 1; px < width - 1; px += 1) {
      const i = row + px;
      const tl = lumGrid[i - width - 1];
      const tc = lumGrid[i - width];
      const tr = lumGrid[i - width + 1];
      const ml = lumGrid[i - 1];
      const mr = lumGrid[i + 1];
      const bl = lumGrid[i + width - 1];
      const bc = lumGrid[i + width];
      const br = lumGrid[i + width + 1];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.hypot(gx, gy);
      gradMag[i] = mag;
      if (mag > 0.0001) {
        gradNx[i] = gx / mag;
        gradNy[i] = -gy / mag; // flip Y for Cartesian space
        if (mag > maxGrad) maxGrad = mag;
      }
    }
  }

  for (let i = 0; i < totalPixels; i += 1) {
    gradMag[i] = Math.min(1, gradMag[i] / Math.max(0.2, maxGrad * 0.65));
  }

  // Mode 1: Rutt-Etra horizontal scanlines
  if (traceMode === 'scanlines') {
    const lines = Math.max(16, Math.min(180, Math.round(scanLineCount)));
    const cols = Math.max(24, Math.min(360, Math.floor(targetCount / lines)));
    const actualCount = lines * cols;
    const x = new Float32Array(actualCount);
    const y = new Float32Array(actualCount);
    const luma = new Float32Array(actualCount);
    const edge = new Float32Array(actualCount);
    const nx = new Float32Array(actualCount);
    const ny = new Float32Array(actualCount);
    const jump = new Uint8Array(actualCount);

    let idx = 0;
    for (let r = 0; r < lines; r += 1) {
      const v = r / Math.max(1, lines - 1);
      const py = Math.min(height - 1, Math.floor(v * (height - 1)));
      const serpentine = r % 2 === 1;
      for (let c = 0; c < cols; c += 1) {
        const u = serpentine ? 1 - c / Math.max(1, cols - 1) : c / Math.max(1, cols - 1);
        const px = Math.min(width - 1, Math.floor(u * (width - 1)));
        const pIdx = py * width + px;
        x[idx] = u * 1.8 - 0.9;
        y[idx] = (1 - v) * 1.6 - 0.8;
        luma[idx] = lumGrid[pIdx];
        edge[idx] = gradMag[pIdx];
        nx[idx] = gradNx[pIdx];
        ny[idx] = gradNy[pIdx] || 1;
        jump[idx] = c === 0 ? 1 : 0;
        idx += 1;
      }
    }
    return { width, height, count: actualCount, x, y, luma, edge, nx, ny, jump };
  }

  // Collect candidate points for Edges, Halftone, Contour Rings, or Mixed
  const candX = [];
  const candY = [];
  const candLuma = [];
  const candEdge = [];
  const candNx = [];
  const candNy = [];

  const thresh = Math.max(0.03, Math.min(0.92, threshold));
  const step = Math.max(1, Math.floor(Math.sqrt(totalPixels / Math.max(targetCount * 1.2, 2000))));

  // Simple deterministic Bayer 4x4 threshold matrix for gritty halftone dithering
  const bayer4 = [
    0 / 16, 8 / 16, 2 / 16, 10 / 16,
    12 / 16, 4 / 16, 14 / 16, 6 / 16,
    3 / 16, 11 / 16, 1 / 16, 9 / 16,
    15 / 16, 7 / 16, 13 / 16, 5 / 16
  ];

  for (let py = 1; py < height - 1; py += step) {
    for (let px = 1; px < width - 1; px += step) {
      const i = py * width + px;
      const g = gradMag[i];
      const l = lumGrid[i];
      let keep = false;

      if (traceMode === 'edges') {
        keep = g >= thresh;
      } else if (traceMode === 'halftone') {
        const b = bayer4[(py & 3) * 4 + (px & 3)];
        keep = l > thresh * 0.4 && l > b * 0.92;
      } else if (traceMode === 'contour-rings') {
        const band = Math.abs(Math.sin(l * Math.PI * 6));
        keep = band < 0.18 || g >= thresh * 1.1;
      } else {
        // mixed
        const b = bayer4[(py & 3) * 4 + (px & 3)];
        keep = g >= thresh * 0.85 || (l > thresh + 0.18 && b < 0.32);
      }

      if (keep) {
        candX.push((px / (width - 1)) * 1.8 - 0.9);
        candY.push((1 - py / (height - 1)) * 1.8 - 0.9);
        candLuma.push(l);
        candEdge.push(g);
        candNx.push(gradNx[i]);
        candNy.push(gradNy[i]);
      }
    }
  }

  if (candX.length < 32) {
    // Fallback: relax criteria to top luminance/gradient grid so stage is never blank
    const fallbackStep = Math.max(2, Math.floor(Math.sqrt(totalPixels / Math.min(targetCount, 4096))));
    for (let py = 1; py < height - 1; py += fallbackStep) {
      for (let px = 1; px < width - 1; px += fallbackStep) {
        const i = py * width + px;
        if (lumGrid[i] > 0.1 || gradMag[i] > 0.08) {
          candX.push((px / (width - 1)) * 1.8 - 0.9);
          candY.push((1 - py / (height - 1)) * 1.8 - 0.9);
          candLuma.push(lumGrid[i]);
          candEdge.push(gradMag[i]);
          candNx.push(gradNx[i]);
          candNy.push(gradNy[i]);
        }
      }
    }
  }

  if (candX.length === 0) {
    return generateProceduralTarget('pure-xy', targetCount);
  }

  // Uniform downsample if candidates exceed targetCount
  const rawCount = candX.length;
  const keepIndices = [];
  if (rawCount <= targetCount) {
    for (let i = 0; i < rawCount; i += 1) keepIndices.push(i);
  } else {
    const stride = rawCount / targetCount;
    for (let i = 0; i < targetCount; i += 1) {
      keepIndices.push(Math.min(rawCount - 1, Math.floor(i * stride)));
    }
  }

  // Spatial bucket nearest-neighbor chaining for smooth beam tracing without O(N^2) blowup
  const kCount = keepIndices.length;
  const x = new Float32Array(kCount);
  const y = new Float32Array(kCount);
  const luma = new Float32Array(kCount);
  const edge = new Float32Array(kCount);
  const nx = new Float32Array(kCount);
  const ny = new Float32Array(kCount);
  const jump = new Uint8Array(kCount);

  if (traceMode === 'halftone') {
    for (let i = 0; i < kCount; i += 1) {
      const idx = keepIndices[i];
      x[i] = candX[idx];
      y[i] = candY[idx];
      luma[i] = candLuma[idx];
      edge[i] = candEdge[idx];
      nx[i] = candNx[idx];
      ny[i] = candNy[idx];
      jump[i] = 1;
    }
    return { width, height, count: kCount, x, y, luma, edge, nx, ny, jump };
  }

  // Windowed greedy nearest-neighbor beam path
  const visited = new Uint8Array(kCount);
  const searchWindow = Math.min(180, kCount);
  let cur = 0;
  visited[0] = 1;

  for (let out = 0; out < kCount; out += 1) {
    const srcIdx = keepIndices[cur];
    x[out] = candX[srcIdx];
    y[out] = candY[srcIdx];
    luma[out] = candLuma[srcIdx];
    edge[out] = candEdge[srcIdx];
    nx[out] = candNx[srcIdx];
    ny[out] = candNy[srcIdx];

    if (out === kCount - 1) break;

    let bestPos = -1;
    let bestDistSq = Infinity;
    const cx = x[out];
    const cy = y[out];

    // Check local window around `cur` first, plus periodic unvisited scan
    const start = Math.max(0, cur - searchWindow);
    const end = Math.min(kCount - 1, cur + searchWindow);
    for (let j = start; j <= end; j += 1) {
      if (visited[j]) continue;
      const dx = candX[keepIndices[j]] - cx;
      const dy = candY[keepIndices[j]] - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestPos = j;
      }
    }

    if (bestPos === -1) {
      for (let j = 0; j < kCount; j += 1) {
        if (visited[j]) continue;
        bestPos = j;
        const dx = candX[keepIndices[j]] - cx;
        const dy = candY[keepIndices[j]] - cy;
        bestDistSq = dx * dx + dy * dy;
        break;
      }
    }

    visited[bestPos] = 1;
    jump[out + 1] = bestDistSq > 0.045 ? 1 : 0; // long flyback jump flag
    cur = bestPos;
  }
  jump[0] = 1;

  return { width, height, count: kCount, x, y, luma, edge, nx, ny, jump };
}

/**
 * Browser helper: decodes a File / ImageBitmap into sized RGBA pixels cleanly.
 */
export async function decodeImageFileToRgba(file, maxDim = 320) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const w = Math.max(16, Math.round((img.naturalWidth || img.width) * scale));
    const h = Math.max(16, Math.round((img.naturalHeight || img.height) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    return {
      width: w,
      height: h,
      rgba: imgData.data,
      name: file.name || 'Uploaded Image'
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
