/**
 * Complete Real-Time Facial Blendshapes, Head Pose, & Body Movement Tracker.
 * Powers 66 live tracking channels (14 Head/Body + 52 ARKit Facial Blendshapes)
 * from MediaPipe FaceLandmarker + PoseLandmarker, with pure unit-testable math.
 */

export const TRACKING_CATEGORIES = [
  { id: 'all', label: 'All (88)' },
  { id: 'audio', label: 'Audio Levels (5)' },
  { id: 'wave', label: 'Waves & LFOs (7)' },
  { id: 'axes', label: 'Opposite Axes (10)' },
  { id: 'head', label: 'Head Pose' },
  { id: 'body', label: 'Body & Hands' },
  { id: 'eyes', label: 'Eyes & Brows' },
  { id: 'mouth', label: 'Mouth & Jaw' },
  { id: 'face', label: 'Cheeks & Nose' }
];

export const FACE_BODY_CHANNELS = [
  // LIVE AUDIO SPECTRUM & VOLUME MODULATORS (5)
  { id: 'modAudioBass', label: 'Audio Bass', category: 'audio', description: 'Live Bass frequency band level (0→1) from YouTube / Audio / Synth' },
  { id: 'modAudioMid', label: 'Audio Mid', category: 'audio', description: 'Live Midrange frequency band level (0→1) from YouTube / Audio / Synth' },
  { id: 'modAudioHigh', label: 'Audio High', category: 'audio', description: 'Live High / Treble frequency band level (0→1) from YouTube / Audio / Synth' },
  { id: 'modAudioVolume', label: 'Audio Volume', category: 'audio', description: 'Live overall Audio loudness / RMS energy (0→1)' },
  { id: 'modAudioKick', label: 'Audio Kick Gate', category: 'audio', description: 'Live Kick onset / sub-bass punch above Kick Threshold' },

  // SYNTH WAVES & LFO MODULATORS (7)
  { id: 'modLfo1', label: 'LFO 1 Wave', category: 'wave', bipolar: true, description: 'Live oscillator from Sound -> LFO 1 (Shape & Rate)' },
  { id: 'modLfo2', label: 'LFO 2 Wave', category: 'wave', bipolar: true, description: 'Live oscillator from Sound -> LFO 2 (Shape & Rate)' },
  { id: 'modWaveX', label: 'Synth Wave X (BPM)', category: 'wave', bipolar: true, description: 'Wave X shape driven at BPM x Harmonic Ratio X' },
  { id: 'modWaveY', label: 'Synth Wave Y (BPM)', category: 'wave', bipolar: true, description: 'Wave Y shape driven at BPM x Harmonic Ratio Y' },
  { id: 'modWaveFold', label: 'Wavefold / FM Morph', category: 'wave', bipolar: true, description: 'Non-linear wavefold + FM contour from Synth knobs' },
  { id: 'modBeatPulse', label: 'BPM Beat Sawtooth', category: 'wave', description: 'Unipolar 0→1 tempo ramp locked to BPM' },
  { id: 'modSampleHold', label: 'Stepped Random (S&H)', category: 'wave', bipolar: true, description: 'Random stepped control voltage clocked to BPM' },

  // BIPOLAR OPPOSITE-PAIR AXES (10: center 0.50 = 0, pushes both minus & plus)
  { id: 'headYawAxis', label: 'Head Turn L↔R', category: 'axes', bipolar: true, description: 'Full left (-1) to right (+1) head yaw axis' },
  { id: 'headPitchAxis', label: 'Head Tilt Dn↔Up', category: 'axes', bipolar: true, description: 'Full chin down (-1) to chin up (+1) head pitch axis' },
  { id: 'headRollAxis', label: 'Head Roll L↔R', category: 'axes', bipolar: true, description: 'Full roll left (-1) to roll right (+1) axis' },
  { id: 'eyeGazeXAxis', label: 'Eye Gaze L↔R', category: 'axes', bipolar: true, description: 'Horizontal pupil look left (-1) to right (+1)' },
  { id: 'eyeGazeYAxis', label: 'Eye Gaze Dn↔Up', category: 'axes', bipolar: true, description: 'Vertical pupil look down (-1) to up (+1)' },
  { id: 'jawXAxis', label: 'Jaw Slide L↔R', category: 'axes', bipolar: true, description: 'Jaw left (-1) to jaw right (+1)' },
  { id: 'mouthXAxis', label: 'Mouth Slide L↔R', category: 'axes', bipolar: true, description: 'Mouth shift left (-1) to right (+1)' },
  { id: 'mouthMoodAxis', label: 'Frown ↔ Smile', category: 'axes', bipolar: true, description: 'Mouth frown (-1) to smile (+1)' },
  { id: 'browSymAxis', label: 'Brows Dn↔Up', category: 'axes', bipolar: true, description: 'Furrow down (-1) to raise brows up (+1)' },
  { id: 'handsBalanceAxis', label: 'Hands L ↔ R', category: 'axes', bipolar: true, description: 'Left hand up (-1) vs right hand up (+1)' },

  // HEAD POSE & POSITION (8)
  { id: 'headYawLeft', label: 'Head Turn Left', category: 'head', description: 'Turn head left (yaw -)' },
  { id: 'headYawRight', label: 'Head Turn Right', category: 'head', description: 'Turn head right (yaw +)' },
  { id: 'headPitchUp', label: 'Head Tilt Up', category: 'head', description: 'Chin raised / look up' },
  { id: 'headPitchDown', label: 'Head Tilt Down', category: 'head', description: 'Chin lowered / nod down' },
  { id: 'headRollLeft', label: 'Head Roll Left', category: 'head', description: 'Tilt left ear toward shoulder' },
  { id: 'headRollRight', label: 'Head Roll Right', category: 'head', description: 'Tilt right ear toward shoulder' },
  { id: 'headScale', label: 'Head Proximity (Close/Far)', category: 'head', description: 'Distance of head toward camera' },
  { id: 'headMove', label: 'Head Motion Velocity', category: 'head', description: 'Rapid head shake or bobbing' },

  // BODY & HANDS (6)
  { id: 'leftHandRaise', label: 'Left Hand Elevation', category: 'body', description: 'Height of left wrist relative to hip/shoulder' },
  { id: 'rightHandRaise', label: 'Right Hand Elevation', category: 'body', description: 'Height of right wrist relative to hip/shoulder' },
  { id: 'armsSpread', label: 'Arms Spread Width', category: 'body', description: 'Horizontal span between wrists' },
  { id: 'shoulderTilt', label: 'Shoulder Lean / Roll', category: 'body', description: 'Left-right shoulder tilt angle' },
  { id: 'bodyLean', label: 'Torso Lean Lateral', category: 'body', description: 'Upper body shift left/right' },
  { id: 'bodyEnergy', label: 'Body Kinetic Energy', category: 'body', description: 'Overall shoulder + arm movement speed' },

  // EYES & BROWS (19 ARKit blendshapes)
  { id: 'browDownLeft', label: 'Brow Down Left', category: 'eyes', description: 'Furrow left eyebrow downward' },
  { id: 'browDownRight', label: 'Brow Down Right', category: 'eyes', description: 'Furrow right eyebrow downward' },
  { id: 'browInnerUp', label: 'Brow Inner Up', category: 'eyes', description: 'Raise inner eyebrows together' },
  { id: 'browOuterUpLeft', label: 'Brow Outer Up Left', category: 'eyes', description: 'Arch outer left eyebrow' },
  { id: 'browOuterUpRight', label: 'Brow Outer Up Right', category: 'eyes', description: 'Arch outer right eyebrow' },
  { id: 'eyeBlinkLeft', label: 'Eye Blink Left', category: 'eyes', description: 'Close left eyelid' },
  { id: 'eyeBlinkRight', label: 'Eye Blink Right', category: 'eyes', description: 'Close right eyelid' },
  { id: 'eyeWideLeft', label: 'Eye Wide Left', category: 'eyes', description: 'Widen left eye' },
  { id: 'eyeWideRight', label: 'Eye Wide Right', category: 'eyes', description: 'Widen right eye' },
  { id: 'eyeSquintLeft', label: 'Eye Squint Left', category: 'eyes', description: 'Squint lower left eyelid' },
  { id: 'eyeSquintRight', label: 'Eye Squint Right', category: 'eyes', description: 'Squint lower right eyelid' },
  { id: 'eyeLookUpLeft', label: 'Eye Look Up Left', category: 'eyes', description: 'Left pupil gaze up' },
  { id: 'eyeLookUpRight', label: 'Eye Look Up Right', category: 'eyes', description: 'Right pupil gaze up' },
  { id: 'eyeLookDownLeft', label: 'Eye Look Down Left', category: 'eyes', description: 'Left pupil gaze down' },
  { id: 'eyeLookDownRight', label: 'Eye Look Down Right', category: 'eyes', description: 'Right pupil gaze down' },
  { id: 'eyeLookInLeft', label: 'Eye Look In Left', category: 'eyes', description: 'Left pupil gaze inward' },
  { id: 'eyeLookInRight', label: 'Eye Look In Right', category: 'eyes', description: 'Right pupil gaze inward' },
  { id: 'eyeLookOutLeft', label: 'Eye Look Out Left', category: 'eyes', description: 'Left pupil gaze outward' },
  { id: 'eyeLookOutRight', label: 'Eye Look Out Right', category: 'eyes', description: 'Right pupil gaze outward' },

  // MOUTH & JAW (27 ARKit blendshapes)
  { id: 'jawOpen', label: 'Jaw Open', category: 'mouth', description: 'Drop jaw / open mouth wide' },
  { id: 'jawForward', label: 'Jaw Forward', category: 'mouth', description: 'Push lower jaw forward' },
  { id: 'jawLeft', label: 'Jaw Left', category: 'mouth', description: 'Slide jaw left' },
  { id: 'jawRight', label: 'Jaw Right', category: 'mouth', description: 'Slide jaw right' },
  { id: 'mouthSmileLeft', label: 'Mouth Smile Left', category: 'mouth', description: 'Pull left mouth corner up' },
  { id: 'mouthSmileRight', label: 'Mouth Smile Right', category: 'mouth', description: 'Pull right mouth corner up' },
  { id: 'mouthFrownLeft', label: 'Mouth Frown Left', category: 'mouth', description: 'Pull left mouth corner down' },
  { id: 'mouthFrownRight', label: 'Mouth Frown Right', category: 'mouth', description: 'Pull right mouth corner down' },
  { id: 'mouthPucker', label: 'Mouth Pucker', category: 'mouth', description: 'Purse lips inward/kiss' },
  { id: 'mouthFunnel', label: 'Mouth Funnel (O)', category: 'mouth', description: 'Open O-shape funnel lips' },
  { id: 'mouthClose', label: 'Mouth Close', category: 'mouth', description: 'Seal lips over closed teeth' },
  { id: 'mouthLeft', label: 'Mouth Slide Left', category: 'mouth', description: 'Shift mouth left' },
  { id: 'mouthRight', label: 'Mouth Slide Right', category: 'mouth', description: 'Shift mouth right' },
  { id: 'mouthDimpleLeft', label: 'Mouth Dimple Left', category: 'mouth', description: 'Pull left cheek dimple' },
  { id: 'mouthDimpleRight', label: 'Mouth Dimple Right', category: 'mouth', description: 'Pull right cheek dimple' },
  { id: 'mouthStretchLeft', label: 'Mouth Stretch Left', category: 'mouth', description: 'Pull left lip sideways' },
  { id: 'mouthStretchRight', label: 'Mouth Stretch Right', category: 'mouth', description: 'Pull right lip sideways' },
  { id: 'mouthPressLeft', label: 'Mouth Press Left', category: 'mouth', description: 'Press left lips flat' },
  { id: 'mouthPressRight', label: 'Mouth Press Right', category: 'mouth', description: 'Press right lips flat' },
  { id: 'mouthRollLower', label: 'Mouth Roll Lower', category: 'mouth', description: 'Roll lower lip under teeth' },
  { id: 'mouthRollUpper', label: 'Mouth Roll Upper', category: 'mouth', description: 'Roll upper lip under teeth' },
  { id: 'mouthShrugLower', label: 'Mouth Shrug Lower', category: 'mouth', description: 'Push lower lip outward/up' },
  { id: 'mouthShrugUpper', label: 'Mouth Shrug Upper', category: 'mouth', description: 'Push upper lip outward' },
  { id: 'mouthLowerDownLeft', label: 'Mouth Lower Down Left', category: 'mouth', description: 'Pull left lower lip down' },
  { id: 'mouthLowerDownRight', label: 'Mouth Lower Down Right', category: 'mouth', description: 'Pull right lower lip down' },
  { id: 'mouthUpperUpLeft', label: 'Mouth Upper Up Left', category: 'mouth', description: 'Raise left upper lip' },
  { id: 'mouthUpperUpRight', label: 'Mouth Upper Up Right', category: 'mouth', description: 'Raise right upper lip' },

  // CHEEKS, NOSE & EXPRESSIVE (6 ARKit blendshapes)
  { id: 'cheekPuff', label: 'Cheek Puff', category: 'face', description: 'Inflate both cheeks with air' },
  { id: 'cheekSquintLeft', label: 'Cheek Squint Left', category: 'face', description: 'Raise left cheek' },
  { id: 'cheekSquintRight', label: 'Cheek Squint Right', category: 'face', description: 'Raise right cheek' },
  { id: 'noseSneerLeft', label: 'Nose Sneer Left', category: 'face', description: 'Scrunch left nostril upward' },
  { id: 'noseSneerRight', label: 'Nose Sneer Right', category: 'face', description: 'Scrunch right nostril upward' },
  { id: 'tongueOut', label: 'Tongue Out', category: 'face', description: 'Stick tongue out (model dependent)' }
];

