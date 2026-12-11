/**
 * Pure-JS glTF 2.0 / Binary .GLB Loader & Real-Time Animation Evaluator
 * for CRT-XY Oscilloscope Tracing.
 * Supports:
 *  - Binary .glb chunks (JSON + BIN) and embedded base64 .gltf JSON
 *  - Multi-node scene hierarchy (translation, rotation quaternion, scale, matrix)
 *  - Keyframe animations (LINEAR, STEP, CUBICSPLINE) for T/R/S and Morph Weights
 *  - Skeletal skinning (JOINTS_0 / WEIGHTS_0 + inverseBindMatrices)
 *  - Morph targets (blendshape vertex displacements)
 *  - Pre-baked Eulerian edge chains for zero-allocation 60 FPS wireframe animation
 */

const COMPONENT_SIZES = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4  // FLOAT
};

const TYPE_COUNTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16
};

function decodeUtf8(bytes) {
  return new TextDecoder('utf-8').decode(bytes);
}

function decodeBase64Uri(uri) {
  const idx = uri.indexOf(',');
  if (idx < 0) return new Uint8Array(0);
  const b64 = uri.slice(idx + 1);
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

function mat4Identity(out) {
  out[0] = 1; out[1] = 0; out[2] = 0; out[3] = 0;
  out[4] = 0; out[5] = 1; out[6] = 0; out[7] = 0;
  out[8] = 0; out[9] = 0; out[10] = 1; out[11] = 0;
  out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
  return out;
}

function mat4FromTRS(out, t, q, s) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const sx = s[0], sy = s[1], sz = s[2];

  out[0] = (1 - (yy + zz)) * sx;
  out[1] = (xy + wz) * sx;
  out[2] = (xz - wy) * sx;
  out[3] = 0;
  out[4] = (xy - wz) * sy;
  out[5] = (1 - (xx + zz)) * sy;
  out[6] = (yz + wx) * sy;
  out[7] = 0;
  out[8] = (xz + wy) * sz;
  out[9] = (yz - wx) * sz;
  out[10] = (1 - (xx + yy)) * sz;
  out[11] = 0;
  out[12] = t[0];
  out[13] = t[1];
  out[14] = t[2];
  out[15] = 1;
  return out;
}

function mat4Mul(out, a, b) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

  for (let col = 0; col < 4; col += 1) {
    const o = col * 4;
    const b0 = b[o], b1 = b[o + 1], b2 = b[o + 2], b3 = b[o + 3];
    out[o + 0] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[o + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[o + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[o + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
  }
  return out;
}

function mat4Invert(out, m) {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det || Math.abs(det) < 1e-12) return mat4Identity(out);
  det = 1.0 / det;

  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

function quatSlerp(out, a, b, t) {
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let cosom = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (cosom < 0) {
    cosom = -cosom;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }
  let scale0, scale1;
  if (1.0 - cosom > 1e-5) {
    const omega = Math.acos(Math.min(1, cosom));
    const sinom = Math.sin(omega);
    scale0 = Math.sin((1.0 - t) * omega) / sinom;
    scale1 = Math.sin(t * omega) / sinom;
  } else {
    scale0 = 1.0 - t;
    scale1 = t;
  }
  const rx = scale0 * a[0] + scale1 * bx;
  const ry = scale0 * a[1] + scale1 * by;
  const rz = scale0 * a[2] + scale1 * bz;
  const rw = scale0 * a[3] + scale1 * bw;
  const len = Math.hypot(rx, ry, rz, rw) || 1;
  out[0] = rx / len;
  out[1] = ry / len;
  out[2] = rz / len;
  out[3] = rw / len;
  return out;
}

function readScalarAt(view, byteOffset, componentType, normalized = false) {
  switch (componentType) {
    case 5120: {
      const v = view.getInt8(byteOffset);
      return normalized ? Math.max(-1, v / 127) : v;
    }
    case 5121: {
      const v = view.getUint8(byteOffset);
      return normalized ? v / 255 : v;
    }
    case 5122: {
      const v = view.getInt16(byteOffset, true);
      return normalized ? Math.max(-1, v / 32767) : v;
    }
    case 5123: {
      const v = view.getUint16(byteOffset, true);
      return normalized ? v / 65535 : v;
    }
    case 5125:
      return view.getUint32(byteOffset, true);
    case 5126:
    default:
      return view.getFloat32(byteOffset, true);
  }
}

function resolveBufferViews(gltf, binBytes) {
  const buffers = (gltf.buffers || []).map((buf, idx) => {
    if (idx === 0 && !buf.uri && binBytes) return binBytes;
    if (buf.uri && buf.uri.startsWith('data:')) return decodeBase64Uri(buf.uri);
    throw new Error('External relative .bin files are not supported — use self-contained .glb or embedded .gltf.');
  });
  if (buffers.length === 0 && binBytes) buffers.push(binBytes);
  return buffers;
}

function readAccessor(gltf, buffers, accessorIdx, decodedBvMap = null) {
  const acc = gltf.accessors?.[accessorIdx];
  if (!acc) return null;
  const count = acc.count || 0;
  const numComps = TYPE_COUNTS[acc.type] || 1;
  const compSize = COMPONENT_SIZES[acc.componentType] || 4;
  const normalized = Boolean(acc.normalized);
  const out = new Float32Array(count * numComps);

  const getSlice = (bvIdx) => {
    const bv = gltf.bufferViews[bvIdx];
    if (decodedBvMap && decodedBvMap.has(bvIdx)) {
      return { buf: decodedBvMap.get(bvIdx), bvOffset: 0, bv };
    }
    return { buf: buffers[bv.buffer || 0], bvOffset: bv.byteOffset || 0, bv };
  };

  if (acc.bufferView !== undefined) {
    const { buf, bvOffset, bv } = getSlice(acc.bufferView);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const baseOffset = bvOffset + (acc.byteOffset || 0);
    const stride = bv.byteStride || numComps * compSize;

    for (let i = 0; i < count; i += 1) {
      const rowOffset = baseOffset + i * stride;
      for (let c = 0; c < numComps; c += 1) {
        out[i * numComps + c] = readScalarAt(view, rowOffset + c * compSize, acc.componentType, normalized);
      }
    }
  }

  if (acc.sparse) {
    const sp = acc.sparse;
    const spCount = sp.count || 0;
    const idxSlice = getSlice(sp.indices.bufferView);
    const valSlice = getSlice(sp.values.bufferView);
    const idxView = new DataView(idxSlice.buf.buffer, idxSlice.buf.byteOffset, idxSlice.buf.byteLength);
    const valView = new DataView(valSlice.buf.buffer, valSlice.buf.byteOffset, valSlice.buf.byteLength);
    const idxCompSize = COMPONENT_SIZES[sp.indices.componentType] || 2;
    const idxOffset = idxSlice.bvOffset + (sp.indices.byteOffset || 0);
    const valOffset = valSlice.bvOffset + (sp.values.byteOffset || 0);

    for (let i = 0; i < spCount; i += 1) {
      const vertIdx = readScalarAt(idxView, idxOffset + i * idxCompSize, sp.indices.componentType, false);
      if (vertIdx >= 0 && vertIdx < count) {
        for (let c = 0; c < numComps; c += 1) {
          out[vertIdx * numComps + c] = readScalarAt(
            valView,
            valOffset + (i * numComps + c) * compSize,
            acc.componentType,
            normalized
          );
        }
      }
    }
  }

  return out;
}

let _dracoPromise = null;
async function getDracoDecoderModule() {
  if (_dracoPromise) return _dracoPromise;
  _dracoPromise = (async () => {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      if (typeof window.DracoDecoderModule !== 'function') {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = '/vendor/draco/draco_decoder.js';
          s.async = true;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error('Failed to load bundled Draco decoder script.'));
          document.head.appendChild(s);
        });
      }
      const resp = await fetch('/vendor/draco/draco_decoder.wasm');
      if (!resp.ok) throw new Error('Failed to load bundled Draco WASM binary.');
      const wasmBinary = await resp.arrayBuffer();
      return window.DracoDecoderModule({ wasmBinary });
    }
    const mod = await import('draco3dgltf');
    const createFn = mod.createDecoderModule || mod.default?.createDecoderModule;
    return createFn({});
  })();
  return _dracoPromise;
}

