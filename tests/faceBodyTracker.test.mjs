import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FACE_BODY_CHANNELS,
  TRACKING_CATEGORIES,
  resolveTrackingChannel,
  extractTrackingSignals
} from '../public/faceBodyTracker.js';

test('FACE_BODY_CHANNELS lists head, body, eyes, mouth, wave/LFO, audio, and face movements cleanly', () => {
  assert.ok(FACE_BODY_CHANNELS.length >= 88);
  assert.ok(TRACKING_CATEGORIES.length >= 8);
  assert.equal(resolveTrackingChannel('jawOpen').category, 'mouth');
  assert.equal(resolveTrackingChannel('leftHandRaise').category, 'body');
  assert.equal(resolveTrackingChannel('headYawLeft').category, 'head');
  assert.equal(resolveTrackingChannel('modLfo1').category, 'wave');
  assert.equal(resolveTrackingChannel('modLfo1').bipolar, true);
  assert.equal(resolveTrackingChannel('modBeatPulse').bipolar, undefined);
  for (const id of ['modAudioBass', 'modAudioMid', 'modAudioHigh', 'modAudioVolume', 'modAudioKick']) {
    const ch = resolveTrackingChannel(id);
    assert.ok(ch, `missing ${id}`);
    assert.equal(ch.category, 'audio');
  }
});

test('extractTrackingSignals maps blendshapes, 4x4 facial matrix head angles, and pose arms accurately', () => {
  const blendshapes = [
    { categoryName: 'jawOpen', score: 0.78 },
    { categoryName: 'eyeBlinkLeft', score: 0.91 },
    { categoryName: 'browInnerUp', score: 0.44 }
  ];

  // Rotate ~25 deg yaw right around Y axis in column-major 4x4 matrix (m20 = -sin(theta))
  const yawRad = 0.44;
  const facialMatrix = new Float32Array([
    Math.cos(yawRad), 0, -Math.sin(yawRad), 0,
    0, 1, 0, 0,
    Math.sin(yawRad), 0, Math.cos(yawRad), 0,
    0, 0, 0, 1
  ]);

  const poseLandmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  poseLandmarks[11] = { x: 0.35, y: 0.45, z: 0 }; // left shoulder
  poseLandmarks[12] = { x: 0.65, y: 0.45, z: 0 }; // right shoulder
  poseLandmarks[23] = { x: 0.38, y: 0.85, z: 0 }; // left hip
  poseLandmarks[24] = { x: 0.62, y: 0.85, z: 0 }; // right hip
  poseLandmarks[15] = { x: 0.18, y: 0.1, z: 0 };  // left wrist raised above shoulder!
  poseLandmarks[16] = { x: 0.82, y: 0.72, z: 0 }; // right wrist down, arms spread wide

  const { signals } = extractTrackingSignals({
    faceBlendshapes: blendshapes,
    facialMatrix,
    poseLandmarks
  });

  assert.ok(Math.abs(signals.jawOpen - 0.78) < 0.01);
  assert.ok(Math.abs(signals.eyeBlinkLeft - 0.91) < 0.01);
  assert.ok(Math.abs(signals.browInnerUp - 0.44) < 0.01);
  assert.ok(signals.headYawRight > 0.5 && signals.headYawLeft === 0);
  assert.ok(signals.headYawAxis > 0.75, 'Bipolar headYawAxis should swing above 0.5 on right turn');
  assert.ok(Math.abs(signals.headPitchAxis - 0.5) < 0.01, 'Neutral pitch axis stays centered at 0.5');
  assert.ok(signals.leftHandRaise > 0.8);
  assert.ok(signals.handsBalanceAxis < 0.2, 'Left hand raised drives Hands L↔R axis below 0.5');
  assert.ok(signals.armsSpread > 0.4);
});

test('extractTrackingSignals zeroes off-center head & shoulder posture when calibration offset is active', () => {
  const yawRad = 0.42;
  const facialMatrix = new Float32Array([
    Math.cos(yawRad), 0, -Math.sin(yawRad), 0,
    0, 1, 0, 0,
    Math.sin(yawRad), 0, Math.cos(yawRad), 0,
    0, 0, 0, 1
  ]);
  const uncalibrated = extractTrackingSignals({ facialMatrix });
  assert.ok(uncalibrated.signals.headYawRight > 0.5);

  const calibrated = extractTrackingSignals({
    facialMatrix,
    calibration: uncalibrated.rawPose
  });
  assert.equal(calibrated.signals.headYawRight, 0);
  assert.equal(calibrated.signals.headYawLeft, 0);
  assert.ok(Math.abs(calibrated.signals.headYawAxis - 0.5) < 0.001);
});
