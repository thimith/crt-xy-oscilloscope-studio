/**
 * Wavefront .OBJ 3D Object Loader, Eulerian Wireframe Chainer,
 * and Procedural 3D Mesh Generators for XY Oscilloscope Tracing.
 * Normalized into [-0.85, 0.85]^3 object coordinates with surface normals.
 */

export const BUILTIN_3D_TARGETS = [
  { id: '__gnm_live_face__', label: '3D: Google GNM Live Face (Webcam v4.0)' },
  { id: 'obj-cube', label: '3D Hypercube / Box Lattice (.OBJ)' },
  { id: 'obj-icosahedron', label: '3D Icosahedron Sphere (.OBJ)' },
  { id: 'obj-torus', label: '3D Torus Mesh (.OBJ)' },
  { id: 'obj-pyramid', label: '3D Dual Pyramid / Crystal (.OBJ)' },
  { id: 'obj-helix', label: '3D Double Helix Ribbon (.OBJ)' }
];

export const MESH_SAMPLE_MODES = [
  { id: 'wireframe', label: '3D Wireframe Edge Trace (Beam)' },
  { id: 'dense-edges', label: '3D Dense Edges + Vertices' },
  { id: 'point-cloud', label: '3D Vertex & Surface Point Cloud' }
];

/**
 * Parses standard Wavefront .OBJ text (vertices `v`, lines `l`, faces `f`).
 * Returns centered & unit-normalized vertices and deduplicated wireframe edge index pairs.
 */