let _meshoptPromise = null;
async function getMeshoptDecoder() {
  if (_meshoptPromise) return _meshoptPromise;
  _meshoptPromise = (async () => {
    const mod = typeof window !== 'undefined'
      ? await import('/vendor/draco/meshopt_decoder.mjs')
      : await import('meshoptimizer');
    const dec = mod.MeshoptDecoder || mod.default?.MeshoptDecoder || mod.default;
    await dec.ready;
    return dec;
  })();
  return _meshoptPromise;
}

function decodeDracoAttributeFloat(draco, decoder, geom, uniqueId) {
  if (uniqueId === undefined) return null;
  const attr = decoder.GetAttributeByUniqueId(geom, uniqueId);
  if (!attr || attr.ptr === 0) return null;
  const numComps = attr.num_components();
  const numPoints = geom.num_points();
  const dracoArr = new draco.DracoFloat32Array();
  try {
    const ok = decoder.GetAttributeFloatForAllPoints(geom, attr, dracoArr);
    if (!ok) return null;
    const expected = numPoints * numComps;
    const out = new Float32Array(expected);
    for (let i = 0; i < expected; i += 1) {
      out[i] = dracoArr.GetValue(i);
    }
    return out;
  } finally {
    draco.destroy(dracoArr);
  }
}

function decodeDracoPrimitive(gltf, buffers, prim, draco, decodedBvMap) {
  const ext = prim.extensions?.KHR_draco_mesh_compression;
  if (!ext || ext.bufferView === undefined) return null;
  const bv = gltf.bufferViews[ext.bufferView];
  const srcBuf = decodedBvMap?.has(ext.bufferView) ? decodedBvMap.get(ext.bufferView) : buffers[bv.buffer || 0];
  const byteOffset = decodedBvMap?.has(ext.bufferView) ? 0 : (bv.byteOffset || 0);
  const raw = srcBuf.subarray(byteOffset, byteOffset + bv.byteLength);

  const decoder = new draco.Decoder();
  const decBuf = new draco.DecoderBuffer();
  let geom = null;
  try {
    decBuf.Init(new Int8Array(raw.buffer, raw.byteOffset, raw.byteLength), raw.byteLength);
    const geomType = decoder.GetEncodedGeometryType(decBuf);
    let status;
    if (geomType === draco.TRIANGULAR_MESH) {
      geom = new draco.Mesh();
      status = decoder.DecodeBufferToMesh(decBuf, geom);
    } else if (geomType === draco.POINT_CLOUD) {
      geom = new draco.PointCloud();
      status = decoder.DecodeBufferToPointCloud(decBuf, geom);
    } else {
      throw new Error('Unsupported Draco geometry type.');
    }
    if (!status.ok()) {
      throw new Error(`Draco decompression failed: ${status.error_msg()}`);
    }

    const vertCount = geom.num_points();
    const positions = decodeDracoAttributeFloat(draco, decoder, geom, ext.attributes?.POSITION);
    if (!positions || positions.length === 0) {
      throw new Error('Draco geometry did not contain valid POSITION vertices.');
    }
    const joints = decodeDracoAttributeFloat(draco, decoder, geom, ext.attributes?.JOINTS_0);
    const weights = decodeDracoAttributeFloat(draco, decoder, geom, ext.attributes?.WEIGHTS_0);

    let indices = null;
    if (geomType === draco.TRIANGULAR_MESH) {
      const numFaces = geom.num_faces();
      indices = new Float32Array(numFaces * 3);
      const faceArr = new draco.DracoInt32Array();
      try {
        for (let f = 0; f < numFaces; f += 1) {
          decoder.GetFaceFromMesh(geom, f, faceArr);
          const b = f * 3;
          indices[b] = faceArr.GetValue(0);
          indices[b + 1] = faceArr.GetValue(1);
          indices[b + 2] = faceArr.GetValue(2);
        }
      } finally {
        draco.destroy(faceArr);
      }
    }

    return { positions, vertCount, joints, weights, indices };
  } finally {
    if (geom) draco.destroy(geom);
    draco.destroy(decBuf);
    draco.destroy(decoder);
  }
}