export function resolveTrackingChannel(id) {
  return FACE_BODY_CHANNELS.find((c) => c.id === id) || null;
}

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function applyBipolarAxes(out) {
  out.headYawAxis = clamp01(0.5 + (out.headYawRight - out.headYawLeft) * 0.5);
  out.headPitchAxis = clamp01(0.5 + (out.headPitchUp - out.headPitchDown) * 0.5);
  out.headRollAxis = clamp01(0.5 + (out.headRollRight - out.headRollLeft) * 0.5);
  out.eyeGazeXAxis = clamp01(0.5 + ((out.eyeLookOutRight + out.eyeLookInLeft) - (out.eyeLookOutLeft + out.eyeLookInRight)) * 0.25);
  out.eyeGazeYAxis = clamp01(0.5 + ((out.eyeLookUpLeft + out.eyeLookUpRight) - (out.eyeLookDownLeft + out.eyeLookDownRight)) * 0.25);
  out.jawXAxis = clamp01(0.5 + (out.jawRight - out.jawLeft) * 0.5);
  out.mouthXAxis = clamp01(0.5 + (out.mouthRight - out.mouthLeft) * 0.5);
  out.mouthMoodAxis = clamp01(0.5 + ((out.mouthSmileLeft + out.mouthSmileRight) - (out.mouthFrownLeft + out.mouthFrownRight)) * 0.25);
  out.browSymAxis = clamp01(0.5 + (out.browInnerUp - (out.browDownLeft + out.browDownRight) * 0.5) * 0.5);
  out.handsBalanceAxis = clamp01(0.5 + (out.rightHandRaise - out.leftHandRaise) * 0.5);
}

