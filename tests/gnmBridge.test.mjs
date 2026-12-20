import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGnmBinaryPacket, GnmLiveClient, mirrorBlendshapesLR } from '../public/gnmBridge.js';

test('parseGnmBinaryPacket decodes GNM3 binary coordinate frames and reuses buffers cleanly', () => {
  const count = 3;
  const buf = new ArrayBuffer(12 + count * 12);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x334d4e47, true); // 'GNM3'
  dv.setUint32(4, count, true);
  dv.setUint32(8, 1, true); // trackingActive
  const f32 = new Float32Array(buf, 12, count * 3);
  f32.set([0.1, 0.2, 0.3, -0.4, 0.5, 0.0, 0.0, -0.6, 0.8]);

  const jumps = new Uint8Array([1, 0, 1]);
  const res1 = parseGnmBinaryPacket(buf, null, jumps);
  assert.ok(res1);
  assert.equal(res1.trackingActive, true);
  assert.equal(res1.target.count, 3);
  assert.equal(res1.target.is3D, true);
  assert.ok(Math.abs(res1.target.x[0] - 0.1) < 1e-6);
  assert.ok(Math.abs(res1.target.y[2] - -0.6) < 1e-6);
  assert.ok(res1.target.luma[2] > res1.target.luma[0], 'Protruding +Z nose/front vertices receive higher luminance');
  assert.deepEqual(Array.from(res1.target.jump), [1, 0, 1]);

  // Second frame reuses typed arrays in place with zero reallocation
  f32[0] = 0.77;
  dv.setUint32(8, 0, true);
  const res2 = parseGnmBinaryPacket(buf, res1.target, jumps);
  assert.strictEqual(res2.target, res1.target);
  assert.equal(res2.trackingActive, false);
  assert.ok(Math.abs(res2.target.x[0] - 0.77) < 1e-6);
});

test('GnmLiveClient.sendTrackingPose forwards blendshapes, pose, and exprGain cleanly', () => {
  const sent = [];
  const client = new GnmLiveClient();
  client.connected = true;
  client.ws = { readyState: 1, send: (raw) => sent.push(JSON.parse(raw)) };
  client.sendTrackingPose({
    blendshapes: { jawOpen: 0.72, cheekPuff: 0.55 },
    pose: { pitch: 0.35, yaw: -0.2, roll: 0.1 },
    exprGain: 1.9,
    nowMs: 100
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'pose');
  assert.equal(sent[0].blendshapes.jawOpen, 0.72);
  assert.equal(sent[0].blendshapes.cheekPuff, 0.55);
  assert.equal(sent[0].pose.pitch, 0.35);
  assert.equal(sent[0].exprGain, 1.9);

  client.sendTrackingPose({
    blendshapes: { mouthLeft: 0.8, jawLeft: 0.6, mouthSmileRight: 0.9, jawOpen: 0.5 },
    pose: { pitch: 0, yaw: 0, roll: 0 },
    mirrorLR: true,
    nowMs: 200
  });
  assert.equal(sent.length, 2);
  assert.equal(sent[1].blendshapes.mouthRight, 0.8);
  assert.equal(sent[1].blendshapes.jawRight, 0.6);
  assert.equal(sent[1].blendshapes.mouthSmileLeft, 0.9);
  assert.equal(sent[1].blendshapes.mouthLeft, undefined);
  assert.equal(sent[1].blendshapes.jawOpen, 0.5);
});

test('mirrorBlendshapesLR swaps all Left/Right ARKit keys while preserving centered channels', () => {
  const mirrored = mirrorBlendshapesLR({
    mouthLeft: 0.7,
    mouthRight: 0.1,
    eyeBlinkLeft: 0.9,
    browDownRight: 0.4,
    eyeLookInLeft: 0.3,
    cheekPuff: 0.6,
    tongueOut: 0.25
  });
  assert.deepEqual(mirrored, {
    mouthRight: 0.7,
    mouthLeft: 0.1,
    eyeBlinkRight: 0.9,
    browDownLeft: 0.4,
    eyeLookInRight: 0.3,
    cheekPuff: 0.6,
    tongueOut: 0.25
  });
});
