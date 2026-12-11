import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseGlbContainer,
  parseGlbScene,
  parseGlbSceneAsync,
  compileGlbSceneToScopeTarget,
  updateGlbScopeTargetPositions
} from '../public/glbLoader.js';

/**
 * Helper to pack a genuine binary glTF 2.0 (.glb) buffer in memory for testing.
 */
function buildTestGlb(gltfObj, binFloatAndUintChunks) {
  const jsonBytes = Buffer.from(JSON.stringify(gltfObj), 'utf8');
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  const paddedJsonLen = jsonBytes.length + jsonPad;

  const binBytes = Buffer.from(binFloatAndUintChunks);
  const binPad = (4 - (binBytes.length % 4)) % 4;
  const paddedBinLen = binBytes.length + binPad;

  const totalLen = 12 + 8 + paddedJsonLen + 8 + paddedBinLen;
  const out = new ArrayBuffer(totalLen);
  const view = new DataView(out);
  const u8 = new Uint8Array(out);

  // Header
  view.setUint32(0, 0x46546c67, true); // 'glTF'
  view.setUint32(4, 2, true);          // v2
  view.setUint32(8, totalLen, true);

  // JSON chunk
  let off = 12;
  view.setUint32(off, paddedJsonLen, true);
  view.setUint32(off + 4, 0x4e4f534a, true);
  off += 8;
  u8.set(jsonBytes, off);
  for (let i = 0; i < jsonPad; i += 1) u8[off + jsonBytes.length + i] = 0x20;
  off += paddedJsonLen;

  // BIN chunk
  view.setUint32(off, paddedBinLen, true);
  view.setUint32(off + 4, 0x004e4942, true);
  off += 8;
  u8.set(binBytes, off);

  return out;
}

test('parseGlbContainer & parseGlbScene extract animated triangle mesh, hierarchy, and morph targets cleanly', () => {
  // Build binary buffer:
  // 0..36: 3 base vertices (3 * 3 float32 = 36 bytes)
  // 36..42: 3 uint16 indices (6 bytes + 2 pad = 8 bytes -> offset 44)
  // 44..52: 2 float32 animation times [0.0, 1.0] (8 bytes)
  // 52..76: 2 translation keyframes [0,0,0] -> [2,0,0] (24 bytes)
  // 76..112: morph target delta on Y (+1.0 per vertex) (36 bytes)
  // 112..120: 2 scalar morph weight keys [0.0, 1.0] (8 bytes)
  const bin = new ArrayBuffer(120);
  const f = new Float32Array(bin);
  const u16 = new Uint16Array(bin);

  // Base triangle (-0.5,-0.5,0), (0.5,-0.5,0), (0,0.5,0)
  f[0] = -0.5; f[1] = -0.5; f[2] = 0;
  f[3] = 0.5;  f[4] = -0.5; f[5] = 0;
  f[6] = 0.0;  f[7] = 0.5;  f[8] = 0;
  // Indices at byte 36 -> u16[18..20]
  u16[18] = 0; u16[19] = 1; u16[20] = 2;
  // Times at byte 44 -> f[11..12]
  f[11] = 0.0; f[12] = 1.0;
  // Translations at byte 52 -> f[13..18]
  f[13] = 0; f[14] = 0; f[15] = 0;
  f[16] = 2; f[17] = 0; f[18] = 0;
  // Morph Y displacement at byte 76 -> f[19..27]
  f[19] = 0; f[20] = 1.0; f[21] = 0;
  f[22] = 0; f[23] = 1.0; f[24] = 0;
  f[25] = 0; f[26] = 1.0; f[27] = 0;
  // Weights at byte 112 -> f[28..29]
  f[28] = 0.0; f[29] = 1.0;

  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'MovingTri', mesh: 0 }],
    meshes: [{
      primitives: [{
        attributes: { POSITION: 0 },
        indices: 1,
        targets: [{ POSITION: 4 }]
      }]
    }],
    animations: [{
      name: 'SlideAndMorph',
      samplers: [
        { input: 2, output: 3, interpolation: 'LINEAR' },
        { input: 2, output: 5, interpolation: 'LINEAR' }
      ],
      channels: [
        { sampler: 0, target: { node: 0, path: 'translation' } },
        { sampler: 1, target: { node: 0, path: 'weights' } }
      ]
    }],
    buffers: [{ byteLength: 120 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 6 },
      { buffer: 0, byteOffset: 44, byteLength: 8 },
      { buffer: 0, byteOffset: 52, byteLength: 24 },
      { buffer: 0, byteOffset: 76, byteLength: 36 },
      { buffer: 0, byteOffset: 112, byteLength: 8 }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
      { bufferView: 2, componentType: 5126, count: 2, type: 'SCALAR' },
      { bufferView: 3, componentType: 5126, count: 2, type: 'VEC3' },
      { bufferView: 4, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 5, componentType: 5126, count: 2, type: 'SCALAR' }
    ]
  };

  const glbBuf = buildTestGlb(gltf, bin);
  const container = parseGlbContainer(glbBuf);
  assert.equal(container.gltf.meshes.length, 1);

  const scene = parseGlbScene(glbBuf);
  assert.equal(scene.verticesCount, 3);
  assert.equal(scene.edges.length, 3);
  assert.equal(scene.animations.length, 1);
  assert.equal(scene.animations[0].name, 'SlideAndMorph');

  const target = compileGlbSceneToScopeTarget(scene, { maxPoints: 300, meshSampleMode: 'wireframe' });
  assert.equal(target.is3D, true);
  assert.ok(target.count >= 6);

  const xAt0 = target.x[0];
  const yAt0 = target.y[0];

  // Advance animation halfway to t = 0.5s -> should translate +X and morph +Y
  updateGlbScopeTargetPositions(scene, target, 0, 0.5);
  assert.ok(target.x[0] > xAt0 + 0.5, 'Animated GLB translation moves target.x cleanly');
  assert.ok(target.y[0] > yAt0 + 0.25, 'Animated GLB morph weight moves target.y cleanly');
});