/**
 * Extracts normalized [0..1] values for all 66 channels from MediaPipe results.
 * Supports smooth fallback when only face OR only pose is visible.
 */
export function extractTrackingSignals({
  faceLandmarks = null,
  faceBlendshapes = null,
  facialMatrix = null,
  poseLandmarks = null,
  prevSignals = {},
  prevAnchor = null,
  calibration = null
} = {}) {
  const out = {};
  for (const ch of FACE_BODY_CHANNELS) {
    out[ch.id] = ch.bipolar ? 0.5 : 0;
  }

  // 1. Copy all MediaPipe ARKit face blendshape scores
  if (Array.isArray(faceBlendshapes)) {
    for (const cat of faceBlendshapes) {
      if (!cat || cat.categoryName === '_neutral') continue;
      if (cat.categoryName in out) {
        out[cat.categoryName] = clamp01(cat.score || 0);
      }
    }
  }

  // 2. Head Pose (from 4x4 transformation matrix if available, else 3D face landmark geometry)
  let yaw = 0; // -1 left .. +1 right
  let pitch = 0; // -1 down .. +1 up
  let roll = 0; // -1 left .. +1 right
  let headScale = 0;
  let anchorX = prevAnchor?.hx ?? 0.5;
  let anchorY = prevAnchor?.hy ?? 0.5;

  if (facialMatrix && facialMatrix.length >= 12) {
    // Column-major 4x4 rotation matrix
    const m00 = facialMatrix[0];
    const m10 = facialMatrix[1];
    const m20 = facialMatrix[2];
    const m21 = facialMatrix[6];
    const m22 = facialMatrix[10];
    yaw = Math.asin(Math.max(-1, Math.min(1, -m20)));
    pitch = Math.atan2(m21, m22);
    roll = Math.atan2(m10, m00);
  } else if (faceLandmarks && faceLandmarks.length > 263) {
    const nose = faceLandmarks[1];
    const leftEye = faceLandmarks[33];
    const rightEye = faceLandmarks[263];
    const chin = faceLandmarks[152];
    const brow = faceLandmarks[10];
    if (nose && leftEye && rightEye && chin && brow) {
      const eyeMidX = (leftEye.x + rightEye.x) * 0.5;
      const eyeMidY = (leftEye.y + rightEye.y) * 0.5;
      const faceW = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y) || 0.12;
      const faceH = Math.hypot(chin.x - brow.x, chin.y - brow.y) || 0.18;
      yaw = ((nose.x - eyeMidX) / faceW) * 1.9;
      pitch = (((nose.y - eyeMidY) / faceH) - 0.19) * -2.8;
      roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);
      headScale = clamp01((faceW - 0.08) / 0.24);
      anchorX = nose.x;
      anchorY = nose.y;
    }
  }

  if (faceLandmarks && faceLandmarks.length > 263 && headScale === 0) {
    const leftEye = faceLandmarks[33];
    const rightEye = faceLandmarks[263];
    const nose = faceLandmarks[1];
    if (leftEye && rightEye) {
      const faceW = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);
      headScale = clamp01((faceW - 0.08) / 0.24);
    }
    if (nose) {
      anchorX = nose.x;
      anchorY = nose.y;
    }
  }

  const rawYaw = yaw;
  const rawPitch = pitch;
  const rawRoll = roll;
  if (calibration) {
    yaw -= Number(calibration.yaw) || 0;
    pitch -= Number(calibration.pitch) || 0;
    roll -= Number(calibration.roll) || 0;
  }

  // Note mirrored webcam convention is natural: yaw norm mapped smoothly
  const maxTurnRad = 0.65;
  out.headYawLeft = clamp01(-yaw / maxTurnRad);
  out.headYawRight = clamp01(yaw / maxTurnRad);
  out.headPitchUp = clamp01(pitch / 0.55);
  out.headPitchDown = clamp01(-pitch / 0.55);
  out.headRollLeft = clamp01(-roll / 0.55);
  out.headRollRight = clamp01(roll / 0.55);
  out.headScale = headScale;

  if (prevAnchor) {
    const move = Math.hypot(anchorX - prevAnchor.hx, anchorY - prevAnchor.hy);
    out.headMove = clamp01((prevSignals.headMove || 0) * 0.65 + move * 14.0);
  }

  // 3. Body & Hands from PoseLandmarker (33 landmarks)
  let bodyVel = 0;
  let rawShoulderAngle = 0;
  let poseMidX = prevAnchor?.px ?? 0.5;
  let poseMidY = prevAnchor?.py ?? 0.5;
  if (poseLandmarks && poseLandmarks.length >= 25) {
    const lShoulder = poseLandmarks[11];
    const rShoulder = poseLandmarks[12];
    const lWrist = poseLandmarks[15];
    const rWrist = poseLandmarks[16];
    const lHip = poseLandmarks[23];
    const rHip = poseLandmarks[24];
    const shoulderSpan = lShoulder && rShoulder ? Math.hypot(rShoulder.x - lShoulder.x, rShoulder.y - lShoulder.y) : 0.25;

    if (lShoulder && rShoulder) {
      poseMidX = (lShoulder.x + rShoulder.x) * 0.5;
      poseMidY = (lShoulder.y + rShoulder.y) * 0.5;
      const sAngle = Math.atan2(rShoulder.y - lShoulder.y, rShoulder.x - lShoulder.x);
      rawShoulderAngle = sAngle;
      const effSAngle = calibration ? sAngle - (Number(calibration.shoulderAngle) || 0) : sAngle;
      const effMidX = calibration ? poseMidX - (Number(calibration.poseMidXOffset) || 0) : poseMidX;
      out.shoulderTilt = clamp01(0.5 + effSAngle / 0.65);
      out.bodyLean = clamp01(0.5 + (effMidX - 0.5) * 1.8);
    }
    if (lWrist && lShoulder) {
      const torsoH = lHip ? Math.max(0.15, Math.abs(lHip.y - lShoulder.y)) : 0.35;
      out.leftHandRaise = clamp01((lShoulder.y + torsoH * 0.45 - lWrist.y) / (torsoH * 1.35));
    }
    if (rWrist && rShoulder) {
      const torsoH = rHip ? Math.max(0.15, Math.abs(rHip.y - rShoulder.y)) : 0.35;
      out.rightHandRaise = clamp01((rShoulder.y + torsoH * 0.45 - rWrist.y) / (torsoH * 1.35));
    }
    if (lWrist && rWrist && shoulderSpan > 0.04) {
      const wristSpan = Math.hypot(rWrist.x - lWrist.x, rWrist.y - lWrist.y);
      out.armsSpread = clamp01((wristSpan / shoulderSpan - 0.6) / 2.8);
    }
    if (prevAnchor) {
      const dBody = Math.hypot(poseMidX - prevAnchor.px, poseMidY - prevAnchor.py);
      const dWrists =
        (lWrist && prevAnchor.lwx !== undefined ? Math.hypot(lWrist.x - prevAnchor.lwx, lWrist.y - prevAnchor.lwy) : 0) +
        (rWrist && prevAnchor.rwx !== undefined ? Math.hypot(rWrist.x - prevAnchor.rwx, rWrist.y - prevAnchor.rwy) : 0);
      bodyVel = clamp01((prevSignals.bodyEnergy || 0) * 0.6 + (dBody + dWrists * 0.5) * 10.0);
    }
    out.bodyEnergy = bodyVel;
    applyBipolarAxes(out);

    return {
      signals: out,
      rawPose: {
        yaw: rawYaw,
        pitch: rawPitch,
        roll: rawRoll,
        shoulderAngle: rawShoulderAngle,
        poseMidXOffset: poseMidX - 0.5
      },
      anchor: {
        hx: anchorX,
        hy: anchorY,
        px: poseMidX,
        py: poseMidY,
        lwx: lWrist?.x,
        lwy: lWrist?.y,
        rwx: rWrist?.x,
        rwy: rWrist?.y
      }
    };
  }

  applyBipolarAxes(out);

  return {
    signals: out,
    rawPose: {
      yaw: rawYaw,
      pitch: rawPitch,
      roll: rawRoll,
      shoulderAngle: rawShoulderAngle,
      poseMidXOffset: poseMidX - 0.5
    },
    anchor: {
      hx: anchorX,
      hy: anchorY,
      px: poseMidX,
      py: poseMidY
    }
  };
}