/**
 * Parse a .glb (ArrayBuffer/Uint8Array) OR embedded .gltf JSON string into `{ gltf, buffers }`.
 */
export function parseGlbContainer(input) {
  if (typeof input === 'string') {
    const gltf = JSON.parse(input);
    const buffers = resolveBufferViews(gltf, null);
    return { gltf, buffers };
  }

  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 12) {
    throw new Error('File too small to be a valid .GLB model.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);

  // Allow plain UTF-8 .gltf JSON dropped cleanly even as bytes
  if (magic !== 0x46546c67) {
    const asText = decodeUtf8(bytes).trim();
    if (asText.startsWith('{')) {
      const gltf = JSON.parse(asText);
      const buffers = resolveBufferViews(gltf, null);
      return { gltf, buffers };
    }
    throw new Error('Invalid GLB header (expected binary glTF 2.0).');
  }

  const version = view.getUint32(4, true);
  if (version !== 2) {
    throw new Error(`Unsupported glTF version ${version} (requires glTF 2.0).`);
  }

  let offset = 12;
  let gltf = null;
  let binBytes = null;

  while (offset + 8 <= bytes.byteLength) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    offset += 8;
    const chunkData = bytes.subarray(offset, offset + chunkLength);
    if (chunkType === 0x4e4f534a && !gltf) {
      gltf = JSON.parse(decodeUtf8(chunkData));
    } else if (chunkType === 0x004e4942 && !binBytes) {
      binBytes = chunkData;
    }
    offset += chunkLength;
  }

  if (!gltf) {
    throw new Error('No JSON scene chunk found inside .GLB file.');
  }

  const buffers = resolveBufferViews(gltf, binBytes);
  return { gltf, buffers };
}

function addEdgeUnique(edgeSet, edges, globalOffset, aLocal, bLocal, vertCount) {
  if (aLocal === bLocal || aLocal < 0 || bLocal < 0 || aLocal >= vertCount || bLocal >= vertCount) return;
  const a = globalOffset + aLocal;
  const b = globalOffset + bLocal;
  const min = a < b ? a : b;
  const max = a < b ? b : a;
  const key = min * 1000003 + max;
  if (edgeSet.has(key)) return;
  edgeSet.add(key);
  edges.push([min, max]);
}

/**
 * Parse GLB / embedded glTF into a fast pre-chained runtime animation scene:
 * `{ verticesCount, edges, nodeStates, instances, skins, animations, center, normScale }`.
 */
export function parseGlbScene(input) {
  const { gltf, buffers } = parseGlbContainer(input);
  return parseGlbSceneFromParsed(gltf, buffers, null, null);
}

/**
 * Async parser that automatically decompresses `KHR_draco_mesh_compression` and
 * `EXT_meshopt_compression` before building the scene graph.
 */
export async function parseGlbSceneAsync(input) {
  const { gltf, buffers } = parseGlbContainer(input);

  // 1. Decompress any EXT_meshopt_compression bufferViews first
  let decodedBvMap = null;
  const rawBvs = gltf.bufferViews || [];
  const hasMeshopt = rawBvs.some((bv) => Boolean(bv.extensions?.EXT_meshopt_compression));
  if (hasMeshopt) {
    const meshopt = await getMeshoptDecoder();
    decodedBvMap = new Map();
    for (let bvi = 0; bvi < rawBvs.length; bvi += 1) {
      const ext = rawBvs[bvi].extensions?.EXT_meshopt_compression;
      if (!ext) continue;
      const srcBuf = buffers[ext.buffer ?? 0];
      const src = srcBuf.subarray(ext.byteOffset || 0, (ext.byteOffset || 0) + ext.byteLength);
      const dst = new Uint8Array(ext.count * ext.byteStride);
      meshopt.decodeGltfBuffer(dst, ext.count, ext.byteStride, src, ext.mode, ext.filter || 'NONE');
      decodedBvMap.set(bvi, dst);
    }
  }

  // 2. Decompress any KHR_draco_mesh_compression mesh primitives
  let dracoDecodedMap = null;
  const rawMeshes = gltf.meshes || [];
  const hasDraco = rawMeshes.some((m) => (m.primitives || []).some((p) => Boolean(p.extensions?.KHR_draco_mesh_compression)));
  if (hasDraco) {
    const draco = await getDracoDecoderModule();
    dracoDecodedMap = new WeakMap();
    for (const mesh of rawMeshes) {
      for (const prim of mesh.primitives || []) {
        if (prim.extensions?.KHR_draco_mesh_compression) {
          const decoded = decodeDracoPrimitive(gltf, buffers, prim, draco, decodedBvMap);
          if (decoded) dracoDecodedMap.set(prim, decoded);
        }
      }
    }
  }

  return parseGlbSceneFromParsed(gltf, buffers, decodedBvMap, dracoDecodedMap);
}