test('parseGlbSceneAsync decodes KHR_draco_mesh_compression meshes accurately', async () => {
  const dracoMod = await import('draco3dgltf');
  const createEncoder = dracoMod.createEncoderModule || dracoMod.default?.createEncoderModule;
  const encoderMod = await createEncoder({});
  const encoder = new encoderMod.Encoder();
  const builder = new encoderMod.MeshBuilder();
  const mesh = new encoderMod.Mesh();

  const verts = new Float32Array([
    -1, -1, 0,
     1, -1, 0,
     0,  1, 0,
     0,  0, 1
  ]);
  const indices = new Uint32Array([0, 1, 2, 0, 1, 3, 1, 2, 3, 2, 0, 3]);
  builder.AddFacesToMesh(mesh, 4, indices);
  const posAttrId = builder.AddFloatAttributeToMesh(mesh, encoderMod.POSITION, 4, 3, verts);

  const encoded = new encoderMod.DracoInt8Array();
  encoder.SetSpeedOptions(5, 5);
  const byteLen = encoder.EncodeMeshToDracoBuffer(mesh, encoded);
  const dracoBytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i += 1) dracoBytes[i] = encoded.GetValue(i);

  encoderMod.destroy(encoded);
  encoderMod.destroy(mesh);
  encoderMod.destroy(builder);
  encoderMod.destroy(encoder);

  // Accessors WITHOUT bufferViews (just like real Draco-compressed glTF!)
  const gltf = {
    asset: { version: '2.0' },
    extensionsUsed: ['KHR_draco_mesh_compression'],
    extensionsRequired: ['KHR_draco_mesh_compression'],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'DracoTetra', mesh: 0 }],
    meshes: [{
      primitives: [{
        attributes: { POSITION: 0 },
        indices: 1,
        extensions: {
          KHR_draco_mesh_compression: {
            bufferView: 0,
            attributes: { POSITION: posAttrId }
          }
        }
      }]
    }],
    buffers: [{ byteLength: dracoBytes.byteLength }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: dracoBytes.byteLength }],
    accessors: [
      { componentType: 5126, count: 4, type: 'VEC3' },
      { componentType: 5123, count: 12, type: 'SCALAR' }
    ]
  };

  const glbBuf = buildTestGlb(gltf, dracoBytes);
  const scene = await parseGlbSceneAsync(glbBuf);
  assert.ok(scene.verticesCount >= 4, 'Draco decoded vertices cleanly');
  assert.ok(scene.edges.length >= 6, 'Draco decoded tetrahedron edges cleanly');
  const target = compileGlbSceneToScopeTarget(scene, { maxPoints: 400, meshSampleMode: 'wireframe' });
  assert.equal(target.is3D, true);
  assert.ok(target.count >= 12);
});
