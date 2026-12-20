/**
 * Real-time Google GNM v4.0 3D Face WebSocket Client & Binary Frame Decoder.
 * Receives Float32 XYZ vertex streams from `scripts/gnm_bridge.py` (`ws://127.0.0.1:4176`)
 * and updates a reusable ScopeTarget in-place with zero per-frame typed-array allocation.
 */

const GNM_MAGIC = 0x334d4e47; // 'GNM3' little-endian

/**
 * Decodes a binary `GNM3` frame (`[magic(4), count(u32), active(u32), float32[count*3]]`)
 * into a reusable ScopeTarget (`x, y, z, luma, edge, nx, ny, nz, jump, is3D: true`).
 */
export function parseGnmBinaryPacket(buffer, existingTarget = null, latestJumps = null) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 12) return null;
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== GNM_MAGIC) return null;

  const count = view.getUint32(4, true);
  const trackingActive = view.getUint32(8, true) !== 0;
  const expectedBytes = 12 + count * 12;
  if (count <= 0 || buffer.byteLength < expectedBytes) return null;

  let target = existingTarget;
  if (!target || target.count !== count) {
    const x = new Float32Array(count);
    const y = new Float32Array(count);
    const z = new Float32Array(count);
    const luma = new Float32Array(count);
    const edge = new Float32Array(count);
    const nx = new Float32Array(count);
    const ny = new Float32Array(count);
    const nz = new Float32Array(count);
    const jump = new Uint8Array(count);
    luma.fill(0.92);
    edge.fill(1.0);
    jump[0] = 1;
    target = { width: 512, height: 512, count, x, y, z, luma, edge, nx, ny, nz, jump, is3D: true, isGnmLive: true };
  }

  if (latestJumps && latestJumps.length === count) {
    target.jump.set(latestJumps);
    target.jump[0] = 1;
  }

  const coords = new Float32Array(buffer, 12, count * 3);
  const { x, y, z, luma, nx, ny, nz } = target;
  for (let i = 0; i < count; i += 1) {
    const o = i * 3;
    const vx = coords[o];
    const vy = coords[o + 1];
    const vz = coords[o + 2];
    x[i] = vx;
    y[i] = vy;
    z[i] = vz;
    // Volumetric depth shading so protruding front facial features glow brightest on CRT
    const depthNorm = Math.max(0, Math.min(1, (vz + 0.6) / 1.25));
    luma[i] = 0.28 + 0.72 * depthNorm;
    const inv = 1 / (Math.hypot(vx, vy, vz) || 1);
    nx[i] = vx * inv;
    ny[i] = vy * inv;
    nz[i] = vz * inv;
  }

  return { target, trackingActive };
}

export class GnmLiveClient {
  constructor(url = 'ws://127.0.0.1:4176') {
    this.url = url;
    this.ws = null;
    this.connected = false;
    this.connecting = false;
    this.trackingActive = false;
    this.detail = 'clean';
    this.jumps = null;
    this.target = null;
    this.framesReceived = 0;
    this.lastSendMs = 0;
    this.onStatusChange = null;
    this.onFrame = null;
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.connecting = true;
    this._emitStatus('Connecting to GNM Bridge...');
    const ws = new WebSocket(this.url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.connected = true;
      this.connecting = false;
      this._sendJson({ type: 'set_detail', detail: this.detail });
      this._emitStatus('Connected (Google GNM v4.0)');
    });

    ws.addEventListener('message', (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'topology' && Array.isArray(msg.jumps)) {
            this.jumps = Uint8Array.from(msg.jumps);
            if (this.target && this.target.count === this.jumps.length) {
              this.target.jump.set(this.jumps);
              this.target.jump[0] = 1;
            }
          }
        } catch {}
        return;
      }
      if (ev.data instanceof ArrayBuffer) {
        const res = parseGnmBinaryPacket(ev.data, this.target, this.jumps);
        if (res) {
          this.target = res.target;
          this.trackingActive = res.trackingActive;
          this.framesReceived += 1;
          this.onFrame?.(this.target, this.trackingActive);
        }
      }
    });

    ws.addEventListener('close', () => {
      const wasOpen = this.connected;
      this.connected = false;
      this.connecting = false;
      this.trackingActive = false;
      if (this.ws === ws) this.ws = null;
      this._emitStatus(wasOpen ? 'Disconnected from GNM Bridge' : 'Bridge Offline (Click Connect / Start)');
    });

    ws.addEventListener('error', () => {
      this.connecting = false;
    });
  }

  disconnect() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.connected = false;
    this.connecting = false;
    this.trackingActive = false;
    this._emitStatus('Disconnected');
  }

  setDetail(detail) {
    this.detail = detail || 'clean';
    if (this.connected) {
      this._sendJson({ type: 'set_detail', detail: this.detail });
    }
  }

  sendTrackingPose({
    blendshapes = null,
    pose = null,
    exprGain = 1.65,
    mirrorLR = false,
    nowMs = performance.now()
  } = {}) {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (nowMs - this.lastSendMs < 15) return; // Cap up to ~60Hz pose upstream
    this.lastSendMs = nowMs;
    const bs = mirrorLR ? mirrorBlendshapesLR(blendshapes) : blendshapes || {};
    this._sendJson({
      type: 'pose',
      blendshapes: bs,
      pose: pose || { pitch: 0, yaw: 0, roll: 0 },
      exprGain: Number(exprGain) || 1.65
    });
  }

  _sendJson(obj) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(obj));
    } catch {}
  }

  _emitStatus(text) {
    this.onStatusChange?.({
      connected: this.connected,
      connecting: this.connecting,
      trackingActive: this.trackingActive,
      count: this.target?.count || 0,
      text
    });
  }
}

/**
 * Swap Left <-> Right ARKit blendshape keys so expressions align with a
 * self-view mirrored webcam feed.
 */
export function mirrorBlendshapesLR(blendshapes) {
  if (!blendshapes || typeof blendshapes !== 'object') return {};
  const out = {};
  for (const [key, val] of Object.entries(blendshapes)) {
    if (key.endsWith('Left')) {
      out[`${key.slice(0, -4)}Right`] = val;
    } else if (key.endsWith('Right')) {
      out[`${key.slice(0, -5)}Left`] = val;
    } else {
      out[key] = val;
    }
  }
  return out;
}