function parseGlbSceneFromParsed(gltf, buffers, decodedBvMap, dracoDecodedMap) {
  const rawNodes = gltf.nodes || [];
  const rawMeshes = gltf.meshes || [];
  const rawSkins = gltf.skins || [];
  const rawAnims = gltf.animations || [];

  // Build parent pointers & base TRS per node
  const nodeCount = rawNodes.length;
  const parents = new Int32Array(nodeCount).fill(-1);
  const nodeStates = rawNodes.map((n, idx) => {
    for (const childIdx of n.children || []) {
      if (childIdx >= 0 && childIdx < nodeCount) parents[childIdx] = idx;
    }
    return {
      name: n.name || `node_${idx}`,
      hasMatrix: Array.isArray(n.matrix) && n.matrix.length === 16,
      baseMatrix: Array.isArray(n.matrix) && n.matrix.length === 16 ? Float32Array.from(n.matrix) : null,
      baseT: Float32Array.from(n.translation || [0, 0, 0]),
      baseR: Float32Array.from(n.rotation || [0, 0, 0, 1]),
      baseS: Float32Array.from(n.scale || [1, 1, 1]),
      baseW: Array.isArray(n.weights) ? Float32Array.from(n.weights) : null,
      t: Float32Array.from(n.translation || [0, 0, 0]),
      r: Float32Array.from(n.rotation || [0, 0, 0, 1]),
      s: Float32Array.from(n.scale || [1, 1, 1]),
      w: null,
      localMat: mat4Identity(new Float32Array(16)),
      worldMat: mat4Identity(new Float32Array(16)),
      meshIdx: n.mesh ?? -1,
      skinIdx: n.skin ?? -1,
      children: n.children ? [...n.children] : []
    };
  });

  // Topological order from roots downward
  const order = [];
  const visited = new Uint8Array(nodeCount);
  const roots = [];
  const sceneIdx = gltf.scene ?? 0;
  const sceneNodes = gltf.scenes?.[sceneIdx]?.nodes;
  if (Array.isArray(sceneNodes) && sceneNodes.length > 0) {
    for (const r of sceneNodes) roots.push(r);
  } else {
    for (let i = 0; i < nodeCount; i += 1) {
      if (parents[i] === -1) roots.push(i);
    }
  }
  const visitNode = (idx) => {
    if (idx < 0 || idx >= nodeCount || visited[idx]) return;
    visited[idx] = 1;
    order.push(idx);
    for (const c of nodeStates[idx].children) visitNode(c);
  };
  for (const r of roots) visitNode(r);
  for (let i = 0; i < nodeCount; i += 1) visitNode(i);

  // Extract mesh primitives per mesh entry
  const parsedMeshes = rawMeshes.map((mesh) => {
    const defaultWeights = Array.isArray(mesh.weights) ? Float32Array.from(mesh.weights) : null;
    const primitives = [];
    for (const prim of mesh.primitives || []) {
      const dracoData = dracoDecodedMap ? dracoDecodedMap.get(prim) : null;
      let positions = null;
      let vertCount = 0;
      let joints = null;
      let weights = null;
      let indices = null;

      if (dracoData) {
        positions = dracoData.positions;
        vertCount = dracoData.vertCount;
        joints = dracoData.joints;
        weights = dracoData.weights;
        indices = dracoData.indices;
      } else {
        const posIdx = prim.attributes?.POSITION;
        if (posIdx === undefined) continue;
        if (prim.extensions?.KHR_draco_mesh_compression) {
          throw new Error('This .GLB uses Draco compression — load via async GLB importer.');
        }
        positions = readAccessor(gltf, buffers, posIdx, decodedBvMap);
        if (!positions || positions.length === 0) continue;
        vertCount = Math.floor(positions.length / 3);
        joints = prim.attributes.JOINTS_0 !== undefined ? readAccessor(gltf, buffers, prim.attributes.JOINTS_0, decodedBvMap) : null;
        weights = prim.attributes.WEIGHTS_0 !== undefined ? readAccessor(gltf, buffers, prim.attributes.WEIGHTS_0, decodedBvMap) : null;
        indices = prim.indices !== undefined ? readAccessor(gltf, buffers, prim.indices, decodedBvMap) : null;
      }

      const targets = (prim.targets || [])
        .map((tgt) => (tgt.POSITION !== undefined ? readAccessor(gltf, buffers, tgt.POSITION, decodedBvMap) : null))
        .filter(Boolean);
      const mode = prim.mode ?? 4; // 4 = TRIANGLES, 1 = LINES, 3 = LINE_STRIP, 0 = POINTS

      primitives.push({ positions, vertCount, joints, weights, indices, targets, mode });
    }
    return { primitives, defaultWeights };
  });

  // Parse skins
  const skins = rawSkins.map((sk) => {
    const joints = sk.joints || [];
    const invBindFlat = sk.inverseBindMatrices !== undefined ? readAccessor(gltf, buffers, sk.inverseBindMatrices, decodedBvMap) : null;
    const invBindMats = joints.map((_, ji) => {
      if (invBindFlat && invBindFlat.length >= (ji + 1) * 16) {
        return invBindFlat.subarray(ji * 16, ji * 16 + 16);
      }
      return mat4Identity(new Float32Array(16));
    });
    const jointMats = joints.map(() => mat4Identity(new Float32Array(16)));
    return { joints, invBindMats, jointMats };
  });

  // Instantiate renderable node mesh primitives into unified global vertex & edge table
  const instances = [];
  const edges = [];
  const edgeSet = new Set();
  let totalVertices = 0;

  const attachMeshNode = (nodeIdx) => {
    const ns = nodeStates[nodeIdx];
    const meshDef = parsedMeshes[ns.meshIdx];
    if (!meshDef) return;
    if (!ns.w) {
      const tLen = meshDef.primitives.reduce((m, p) => Math.max(m, p.targets.length), 0);
      if (ns.baseW && ns.baseW.length > 0) ns.w = Float32Array.from(ns.baseW);
      else if (meshDef.defaultWeights && meshDef.defaultWeights.length > 0) ns.w = Float32Array.from(meshDef.defaultWeights);
      else if (tLen > 0) ns.w = new Float32Array(tLen);
    }

    for (const prim of meshDef.primitives) {
      const globalOffset = totalVertices;
      totalVertices += prim.vertCount;
      instances.push({
        nodeIdx,
        skinIdx: ns.skinIdx,
        prim,
        globalOffset
      });

      const idxArr = prim.indices;
      const triOrPrimCount = idxArr ? idxArr.length : prim.vertCount;
      const idxAt = (k) => (idxArr ? Math.round(idxArr[k]) : k);
      const maxEdgesBudget = 24000;

      if (prim.mode === 1) {
        // LINES
        const step = triOrPrimCount > maxEdgesBudget * 2 ? Math.max(2, Math.floor(triOrPrimCount / maxEdgesBudget) * 2) : 2;
        for (let i = 0; i + 1 < triOrPrimCount; i += step) {
          addEdgeUnique(edgeSet, edges, globalOffset, idxAt(i), idxAt(i + 1), prim.vertCount);
        }
      } else if (prim.mode === 2 || prim.mode === 3) {
        // LINE_LOOP / LINE_STRIP
        for (let i = 0; i + 1 < triOrPrimCount; i += 1) {
          addEdgeUnique(edgeSet, edges, globalOffset, idxAt(i), idxAt(i + 1), prim.vertCount);
        }
        if (prim.mode === 2 && triOrPrimCount > 2) {
          addEdgeUnique(edgeSet, edges, globalOffset, idxAt(triOrPrimCount - 1), idxAt(0), prim.vertCount);
        }
      } else if (prim.mode === 4) {
        // TRIANGLES (stride step gracefully if very high-poly model)
        const numTris = Math.floor(triOrPrimCount / 3);
        const triStride = numTris > 8000 ? Math.max(1, Math.floor(numTris / 8000)) : 1;
        for (let t = 0; t < numTris; t += triStride) {
          const base = t * 3;
          const a = idxAt(base);
          const b = idxAt(base + 1);
          const c = idxAt(base + 2);
          addEdgeUnique(edgeSet, edges, globalOffset, a, b, prim.vertCount);
          addEdgeUnique(edgeSet, edges, globalOffset, b, c, prim.vertCount);
          addEdgeUnique(edgeSet, edges, globalOffset, c, a, prim.vertCount);
        }
      } else if (prim.mode === 5 || prim.mode === 6) {
        // TRIANGLE_STRIP / TRIANGLE_FAN
        for (let i = 0; i + 2 < triOrPrimCount; i += 1) {
          const a = prim.mode === 6 ? idxAt(0) : idxAt(i);
          const b = idxAt(i + 1);
          const c = idxAt(i + 2);
          addEdgeUnique(edgeSet, edges, globalOffset, a, b, prim.vertCount);
          addEdgeUnique(edgeSet, edges, globalOffset, b, c, prim.vertCount);
          addEdgeUnique(edgeSet, edges, globalOffset, c, a, prim.vertCount);
        }
      }
    }
  };

  if (nodeCount > 0) {
    for (const ni of order) {
      if (nodeStates[ni].meshIdx >= 0) attachMeshNode(ni);
    }
  } else if (parsedMeshes.length > 0) {
    // Fallback if glTF omits nodes[] and defines meshes directly
    nodeStates.push({
      name: 'root_mesh',
      hasMatrix: false,
      baseMatrix: null,
      baseT: Float32Array.from([0, 0, 0]),
      baseR: Float32Array.from([0, 0, 0, 1]),
      baseS: Float32Array.from([1, 1, 1]),
      baseW: null,
      t: Float32Array.from([0, 0, 0]),
      r: Float32Array.from([0, 0, 0, 1]),
      s: Float32Array.from([1, 1, 1]),
      w: null,
      localMat: mat4Identity(new Float32Array(16)),
      worldMat: mat4Identity(new Float32Array(16)),
      meshIdx: 0,
      skinIdx: -1,
      children: []
    });
    order.push(0);
    attachMeshNode(0);
  }

  if (totalVertices === 0) {
    throw new Error('No renderable 3D mesh vertices found in .GLB file.');
  }

  // Fallback chain if point-cloud only GLB (no triangle/line edges)
  if (edges.length === 0 && totalVertices > 1) {
    const stride = Math.max(1, Math.floor(totalVertices / 2400));
    for (let i = 0; i < totalVertices - stride; i += stride) {
      edges.push([i, i + stride]);
    }
  }

  // Parse animations
  const animations = rawAnims.map((anim, aIdx) => {
    const samplers = (anim.samplers || []).map((smp) => {
      const input = readAccessor(gltf, buffers, smp.input, decodedBvMap) || new Float32Array([0]);
      const output = readAccessor(gltf, buffers, smp.output, decodedBvMap) || new Float32Array([0]);
      return {
        input,
        output,
        interpolation: smp.interpolation || 'LINEAR'
      };
    });
    let duration = 0;
    const channels = [];
    for (const ch of anim.channels || []) {
      const nodeIdx = ch.target?.node;
      const path = ch.target?.path;
      const smp = samplers[ch.sampler];
      if (nodeIdx === undefined || !path || !smp || smp.input.length === 0) continue;
      const endTime = smp.input[smp.input.length - 1] || 0;
      if (endTime > duration) duration = endTime;
      channels.push({ nodeIdx, path, sampler: smp });
    }
    return {
      id: aIdx,
      name: anim.name || `Clip ${aIdx + 1}`,
      duration: Math.max(0.01, duration),
      channels
    };
  });

  const scene = {
    verticesCount: totalVertices,
    edges,
    nodeStates,
    order,
    instances,
    skins,
    animations,
    worldVerts: new Float32Array(totalVertices * 3),
    invRootMat: new Float32Array(16),
    center: [0, 0, 0],
    normScale: 1.0
  };

  // Evaluate initial bind/t=0 pose once to determine normalizing bounds cleanly
  evaluateWorldVertices(scene, 0, 0);
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  const wv = scene.worldVerts;
  for (let i = 0; i < totalVertices; i += 1) {
    const x = wv[i * 3 + 0];
    const y = wv[i * 3 + 1];
    const z = wv[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  scene.center = [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5];
  const rawSpan = Math.max(maxX - minX, maxY - minY, maxZ - minZ);
  if (!Number.isFinite(rawSpan) || (totalVertices > 1 && rawSpan < 1e-6)) {
    throw new Error('GLB vertices collapsed to zero size (check Draco/Meshopt compression or valid mesh attributes).');
  }
  const span = Math.max(rawSpan, 1e-4);
  scene.normScale = 1.45 / span;

  return scene;
}

function sampleGlbSampler(sampler, timeSec, compCount, out) {
  const times = sampler.input;
  const vals = sampler.output;
  const n = times.length;
  if (n === 0) return;

  const isCubic = sampler.interpolation === 'CUBICSPLINE';
  const stride = isCubic ? compCount * 3 : compCount;
  const readKey = (k, offset = isCubic ? compCount : 0) => vals.subarray(k * stride + offset, k * stride + offset + compCount);

  if (n === 1 || timeSec <= times[0]) {
    const v = readKey(0);
    for (let c = 0; c < compCount; c += 1) out[c] = v[c];
    return;
  }
  if (timeSec >= times[n - 1]) {
    const v = readKey(n - 1);
    for (let c = 0; c < compCount; c += 1) out[c] = v[c];
    return;
  }

  // Binary search keyframe interval
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= timeSec) lo = mid;
    else hi = mid;
  }

  const t0 = times[lo];
  const t1 = times[hi];
  const dt = Math.max(1e-6, t1 - t0);
  const u = (timeSec - t0) / dt;

  if (sampler.interpolation === 'STEP') {
    const v = readKey(lo);
    for (let c = 0; c < compCount; c += 1) out[c] = v[c];
    return;
  }

  if (isCubic) {
    const v0 = readKey(lo, compCount);
    const b0 = readKey(lo, compCount * 2);
    const a1 = readKey(hi, 0);
    const v1 = readKey(hi, compCount);
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    for (let c = 0; c < compCount; c += 1) {
      out[c] = h00 * v0[c] + h10 * dt * b0[c] + h01 * v1[c] + h11 * dt * a1[c];
    }
    return;
  }

  const v0 = readKey(lo);
  const v1 = readKey(hi);
  if (compCount === 4 && out._isQuat) {
    quatSlerp(out, v0, v1, u);
  } else {
    for (let c = 0; c < compCount; c += 1) {
      out[c] = v0[c] + (v1[c] - v0[c]) * u;
    }
  }
}

