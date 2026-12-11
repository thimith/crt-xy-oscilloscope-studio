import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_3D_TARGETS,
  MESH_SAMPLE_MODES,
  parseObjText,
  buildProcedural3DMesh,
  compileMeshToScopeTarget
} from '../public/objLoader3d.js';

test('parseObjText parses Wavefront OBJ faces, lines, and normalizes 3D geometry', () => {
  const objText = `
# Cube snippet
v -2 -2 -2
v  2 -2 -2
v  2  2 -2
v -2  2 -2
f 1 2 3 4
l 1 3
`;
  const mesh = parseObjText(objText);
  assert.equal(mesh.vertices.length, 4);
  assert.ok(mesh.edges.length >= 5);
  for (const [x, y, z] of mesh.vertices) {
    assert.ok(Math.abs(x) <= 0.8 && Math.abs(y) <= 0.8 && Math.abs(z) <= 0.8);
  }
});

test('buildProcedural3DMesh & compileMeshToScopeTarget compile all built-in 3D objects cleanly', () => {
  assert.ok(BUILTIN_3D_TARGETS.length >= 5);
  assert.ok(MESH_SAMPLE_MODES.length >= 3);

  for (const t of BUILTIN_3D_TARGETS) {
    const mesh = buildProcedural3DMesh(t.id);
    const compiled = compileMeshToScopeTarget(mesh, { maxPoints: 4000, meshSampleMode: 'wireframe' });
    assert.equal(compiled.is3D, true);
    assert.ok(compiled.count > 100);
    assert.equal(compiled.z.length, compiled.count);
  }
});