export function parseObjText(objText) {
  const rawVerts = [];
  const edgeSet = new Set();
  const edges = [];

  const addEdge = (a, b) => {
    if (a === b || a < 0 || b < 0 || a >= rawVerts.length || b >= rawVerts.length) return;
    const min = a < b ? a : b;
    const max = a < b ? b : a;
    const key = `${min}:${max}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    edges.push([min, max]);
  };

  const resolveIndex = (token) => {
    if (!token) return -1;
    const part = token.split('/')[0];
    const parsed = parseInt(part, 10);
    if (!Number.isFinite(parsed) || parsed === 0) return -1;
    return parsed > 0 ? parsed - 1 : rawVerts.length + parsed;
  };

  const lines = String(objText || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0];

    if (cmd === 'v' && parts.length >= 4) {
      const x = parseFloat(parts[1]);
      const y = parseFloat(parts[2]);
      const z = parseFloat(parts[3]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        rawVerts.push([x, y, z]);
      }
    } else if (cmd === 'f' && parts.length >= 4) {
      const indices = [];
      for (let i = 1; i < parts.length; i += 1) {
        const idx = resolveIndex(parts[i]);
        if (idx >= 0) indices.push(idx);
      }
      for (let i = 0; i < indices.length; i += 1) {
        addEdge(indices[i], indices[(i + 1) % indices.length]);
      }
    } else if (cmd === 'l' && parts.length >= 3) {
      const indices = [];
      for (let i = 1; i < parts.length; i += 1) {
        const idx = resolveIndex(parts[i]);
        if (idx >= 0) indices.push(idx);
      }
      for (let i = 0; i < indices.length - 1; i += 1) {
        addEdge(indices[i], indices[i + 1]);
      }
    }
  }

  if (rawVerts.length === 0) {
    throw new Error('No valid 3D vertices found in .OBJ file.');
  }

  // Center and scale into normalized [-0.75, 0.75] bounding radius
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const [x, y, z] of rawVerts) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-4);
  const normScale = 1.45 / span;

  const vertices = rawVerts.map(([x, y, z]) => [
    (x - cx) * normScale,
    (y - cy) * normScale,
    (z - cz) * normScale
  ]);

  // If mesh has vertices only (point-cloud OBJ without faces/lines), connect nearest neighbors or return vertices cleanly
  if (edges.length === 0 && vertices.length > 1) {
    const stride = Math.max(1, Math.floor(vertices.length / 2400));
    for (let i = 0; i < vertices.length - stride; i += stride) {
      edges.push([i, i + stride]);
    }
  }

  return { vertices, edges };
}

/**
 * Generates built-in procedural 3D OBJ meshes (`{ vertices, edges }`).
 */
export function buildProcedural3DMesh(meshId = 'obj-cube') {
  if (meshId === 'obj-icosahedron') {
    const phi = (1 + Math.sqrt(5)) / 2;
    const raw = [
      [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
      [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
      [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]
    ];
    const vertices = raw.map(([x, y, z]) => {
      const len = Math.hypot(x, y, z) || 1;
      return [(x / len) * 0.72, (y / len) * 0.72, (z / len) * 0.72];
    });
    const faces = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
    ];
    // One subdivision for rich spherical wireframe
    const midCache = new Map();
    const getMid = (a, b) => {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (midCache.has(key)) return midCache.get(key);
      const va = vertices[a], vb = vertices[b];
      const mx = (va[0] + vb[0]) * 0.5;
      const my = (va[1] + vb[1]) * 0.5;
      const mz = (va[2] + vb[2]) * 0.5;
      const len = Math.hypot(mx, my, mz) || 1;
      const idx = vertices.push([(mx / len) * 0.72, (my / len) * 0.72, (mz / len) * 0.72]) - 1;
      midCache.set(key, idx);
      return idx;
    };
    const subFaces = [];
    for (const [a, b, c] of faces) {
      const ab = getMid(a, b);
      const bc = getMid(b, c);
      const ca = getMid(c, a);
      subFaces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    const edgeSet = new Set();
    const edges = [];
    for (const f of subFaces) {
      for (let i = 0; i < 3; i += 1) {
        const a = f[i], b = f[(i + 1) % 3];
        const k = a < b ? `${a}:${b}` : `${b}:${a}`;
        if (!edgeSet.has(k)) {
          edgeSet.add(k);
          edges.push([Math.min(a, b), Math.max(a, b)]);
        }
      }
    }
    return { vertices, edges };
  }

  if (meshId === 'obj-torus') {
    const uSeg = 22;
    const vSeg = 12;
    const R = 0.48;
    const r = 0.22;
    const vertices = [];
    const edges = [];
    for (let u = 0; u < uSeg; u += 1) {
      const phi = (u / uSeg) * Math.PI * 2;
      for (let v = 0; v < vSeg; v += 1) {
        const theta = (v / vSeg) * Math.PI * 2;
        vertices.push([
          (R + r * Math.cos(theta)) * Math.cos(phi),
          (R + r * Math.cos(theta)) * Math.sin(phi),
          r * Math.sin(theta)
        ]);
        const idx = u * vSeg + v;
        const nextV = u * vSeg + ((v + 1) % vSeg);
        const nextU = ((u + 1) % uSeg) * vSeg + v;
        edges.push([idx, nextV], [idx, nextU]);
      }
    }
    return { vertices, edges };
  }

  if (meshId === 'obj-pyramid') {
    const vertices = [
      [0, 0.78, 0],
      [0, -0.78, 0],
      [-0.62, 0, -0.62],
      [0.62, 0, -0.62],
      [0.62, 0, 0.62],
      [-0.62, 0, 0.62],
      [-0.31, 0.39, -0.31],
      [0.31, 0.39, -0.31],
      [0.31, 0.39, 0.31],
      [-0.31, 0.39, 0.31]
    ];
    const edges = [
      [0, 2], [0, 3], [0, 4], [0, 5],
      [1, 2], [1, 3], [1, 4], [1, 5],
      [2, 3], [3, 4], [4, 5], [5, 2],
      [6, 7], [7, 8], [8, 9], [9, 6],
      [6, 2], [7, 3], [8, 4], [9, 5]
    ];
    return { vertices, edges };
  }

  if (meshId === 'obj-helix') {
    const steps = 96;
    const vertices = [];
    const edges = [];
    for (let i = 0; i < steps; i += 1) {
      const t = (i / (steps - 1)) * Math.PI * 6;
      const y = ((i / (steps - 1)) * 2 - 1) * 0.72;
      const rad = 0.44 * (0.65 + 0.35 * Math.sin((i / steps) * Math.PI));
      vertices.push([Math.cos(t) * rad, y, Math.sin(t) * rad]);
      vertices.push([Math.cos(t + Math.PI) * rad, y, Math.sin(t + Math.PI) * rad]);
      const a = i * 2;
      const b = i * 2 + 1;
      if (i % 3 === 0) edges.push([a, b]);
      if (i > 0) {
        edges.push([(i - 1) * 2, a], [(i - 1) * 2 + 1, b]);
      }
    }
    return { vertices, edges };
  }

  // Default Hypercube (nested outer + inner cubes with diagonal struts)
  const vertices = [];
  const sOut = 0.64;
  const sIn = 0.32;
  for (const s of [sOut, sIn]) {
    for (const z of [-s, s]) {
      for (const y of [-s, s]) {
        for (const x of [-s, s]) {
          vertices.push([x, y, z]);
        }
      }
    }
  }
  const edges = [];
  for (const base of [0, 8]) {
    edges.push(
      [base + 0, base + 1], [base + 1, base + 3], [base + 3, base + 2], [base + 2, base + 0],
      [base + 4, base + 5], [base + 5, base + 7], [base + 7, base + 6], [base + 6, base + 4],
      [base + 0, base + 4], [base + 1, base + 5], [base + 2, base + 6], [base + 3, base + 7]
    );
  }
  for (let i = 0; i < 8; i += 1) edges.push([i, i + 8]);
  return { vertices, edges };
}

/**
 * Converts a 3D mesh `{ vertices, edges }` into continuous ordered 3D scope vertices
 * (`x, y, z, luma, edge, nx, ny, nz, jump, is3D: true`) with greedy Eulerian edge chaining.
 */
export function compileMeshToScopeTarget(mesh, { maxPoints = 14000, meshSampleMode = 'wireframe' } = {}) {
  const { vertices, edges } = mesh || { vertices: [], edges: [] };
  const targetCount = Math.max(256, Math.min(48000, Math.round(maxPoints)));

  if (!vertices || vertices.length === 0) {
    return compileMeshToScopeTarget(buildProcedural3DMesh('obj-cube'), { maxPoints, meshSampleMode });
  }

  if (meshSampleMode === 'point-cloud' || !edges || edges.length === 0) {
    const count = Math.min(targetCount, Math.max(vertices.length, Math.min(targetCount, vertices.length * 4)));
    const x = new Float32Array(count);
    const y = new Float32Array(count);
    const z = new Float32Array(count);
    const luma = new Float32Array(count);
    const edge = new Float32Array(count);
    const nx = new Float32Array(count);
    const ny = new Float32Array(count);
    const nz = new Float32Array(count);
    const jump = new Uint8Array(count);

    for (let i = 0; i < count; i += 1) {
      const v = vertices[i % vertices.length];
      x[i] = v[0];
      y[i] = v[1];
      z[i] = v[2];
      luma[i] = 0.85;
      edge[i] = 1.0;
      const len = Math.hypot(v[0], v[1], v[2]) || 1;
      nx[i] = v[0] / len;
      ny[i] = v[1] / len;
      nz[i] = v[2] / len;
      jump[i] = 1;
    }
    return { width: 512, height: 512, count, x, y, z, luma, edge, nx, ny, nz, jump, is3D: true };
  }

  // Build adjacency list & greedy Eulerian-style edge chains to minimize flyback beam jumps
  const used = new Uint8Array(edges.length);
  const adj = new Map();
  for (let ei = 0; ei < edges.length; ei += 1) {
    const [a, b] = edges[ei];
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push({ ei, other: b });
    adj.get(b).push({ ei, other: a });
  }

  const orderedSegments = [];
  for (let startEi = 0; startEi < edges.length; startEi += 1) {
    if (used[startEi]) continue;
    used[startEi] = 1;
    let [curA, curB] = edges[startEi];
    orderedSegments.push({ a: curA, b: curB, jumpStart: true });
    let head = curB;

    while (true) {
      const neighbors = adj.get(head) || [];
      let picked = null;
      for (const item of neighbors) {
        if (!used[item.ei]) {
          picked = item;
          break;
        }
      }
      if (!picked) break;
      used[picked.ei] = 1;
      orderedSegments.push({ a: head, b: picked.other, jumpStart: false });
      head = picked.other;
    }
  }

  // Distribute subdivided beam sample points across chained edges by arc length
  let totalLen = 0;
  const segLens = orderedSegments.map(({ a, b }) => {
    const va = vertices[a], vb = vertices[b];
    const len = Math.hypot(vb[0] - va[0], vb[1] - va[1], vb[2] - va[2]) || 0.01;
    totalLen += len;
    return len;
  });

  const outX = [];
  const outY = [];
  const outZ = [];
  const outNx = [];
  const outNy = [];
  const outNz = [];
  const outJump = [];

  const minPerSeg = meshSampleMode === 'dense-edges' ? 4 : 2;
  const budget = Math.max(orderedSegments.length * minPerSeg, Math.min(targetCount, 42000));

  for (let si = 0; si < orderedSegments.length; si += 1) {
    const seg = orderedSegments[si];
    const va = vertices[seg.a];
    const vb = vertices[seg.b];
    const samples = Math.max(minPerSeg, Math.round((segLens[si] / Math.max(1e-4, totalLen)) * budget));
    const midLen = Math.hypot(va[0] + vb[0], va[1] + vb[1], va[2] + vb[2]) || 1;
    const snx = (va[0] + vb[0]) / midLen;
    const sny = (va[1] + vb[1]) / midLen;
    const snz = (va[2] + vb[2]) / midLen;

    for (let k = 0; k < samples; k += 1) {
      const t = samples <= 1 ? 0 : k / (samples - 1);
      // Skip duplicate start vertex inside continuous chain
      if (k === 0 && !seg.jumpStart && outX.length > 0) continue;
      outX.push(va[0] + (vb[0] - va[0]) * t);
      outY.push(va[1] + (vb[1] - va[1]) * t);
      outZ.push(va[2] + (vb[2] - va[2]) * t);
      outNx.push(snx);
      outNy.push(sny);
      outNz.push(snz);
      outJump.push(k === 0 && seg.jumpStart ? 1 : 0);
    }
  }

  const count = Math.min(outX.length, 48000);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const z = new Float32Array(count);
  const luma = new Float32Array(count);
  const edge = new Float32Array(count);
  const nx = new Float32Array(count);
  const ny = new Float32Array(count);
  const nz = new Float32Array(count);
  const jump = new Uint8Array(count);

  for (let i = 0; i < count; i += 1) {
    x[i] = outX[i];
    y[i] = outY[i];
    z[i] = outZ[i];
    luma[i] = 0.85;
    edge[i] = 1.0;
    nx[i] = outNx[i];
    ny[i] = outNy[i];
    nz[i] = outNz[i];
    jump[i] = i === 0 ? 1 : outJump[i];
  }

  return { width: 512, height: 512, count, x, y, z, luma, edge, nx, ny, nz, jump, is3D: true };
}