const _tmpQ = Float32Array.from([0, 0, 0, 1]);
_tmpQ._isQuat = true;
const _tmpSkinMat = new Float32Array(16);

/**
 * Evaluates scene transforms, morph weights, and skinning at `timeSec` into `scene.worldVerts`.
 */
export function evaluateWorldVertices(scene, clipIdx = 0, timeSec = 0) {
  const { nodeStates, order, instances, skins, animations, worldVerts, invRootMat } = scene;

  // 1. Reset base node transforms
  for (let i = 0; i < nodeStates.length; i += 1) {
    const ns = nodeStates[i];
    ns.t[0] = ns.baseT[0]; ns.t[1] = ns.baseT[1]; ns.t[2] = ns.baseT[2];
    ns.r[0] = ns.baseR[0]; ns.r[1] = ns.baseR[1]; ns.r[2] = ns.baseR[2]; ns.r[3] = ns.baseR[3];
    ns.s[0] = ns.baseS[0]; ns.s[1] = ns.baseS[1]; ns.s[2] = ns.baseS[2];
    if (ns.w && ns.baseW) {
      for (let wi = 0; wi < ns.w.length; wi += 1) ns.w[wi] = ns.baseW[wi] ?? 0;
    } else if (ns.w) {
      ns.w.fill(0);
    }
    ns.animDirty = false;
  }

  // 2. Apply active animation clip channels
  const anim = animations[clipIdx];
  if (anim && anim.channels.length > 0) {
    const loopT = anim.duration > 0 ? (((timeSec % anim.duration) + anim.duration) % anim.duration) : 0;
    for (let ci = 0; ci < anim.channels.length; ci += 1) {
      const ch = anim.channels[ci];
      const ns = nodeStates[ch.nodeIdx];
      if (!ns) continue;
      ns.animDirty = true;
      if (ch.path === 'translation') {
        sampleGlbSampler(ch.sampler, loopT, 3, ns.t);
      } else if (ch.path === 'rotation') {
        _tmpQ._isQuat = true;
        sampleGlbSampler(ch.sampler, loopT, 4, _tmpQ);
        ns.r[0] = _tmpQ[0]; ns.r[1] = _tmpQ[1]; ns.r[2] = _tmpQ[2]; ns.r[3] = _tmpQ[3];
      } else if (ch.path === 'scale') {
        sampleGlbSampler(ch.sampler, loopT, 3, ns.s);
      } else if (ch.path === 'weights' && ns.w) {
        sampleGlbSampler(ch.sampler, loopT, ns.w.length, ns.w);
      }
    }
  }

  // 3. Propagate world matrices top-down
  const parentOf = new Map();
  for (let i = 0; i < nodeStates.length; i += 1) {
    for (const c of nodeStates[i].children) parentOf.set(c, i);
  }
  for (let oi = 0; oi < order.length; oi += 1) {
    const idx = order[oi];
    const ns = nodeStates[idx];
    if (ns.hasMatrix && !ns.animDirty && ns.baseMatrix) {
      ns.localMat.set(ns.baseMatrix);
    } else {
      mat4FromTRS(ns.localMat, ns.t, ns.r, ns.s);
    }
    const pIdx = parentOf.get(idx);
    if (pIdx !== undefined && nodeStates[pIdx]) {
      mat4Mul(ns.worldMat, nodeStates[pIdx].worldMat, ns.localMat);
    } else {
      ns.worldMat.set(ns.localMat);
    }
  }

  // 4. Transform vertices for every mesh primitive instance into `worldVerts`
  for (let ii = 0; ii < instances.length; ii += 1) {
    const inst = instances[ii];
    const ns = nodeStates[inst.nodeIdx];
    const prim = inst.prim;
    const pos = prim.positions;
    const vc = prim.vertCount;
    const gOff = inst.globalOffset;
    const targets = prim.targets;
    const wArr = ns.w;

    const skin = inst.skinIdx >= 0 ? skins[inst.skinIdx] : null;
    if (skin && prim.joints && prim.weights) {
      mat4Invert(invRootMat, ns.worldMat);
      for (let ji = 0; ji < skin.joints.length; ji += 1) {
        const jNode = nodeStates[skin.joints[ji]];
        if (!jNode) continue;
        mat4Mul(_tmpSkinMat, invRootMat, jNode.worldMat);
        mat4Mul(skin.jointMats[ji], _tmpSkinMat, skin.invBindMats[ji]);
      }

      const joints = prim.joints;
      const weights = prim.weights;
      for (let vi = 0; vi < vc; vi += 1) {
        const p3 = vi * 3;
        let lx = pos[p3], ly = pos[p3 + 1], lz = pos[p3 + 2];
        if (wArr && targets.length > 0) {
          for (let ti = 0; ti < targets.length; ti += 1) {
            const mw = wArr[ti] || 0;
            if (mw === 0) continue;
            lx += targets[ti][p3] * mw;
            ly += targets[ti][p3 + 1] * mw;
            lz += targets[ti][p3 + 2] * mw;
          }
        }
        const j4 = vi * 4;
        let sx = 0, sy = 0, sz = 0;
        let wSum = 0;
        for (let k = 0; k < 4; k += 1) {
          const wt = weights[j4 + k];
          if (wt <= 1e-5) continue;
          const m = skin.jointMats[joints[j4 + k] | 0];
          if (!m) continue;
          wSum += wt;
          sx += (m[0] * lx + m[4] * ly + m[8] * lz + m[12]) * wt;
          sy += (m[1] * lx + m[5] * ly + m[9] * lz + m[13]) * wt;
          sz += (m[2] * lx + m[6] * ly + m[10] * lz + m[14]) * wt;
        }
        if (wSum <= 1e-5) { sx = lx; sy = ly; sz = lz; }
        const wm = ns.worldMat;
        const out3 = (gOff + vi) * 3;
        worldVerts[out3 + 0] = wm[0] * sx + wm[4] * sy + wm[8] * sz + wm[12];
        worldVerts[out3 + 1] = wm[1] * sx + wm[5] * sy + wm[9] * sz + wm[13];
        worldVerts[out3 + 2] = wm[2] * sx + wm[6] * sy + wm[10] * sz + wm[14];
      }
    } else {
      const wm = ns.worldMat;
      for (let vi = 0; vi < vc; vi += 1) {
        const p3 = vi * 3;
        let lx = pos[p3], ly = pos[p3 + 1], lz = pos[p3 + 2];
        if (wArr && targets.length > 0) {
          for (let ti = 0; ti < targets.length; ti += 1) {
            const mw = wArr[ti] || 0;
            if (mw === 0) continue;
            lx += targets[ti][p3] * mw;
            ly += targets[ti][p3 + 1] * mw;
            lz += targets[ti][p3 + 2] * mw;
          }
        }
        const out3 = (gOff + vi) * 3;
        worldVerts[out3 + 0] = wm[0] * lx + wm[4] * ly + wm[8] * lz + wm[12];
        worldVerts[out3 + 1] = wm[1] * lx + wm[5] * ly + wm[9] * lz + wm[13];
        worldVerts[out3 + 2] = wm[2] * lx + wm[6] * ly + wm[10] * lz + wm[14];
      }
    }
  }
}