export class FaceBodyTracker {
  constructor() {
    this.faceLandmarker = null;
    this.poseLandmarker = null;
    this.modelsReady = false;
    this.modelsLoading = false;
    this.modelError = null;
    this.cameraRunning = false;
    this.stream = null;
    this.videoEl = null;
    this.lastVideoTime = -1;
    this.lastDetectMs = 0;

    this.signals = {};
    this.manualValues = {};
    for (const ch of FACE_BODY_CHANNELS) {
      this.signals[ch.id] = ch.bipolar ? 0.5 : 0;
    }
    this.prevAnchor = null;
    this.latestFaceLandmarks = null;
    this.latestPoseLandmarks = null;
    this.latestFaceBlendshapes = null;
    this.activeCameraLabel = '';
    this.calibration = null;
    this.lastRawPose = null;
  }

  async initModels() {
    if (this.modelsReady) return true;
    if (this.modelsPromise) return this.modelsPromise;
    this.modelsLoading = true;
    this.modelError = null;
    this.modelsPromise = (async () => {
      try {
        const mp = await import('/vendor/mediapipe/vision_bundle.mjs');
        const vision = await mp.FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');
        const createForDelegate = async (delegate) =>
          Promise.all([
            mp.FaceLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate },
              runningMode: 'VIDEO',
              numFaces: 1,
              minFaceDetectionConfidence: 0.45,
              minFacePresenceConfidence: 0.45,
              minTrackingConfidence: 0.45,
              outputFaceBlendshapes: true,
              outputFacialTransformationMatrixes: true
            }),
            mp.PoseLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: '/models/pose_landmarker_lite.task', delegate },
              runningMode: 'VIDEO',
              numPoses: 1,
              minPoseDetectionConfidence: 0.45,
              minPosePresenceConfidence: 0.45,
              minTrackingConfidence: 0.45
            })
          ]);

        let pair = null;
        try {
          pair = await createForDelegate('GPU');
        } catch {
          pair = await createForDelegate('CPU');
        }
        this.faceLandmarker = pair[0];
        this.poseLandmarker = pair[1];
        this.modelsReady = true;
        return true;
      } catch (err) {
        this.modelError = err?.message || 'Could not initialize MediaPipe face/pose models.';
        return false;
      } finally {
        this.modelsLoading = false;
        this.modelsPromise = null;
      }
    })();
    return this.modelsPromise;
  }

  async startCamera(videoEl, deviceId = '') {
    this.stopCamera();
    this.videoEl = videoEl;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.modelError = 'Webcam API unavailable in this browser.';
      return false;
    }

    // Acquire webcam stream; when no explicit camera is picked, prefer real hardware cameras over virtual drivers (e.g. Snap Camera / OBS Virtual)
    const attempts = [];
    if (deviceId) {
      attempts.push({ audio: false, video: { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } } });
      attempts.push({ audio: false, video: { deviceId: { ideal: deviceId } } });
    } else if (navigator.mediaDevices?.enumerateDevices) {
      try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const cams = devs.filter((d) => d.kind === 'videoinput' && d.deviceId);
        const isVirtual = (d) => /snap camera|obs virtual|manycam|youcam|virtual/i.test(d.label || '');
        const physical = cams.filter((d) => !isVirtual(d));
        const virtuals = cams.filter((d) => isVirtual(d));
        for (const cam of [...physical, ...virtuals]) {
          attempts.push({ audio: false, video: { deviceId: { exact: cam.deviceId }, width: { ideal: 640 }, height: { ideal: 480 } } });
        }
      } catch {
        // Fallback below
      }
      attempts.push({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
    } else {
      attempts.push({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
    }
    attempts.push({ audio: false, video: true });

    let stream = null;
    let lastErr = null;
    for (const constraints of attempts) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (err) {
        lastErr = err;
      }
    }

    // If primary camera was busy/locked (e.g. another app/tab), try remaining enumerated cameras automatically
    if (!stream && !deviceId && navigator.mediaDevices?.enumerateDevices) {
      try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const cams = devs.filter((d) => d.kind === 'videoinput' && d.deviceId);
        for (const cam of cams) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: { exact: cam.deviceId } } });
            break;
          } catch (err) {
            lastErr = err;
          }
        }
      } catch {
        // Ignore enumerate fallback error
      }
    }

    if (!stream) {
      const errName = String(lastErr?.name || '');
      const errMsg = String(lastErr?.message || '');
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || /denied|permission/i.test(errMsg)) {
        this.modelError = 'Camera blocked: Permission denied in browser/OS privacy settings.';
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError' || /requested device not found/i.test(errMsg)) {
        this.modelError = 'No webcam found: Connect or enable a camera device.';
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError' || errName === 'AbortError' || /in use|Could not start video source/i.test(errMsg)) {
        this.modelError = 'Camera busy: Another app or browser tab is holding your webcam (close OBS/Zoom/other tab or pick another camera).';
      } else if (errName === 'OverconstrainedError' || errName === 'ConstraintNotSatisfiedError') {
        this.modelError = `Camera unsupported constraints (${lastErr?.constraint || 'resolution'}) — select Default Camera.`;
      } else {
        this.modelError = `Camera failed (${errName || 'Error'}): ${errMsg || 'Unknown device error'}.`;
      }
      this.stopCamera();
      return false;
    }

    try {
      this.stream = stream;
      videoEl.srcObject = stream;
      await videoEl.play();
      if (!this.modelsReady) {
        const ok = await this.initModels();
        if (!ok) {
          this.modelError = `Tracking model error: ${this.modelError || 'Could not load MediaPipe assets'}`;
          this.stopCamera();
          return false;
        }
      }
      this.cameraRunning = true;
      this.videoOnlyFallback = false;
      this.lastVideoTime = -1;
      this.activeCameraLabel = stream.getVideoTracks()[0]?.label || 'Webcam';
      this.modelError = null;
      return true;
    } catch (err) {
      this.modelError = `Camera video playback failed: ${err?.message || err?.name || 'Playback error'}.`;
      this.stopCamera();
      return false;
    }
  }

  async startVideoOnlyFallback(videoEl, deviceId = '') {
    if (this.stream && videoEl.srcObject === this.stream && videoEl.readyState >= 2) return true;
    if (!navigator.mediaDevices?.getUserMedia) return false;
    try {
      const constraints = deviceId
        ? { audio: false, video: { deviceId: { ideal: deviceId } } }
        : { audio: false, video: { facingMode: 'user' } };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.stream = stream;
      this.videoEl = videoEl;
      videoEl.srcObject = stream;
      await videoEl.play();
      this.videoOnlyFallback = true;
      return true;
    } catch {
      return false;
    }
  }

  stopCamera() {
    this.cameraRunning = false;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    this.latestFaceLandmarks = null;
    this.latestPoseLandmarks = null;
    this.latestFaceBlendshapes = null;
    this.activeCameraLabel = '';
  }

  calibrateZero() {
    if (!this.lastRawPose) return false;
    this.calibration = { ...this.lastRawPose };
    const zeroKeys = ['headYawLeft', 'headYawRight', 'headPitchUp', 'headPitchDown', 'headRollLeft', 'headRollRight'];
    for (const k of zeroKeys) this.signals[k] = 0;
    const centerKeys = ['shoulderTilt', 'bodyLean', 'headYawAxis', 'headPitchAxis', 'headRollAxis'];
    for (const k of centerKeys) this.signals[k] = 0.5;
    return true;
  }

  clearCalibration() {
    this.calibration = null;
  }

  setManualSignal(channelId, value) {
    const ch = resolveTrackingChannel(channelId);
    const neutral = ch?.bipolar ? 0.5 : 0;
    const v = clamp01(Number(value));
    if (Math.abs(v - neutral) <= 0.002) {
      delete this.manualValues[channelId];
      if (!this.cameraRunning) this.signals[channelId] = neutral;
    } else {
      this.manualValues[channelId] = v;
      this.signals[channelId] = v;
    }
  }

  update(nowMs) {
    if (this.cameraRunning && this.videoEl && this.videoEl.readyState >= 2) {
      // Detect at up to ~30 Hz so GPU phosphor rendering stays silky smooth
      if (this.videoEl.currentTime !== this.lastVideoTime && nowMs - this.lastDetectMs >= 28) {
        this.lastVideoTime = this.videoEl.currentTime;
        this.lastDetectMs = nowMs;
        try {
          const faceRes = this.faceLandmarker ? this.faceLandmarker.detectForVideo(this.videoEl, nowMs) : null;
          const poseRes = this.poseLandmarker ? this.poseLandmarker.detectForVideo(this.videoEl, nowMs) : null;

          this.latestFaceLandmarks = faceRes?.faceLandmarks?.[0] || null;
          this.latestPoseLandmarks = poseRes?.landmarks?.[0] || null;
          const blendshapes = faceRes?.faceBlendshapes?.[0]?.categories || null;
          this.latestFaceBlendshapes = blendshapes;
          const matrix = faceRes?.facialTransformationMatrixes?.[0]?.data || null;

          const extracted = extractTrackingSignals({
            faceLandmarks: this.latestFaceLandmarks,
            faceBlendshapes: blendshapes,
            facialMatrix: matrix,
            poseLandmarks: this.latestPoseLandmarks,
            prevSignals: this.signals,
            prevAnchor: this.prevAnchor,
            calibration: this.calibration
          });

          this.lastRawPose = extracted.rawPose;
          this.prevAnchor = extracted.anchor;
          for (const ch of FACE_BODY_CHANNELS) {
            const liveVal = extracted.signals[ch.id] ?? 0;
            // Fast attack, smooth release for jitter-free oscilloscope sweeps
            const prev = this.signals[ch.id] ?? 0;
            this.signals[ch.id] = liveVal > prev ? prev * 0.25 + liveVal * 0.75 : prev * 0.55 + liveVal * 0.45;
          }
        } catch {
          // Ignore single frame detection error
        }
      }
    }

    // Apply any manual test overrides without per-frame array allocations
    for (const id in this.manualValues) {
      const val = this.manualValues[id];
      const ch = resolveTrackingChannel(id);
      this.signals[id] = ch?.bipolar ? val : Math.max(this.signals[id] || 0, val);
    }

    return this.signals;
  }
}