/**
 * Builds a pre-chained Scope Target + compact sample map (`sampleVA`, `sampleVB`, `sampleT`)
 * so animated GLB evaluation writes directly into typed Float32Arrays in O(count) per frame.
 */
export function compileGlbSceneToScopeTarget(scene, { maxPoints = 14000, meshSampleMode = 'wireframe' } = {}) {
  const vc = scene.verticesCount;
  const edges = scene.edges;
  const targetCount = Math.max(256, Math.min(48000, Math.round(maxPoints)));

  const wv = scene.worldVerts;
  const [cx, cy, cz] = scene.center;
  const ns = scene.normScale;

  if (meshSampleMode === 'point-cloud' || !edges || edges.length === 0) {
    const count = Math.min(targetCount, Math.max(vc, Math.min(targetCount, vc * 3)));
    const x = new Float32Array(count);
    const y = new Float32Array(count);
    const z = new Float32Array(count);
    const luma = new Float32Array(count).fill(0.88);
    const edge = new Float32Array(count).fill(1.0);
    const nx = new Float32Array(count);
    const ny = new Float32Array(count);
    const nz = new Float32Array(count);
    const jump = new Uint8Array(count).fill(1);
    const sampleVA = new Int32Array(count);
    const sampleVB = new Int32Array(count);
    const sampleT = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const vi = i % vc;
      sampleVA[i] = vi;
      sampleVB[i] = vi;
      sampleT[i] = 0;
    }

    const target = { width: 512, height: 512, count, x, y, z, luma, edge, nx, ny, nz, jump, is3D: true, _sampleVA: sampleVA, _sampleVB: sampleVB, _sampleT: sampleT };
    updateGlbScopeTargetPositions(scene, target, 0, 0);
    return target;
  }

  // Greedy Eulerian edge chaining once on load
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
        if (!used[item.ei]) { picked = item; break; }
      }
      if (!picked) break;
      used[picked.ei] = 1;
      orderedSegments.push({ a: head, b: picked.other, jumpStart: false });
      head = picked.other;
    }
  }

  let totalLen = 0;
  const segLens = orderedSegments.map(({ a, b }) => {
    const ax = wv[a * 3], ay = wv[a * 3 + 1], az = wv[a * 3 + 2];
    const bx = wv[b * 3], by = wv[b * 3 + 1], bz = wv[b * 3 + 2];
    const len = Math.hypot((bx - ax) * ns, (by - ay) * ns, (bz - az) * ns) || 0.01;
    totalLen += len;
    return len;
  });

  const minPerSeg = meshSampleMode === 'dense-edges' ? 4 : 2;
  const budget = Math.max(orderedSegments.length * minPerSeg, Math.min(targetCount, 42000));

  const outVA = [];
  const outVB = [];
  const outT = [];
  const outJump = [];

  for (let si = 0; si < orderedSegments.length; si += 1) {
    const seg = orderedSegments[si];
    const samples = Math.max(minPerSeg, Math.round((segLens[si] / Math.max(1e-4, totalLen)) * budget));
    for (let k = 0; k < samples; k += 1) {
      if (k === 0 && !seg.jumpStart && outVA.length > 0) continue;
      const t = samples <= 1 ? 0 : k / (samples - 1);
      outVA.push(seg.a);
      outVB.push(seg.b);
      outT.push(t);
      outJump.push(k === 0 && seg.jumpStart ? 1 : 0);
      if (outVA.length >= 48000) break;
    }
    if (outVA.length >= 48000) break;
  }

  const count = outVA.length;
  const target = {
    width: 512,
    height: 512,
    count,
    x: new Float32Array(count),
    y: new Float32Array(count),
    z: new Float32Array(count),
    luma: new Float32Array(count).fill(0.88),
    edge: new Float32Array(count).fill(1.0),
    nx: new Float32Array(count),
    ny: new Float32Array(count),
    nz: new Float32Array(count),
    jump: new Uint8Array(outJump),
    is3D: true,
    _sampleVA: Int32Array.from(outVA),
    _sampleVB: Int32Array.from(outVB),
    _sampleT: Float32Array.from(outT)
  };
  if (count > 0) target.jump[0] = 1;

  updateGlbScopeTargetPositions(scene, target, 0, 0);
  return target;
}

/**
 * In-place per-frame animation update into `target.x/y/z/nx/ny/nz` with zero allocations.
 */
export function updateGlbScopeTargetPositions(scene, target, clipIdx = 0, timeSec = 0) {
  if (!scene || !target || !target._sampleVA) return;
  evaluateWorldVertices(scene, clipIdx, timeSec);

  const wv = scene.worldVerts;
  const [cx, cy, cz] = scene.center;
  const ns = scene.normScale;
  const { count, x, y, z, nx, ny, nz, _sampleVA, _sampleVB, _sampleT } = target;

  for (let i = 0; i < count; i += 1) {
    const a3 = _sampleVA[i] * 3;
    const b3 = _sampleVB[i] * 3;
    const t = _sampleT[i];
    const vx = ((wv[a3 + 0] + (wv[b3 + 0] - wv[a3 + 0]) * t) - cx) * ns;
    const vy = ((wv[a3 + 1] + (wv[b3 + 1] - wv[a3 + 1]) * t) - cy) * ns;
    const vz = ((wv[a3 + 2] + (wv[b3 + 2] - wv[a3 + 2]) * t) - cz) * ns;
    x[i] = vx;
    y[i] = vy;
    z[i] = vz;
    const nLen = Math.hypot(vx, vy, vz) || 1;
    nx[i] = vx / nLen;
    ny[i] = vy / nLen;
    nz[i] = vz / nLen;
  }
}
