/**
 * Native WebGL2 Phosphor CRT Scope Renderer.
 * Pipeline:
 * 1. Ping-pong persistence FBO decay + feedback zoom/twist
 * 2. Instanced glowing CRT vector beam quads + Gaussian phosphor gl.POINTS sprites
 * 3. Half-resolution separable HDR halation bloom
 * 4. Final CRT glass composite (barrel curve, RGB gun split, CRT grit/scanlines,
 *    core/glow phosphor split, hue/sat/contrast/gamma, B&W monochrome & invert)
 */

import { hexToRgbNorm } from './scopeDistortion.js';

const QUAD_VERTEX = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID & 1) * 2 - 1, ((gl_VertexID >> 1) & 1) * 2 - 1);
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const DECAY_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uPrevTex;
uniform float uDecay;
uniform float uFeedbackZoom;
out vec4 fragColor;

void main() {
  vec2 centered = vUv - 0.5;
  float z = 1.0 - uFeedbackZoom * 0.035;
  vec2 sampleUv = centered * z + 0.5;
  if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
    fragColor = vec4(0.0);
    return;
  }
  vec3 prev = texture(uPrevTex, sampleUv).rgb;
  // Slightly faster decay in higher channels creates authentic warm/cool phosphor rolloff
  vec3 decayed = vec3(
    pow(max(prev.r, 0.0), 1.0 + (1.0 - uDecay) * 0.08) * uDecay,
    prev.g * uDecay,
    prev.b * max(0.0, uDecay - 0.015)
  );
  fragColor = vec4(max(vec3(0.0), decayed - 0.0012), 1.0);
}
`;

const BEAM_VERTEX = `#version 300 es
precision highp float;

layout(location = 0) in vec4 aStart; // x, y, energy, jump
layout(location = 1) in vec4 aEnd;   // x, y, energy, jump

uniform float uAspect;
uniform float uBeamWidth;

out vec2 vLocal;    // x in [-halfPx, segLen + halfPx], y in [-halfPx, halfPx]
out float vSegLen;
out float vHalfWidth;
out float vEnergy;

void main() {
  // Collapse discontinuous jump segments cleanly
  if (aEnd.w > 0.5) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    vLocal = vec2(0.0);
    vSegLen = 1.0;
    vHalfWidth = 1.0;
    vEnergy = 0.0;
    return;
  }

  vec2 p0 = vec2(aStart.x / uAspect, aStart.y);
  vec2 p1 = vec2(aEnd.x / uAspect, aEnd.y);
  vec2 d = p1 - p0;
  float segLen = length(d);

  if (segLen > 1.35) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    vLocal = vec2(0.0);
    vSegLen = 1.0;
    vHalfWidth = 1.0;
    vEnergy = 0.0;
    return;
  }

  vec2 dir = segLen > 1e-5 ? d / segLen : vec2(1.0, 0.0);
  vec2 perp = vec2(-dir.y, dir.x);

  // Scale beam ribbon thickness smoothly on hot swept electron arcs so fast sweeps blaze continuously
  float rawEnergy = mix(aStart.z, aEnd.z, 0.5);
  float hw = uBeamWidth * clamp(0.78 + max(0.0, rawEnergy - 0.85) * 0.48, 0.78, 2.35);
  int vid = gl_VertexID;
  float alongSign = (vid & 1) == 0 ? -1.0 : 1.0;
  float sideSign = (vid & 2) == 0 ? -1.0 : 1.0;

  vec2 worldPos = mix(p0, p1, 0.5 + 0.5 * alongSign) + dir * (alongSign * hw) + perp * (sideSign * hw);
  gl_Position = vec4(worldPos, 0.0, 1.0);

  vLocal = vec2(
    (0.5 + 0.5 * alongSign) * segLen + alongSign * hw,
    sideSign * hw
  );
  vSegLen = segLen;
  vHalfWidth = hw;

  // Physical CRT velocity brightness: short slow paths burn brighter than long fly sweeps
  float velGain = clamp(0.032 / max(segLen, 0.0045), 0.22, 1.65);
  vEnergy = mix(aStart.z, aEnd.z, 0.5 + 0.5 * alongSign) * velGain;
}
`;

const BEAM_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vLocal;
in float vSegLen;
in float vHalfWidth;
in float vEnergy;

uniform float uBeamIntensity;
uniform float uFocus;

out vec4 fragColor;

void main() {
  if (vEnergy <= 0.001) discard;

  // Pill SDF distance normalized to halfWidth
  float clampedX = clamp(vLocal.x, 0.0, vSegLen);
  float dist = length(vec2(vLocal.x - clampedX, vLocal.y)) / max(vHalfWidth, 1e-5);
  if (dist > 1.0) discard;

  float sharpness = mix(5.5, 26.0, clamp(uFocus, 0.0, 1.0));
  float core = exp(-dist * dist * sharpness);
  float halo = exp(-dist * dist * 3.5) * 0.22;
  float total = (core * 0.88 + halo) * vEnergy * uBeamIntensity;

  // Store balanced beam energy in RGB (R=pinpoint hot center, G=body, B=scatter)
  fragColor = vec4(core * vEnergy * uBeamIntensity * 0.68, total, halo * vEnergy * uBeamIntensity * 0.9, 1.0);
}
`;

const POINT_VERTEX = `#version 300 es
precision highp float;

layout(location = 0) in vec4 aPoint; // x, y, energy, jump
uniform float uAspect;
uniform float uPointSize;
uniform float uPulse;

out float vEnergy;

void main() {
  vec2 pos = vec2(aPoint.x / uAspect, aPoint.y);
  gl_Position = vec4(pos, 0.0, 1.0);
  gl_PointSize = clamp(uPointSize * (0.65 + aPoint.z * 0.55 + uPulse * 0.28), 1.5, 56.0);
  vEnergy = aPoint.z;
}
`;

const POINT_FRAGMENT = `#version 300 es
precision highp float;

in float vEnergy;
uniform float uPointIntensity;
uniform float uFocus;
uniform float uPointShape; // 0=Gaussian, 1=CRT Ring/Spark

out vec4 fragColor;

void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float r = length(uv);
  if (r > 1.0) discard;

  float coreExp = mix(7.0, 24.0, clamp(uFocus, 0.0, 1.0));
  float core = exp(-r * r * coreExp);
  float halo = exp(-r * r * 3.6) * 0.2;

  if (uPointShape > 0.5) {
    // Crisp gritty ring + pinpoint center spark
    float ring = exp(-pow((r - 0.58) * 6.8, 2.0)) * 0.82;
    float crossSpark = exp(-min(abs(uv.x), abs(uv.y)) * 13.0) * (1.0 - r) * 0.42;
    core = max(core * 0.85, ring + crossSpark);
  }

  float tot = (core * 0.86 + halo) * vEnergy * uPointIntensity;
  fragColor = vec4(core * vEnergy * uPointIntensity * 0.68, tot, halo * vEnergy * uPointIntensity * 0.85, 1.0);
}
`;

const BLUR_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexelStep;
out vec4 fragColor;

void main() {
  vec3 acc = texture(uTex, vUv).rgb * 0.227027;
  acc += texture(uTex, vUv + uTexelStep * 1.384615).rgb * 0.316216;
  acc += texture(uTex, vUv - uTexelStep * 1.384615).rgb * 0.316216;
  acc += texture(uTex, vUv + uTexelStep * 3.230769).rgb * 0.070270;
  acc += texture(uTex, vUv - uTexelStep * 3.230769).rgb * 0.070270;
  fragColor = vec4(acc, 1.0);
}
`;

const COMPOSITE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;

uniform sampler2D uPersistTex;
uniform sampler2D uBloomTex;
uniform sampler2D uBgVideoTex;

uniform vec3 uCoreColor;
uniform vec3 uGlowColor;
uniform vec3 uBgColor;

uniform float uBgVideoOpacity;
uniform float uBgVideoScale;
uniform vec2 uBgVideoPos;
uniform float uBgVideoFeather;
uniform float uBgVideoMirror;
uniform float uBgVideoAspectComp;

uniform float uBloomAmount;
uniform float uCurvature;
uniform float uRgbSplit;
uniform float uScanlines;
uniform float uGrit;
uniform float uTime;

uniform float uHueRad;
uniform float uSaturation;
uniform float uContrast;
uniform float uBrightness;
uniform float uGamma;
uniform float uMonochrome;
uniform float uInvertColors;

out vec4 fragColor;

vec2 applyCrtCurve(vec2 uv, float curve) {
  if (curve <= 0.001) return uv;
  vec2 c = uv * 2.0 - 1.0;
  vec2 off = abs(c.yx) / mix(8.0, 2.8, clamp(curve, 0.0, 1.0));
  c = c + c * off * off;
  return c * 0.5 + 0.5;
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 shiftHue(vec3 col, float angleRad) {
  const vec3 k = vec3(0.57735);
  float cosA = cos(angleRad);
  return col * cosA + cross(k, col) * sin(angleRad) + k * dot(k, col) * (1.0 - cosA);
}

void main() {
  vec2 uv = applyCrtCurve(vUv, uCurvature);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.01, 0.012, 0.015, 1.0);
    return;
  }

  vec2 centered = uv - 0.5;
  float rDist = length(centered);
  vec2 splitVec = centered * uRgbSplit * 0.032;

  vec3 traceR = texture(uPersistTex, clamp(uv + splitVec, 0.0, 1.0)).rgb;
  vec3 traceG = texture(uPersistTex, uv).rgb;
  vec3 traceB = texture(uPersistTex, clamp(uv - splitVec, 0.0, 1.0)).rgb;

  vec3 bloomR = texture(uBloomTex, clamp(uv + splitVec * 1.4, 0.0, 1.0)).rgb;
  vec3 bloomG = texture(uBloomTex, uv).rgb;
  vec3 bloomB = texture(uBloomTex, clamp(uv - splitVec * 1.4, 0.0, 1.0)).rgb;

  // Compose scalar phosphor brightness per RGB split axis with soft filmic shoulder
  float rawR = traceR.g + bloomR.g * uBloomAmount * 1.15;
  float rawG = traceG.g + bloomG.g * uBloomAmount * 1.15;
  float rawB = traceB.g + bloomB.g * uBloomAmount * 1.15;

  // Filmic HDR tone curve preserves razor-crisp high-res trace detail while keeping intense phosphor glow
  vec3 rawRgb = vec3(rawR, rawG, rawB);
  vec3 mapped = (rawRgb * 1.45) / (1.0 + rawRgb * 1.15);
  float peakHot = max(0.0, (traceG.r * 1.15 + bloomG.r * uBloomAmount * 0.18) - 0.28);
  float coreFactor = pow(peakHot / (1.0 + peakHot * 0.8), 1.7) * 0.72;

  vec3 backdrop = uBgColor;
  if (uBgVideoOpacity > 0.002) {
    vec2 vidRel = uv - 0.5 - vec2(uBgVideoPos.x, uBgVideoPos.y);
    vidRel.x *= max(0.2, uBgVideoAspectComp);
    vec2 vidUv = vidRel / max(0.15, uBgVideoScale) + 0.5;
    if (uBgVideoMirror > 0.5) {
      vidUv.x = 1.0 - vidUv.x;
    }
    vec2 local = (vidUv - 0.5) * 2.0;
    float boxDist = max(abs(local.x), abs(local.y));
    float ellDist = length(local);
    float feather = clamp(uBgVideoFeather, 0.01, 0.98);
    float shapeDist = mix(boxDist, ellDist, feather * 0.65);
    float edgeMask = 1.0 - smoothstep(max(0.0, 1.0 - feather * 1.15), 1.0, shapeDist);
    if (boxDist < 1.0 && edgeMask > 0.001) {
      vec3 camRgb = texture(uBgVideoTex, vec2(clamp(vidUv.x, 0.0, 1.0), 1.0 - clamp(vidUv.y, 0.0, 1.0))).rgb;
      backdrop = mix(uBgColor, camRgb, clamp(uBgVideoOpacity * edgeMask, 0.0, 1.0));
    }
  }

  vec3 phosphor = backdrop
    + mapped * uGlowColor * 1.55
    + coreFactor * uCoreColor;

  // Scanline aperture mask + analog phosphor grain
  if (uScanlines > 0.005) {
    float scan = 0.5 + 0.5 * sin(uv.y * 540.0 * 3.14159);
    phosphor *= mix(1.0, 0.72 + 0.28 * scan, uScanlines);
  }
  if (uGrit > 0.005) {
    float grain = (hash21(uv * vec2(860.0, 620.0) + fract(uTime * 17.0)) - 0.5) * uGrit;
    phosphor += grain * (0.24 + length(mapped) * 0.28);
  }

  // CRT glass tube corner vignette
  float vignette = 1.0 - smoothstep(0.45, 0.86, rDist) * (0.28 + uCurvature * 0.35);
  phosphor *= vignette;

  // Hue, Saturation, Brightness, Contrast, Gamma
  vec3 graded = shiftHue(phosphor, uHueRad);
  float luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
  graded = mix(vec3(luma), graded, clamp(uSaturation, 0.0, 2.4));
  graded = (graded - 0.5) * uContrast + 0.5 + uBrightness;
  graded = max(vec3(0.0), graded);
  graded = pow(graded, vec3(1.0 / max(0.2, uGamma)));

  if (uMonochrome > 0.5) {
    float bw = dot(graded, vec3(0.299, 0.587, 0.114));
    graded = vec3(bw);
  }
  if (uInvertColors > 0.5) {
    graded = clamp(1.0 - graded, 0.0, 1.0);
  }

  fragColor = vec4(clamp(graded, 0.0, 1.0), 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(shader) || 'Shader compile error';
    gl.deleteShader(shader);
    throw new Error(msg);
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const msg = gl.getProgramInfoLog(prog) || 'Program link error';
    gl.deleteProgram(prog);
    throw new Error(msg);
  }
  return prog;
}

function createRenderTarget(gl, width, height, useFloat = false) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (useFloat) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!complete && useFloat) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return createRenderTarget(gl, width, height, false);
  }
  return { tex, fbo, width, height };
}

export class ScopeWebGL2Renderer {
  constructor(canvas, maxVertices = 65536) {
    this.canvas = canvas;
    this.maxVertices = maxVertices;
    this.interleaved = new Float32Array(maxVertices * 4);
    this.gl = null;
    this.width = 0;
    this.height = 0;
    this.persistTargets = [];
    this.persistIdx = 0;
    this.bloomTargets = [];
    this.quadVao = null;
    this.vboRing = [];
    this.vboIdx = 0;
    this.spotVao = null;
    this.spotVbo = null;
    this.spotData = new Float32Array(4);
    this.timerExt = null;
    this.pendingGpuQuery = null;
    this.activeQueryInFrame = false;
    this.lastGpuMs = null;
    this.programs = {};
    this.supported = this.init();
  }

  init() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance'
    });
    if (!gl) return false;
    this.gl = gl;
    this.useFloatTargets = Boolean(gl.getExtension('EXT_color_buffer_float'));
    this.timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');

    try {
      this.programs.decay = createProgram(gl, QUAD_VERTEX, DECAY_FRAGMENT);
      this.programs.beam = createProgram(gl, BEAM_VERTEX, BEAM_FRAGMENT);
      this.programs.point = createProgram(gl, POINT_VERTEX, POINT_FRAGMENT);
      this.programs.blur = createProgram(gl, QUAD_VERTEX, BLUR_FRAGMENT);
      this.programs.composite = createProgram(gl, QUAD_VERTEX, COMPOSITE_FRAGMENT);
    } catch (err) {
      console.error('WebGL2 shader setup failed:', err);
      return false;
    }

    this.quadVao = gl.createVertexArray();
    this.vboRing = [];
    this.vboIdx = 0;

    // 3-buffer VBO+VAO ring eliminates D3D11/ANGLE driver stalls on bufferSubData while GPU draws prior frames
    for (let s = 0; s < 3; s += 1) {
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.interleaved.byteLength, gl.STREAM_DRAW);

      const beamVao = gl.createVertexArray();
      gl.bindVertexArray(beamVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
      gl.vertexAttribDivisor(0, 1);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, 16);
      gl.vertexAttribDivisor(1, 1);

      const pointVao = gl.createVertexArray();
      gl.bindVertexArray(pointVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);

      this.vboRing.push({ vbo, beamVao, pointVao, pointStride: 1 });
    }

    // Blazing single-point Electron Gun Tracer VAO
    this.spotVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spotVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.spotData.byteLength, gl.DYNAMIC_DRAW);
    this.spotVao = gl.createVertexArray();
    gl.bindVertexArray(this.spotVao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);

    // 1x1 black placeholder texture + dynamic webcam texture for CRT background blend
    this.bgVideoTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.bgVideoTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

    gl.bindVertexArray(null);

    // Cache all uniform locations once to eliminate per-frame WebGL string lookups
    const u = (prog, name) => gl.getUniformLocation(prog, name);
    this.loc = {
      decay: {
        uPrevTex: u(this.programs.decay, 'uPrevTex'),
        uDecay: u(this.programs.decay, 'uDecay'),
        uFeedbackZoom: u(this.programs.decay, 'uFeedbackZoom')
      },
      beam: {
        uAspect: u(this.programs.beam, 'uAspect'),
        uBeamWidth: u(this.programs.beam, 'uBeamWidth'),
        uBeamIntensity: u(this.programs.beam, 'uBeamIntensity'),
        uFocus: u(this.programs.beam, 'uFocus')
      },
      point: {
        uAspect: u(this.programs.point, 'uAspect'),
        uPointSize: u(this.programs.point, 'uPointSize'),
        uPulse: u(this.programs.point, 'uPulse'),
        uPointIntensity: u(this.programs.point, 'uPointIntensity'),
        uFocus: u(this.programs.point, 'uFocus'),
        uPointShape: u(this.programs.point, 'uPointShape')
      },
      blur: {
        uTex: u(this.programs.blur, 'uTex'),
        uTexelStep: u(this.programs.blur, 'uTexelStep')
      },
      composite: {
        uPersistTex: u(this.programs.composite, 'uPersistTex'),
        uBloomTex: u(this.programs.composite, 'uBloomTex'),
        uBgVideoTex: u(this.programs.composite, 'uBgVideoTex'),
        uCoreColor: u(this.programs.composite, 'uCoreColor'),
        uGlowColor: u(this.programs.composite, 'uGlowColor'),
        uBgColor: u(this.programs.composite, 'uBgColor'),
        uBgVideoOpacity: u(this.programs.composite, 'uBgVideoOpacity'),
        uBgVideoScale: u(this.programs.composite, 'uBgVideoScale'),
        uBgVideoPos: u(this.programs.composite, 'uBgVideoPos'),
        uBgVideoFeather: u(this.programs.composite, 'uBgVideoFeather'),
        uBgVideoMirror: u(this.programs.composite, 'uBgVideoMirror'),
        uBgVideoAspectComp: u(this.programs.composite, 'uBgVideoAspectComp'),
        uBloomAmount: u(this.programs.composite, 'uBloomAmount'),
        uCurvature: u(this.programs.composite, 'uCurvature'),
        uRgbSplit: u(this.programs.composite, 'uRgbSplit'),
        uScanlines: u(this.programs.composite, 'uScanlines'),
        uGrit: u(this.programs.composite, 'uGrit'),
        uTime: u(this.programs.composite, 'uTime'),
        uHueRad: u(this.programs.composite, 'uHueRad'),
        uSaturation: u(this.programs.composite, 'uSaturation'),
        uContrast: u(this.programs.composite, 'uContrast'),
        uBrightness: u(this.programs.composite, 'uBrightness'),
        uGamma: u(this.programs.composite, 'uGamma'),
        uMonochrome: u(this.programs.composite, 'uMonochrome'),
        uInvertColors: u(this.programs.composite, 'uInvertColors')
      }
    };
    return true;
  }

  getGpuInfo() {
    if (!this.gl) return 'WebGL2 Unavailable';
    const gl = this.gl;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const raw = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (raw) {
        // Strip verbose ANGLE/PCI wrapper so the full GPU name fits crisply in the badge
        const angleMatch = /ANGLE \([^,]+,\s*([^,)]+)/i.exec(String(raw));
        const cleaned = (angleMatch ? angleMatch[1] : String(raw))
          .replace(/\s*\(0x[0-9a-f]+.*$/i, '')
          .replace(/^NVIDIA GeForce\s+/i, '')
          .trim();
        return cleaned.slice(0, 32);
      }
    }
    return String(gl.getParameter(gl.RENDERER) || 'WebGL2 GPU').slice(0, 34);
  }

  ensureTargets(width, height) {
    const gl = this.gl;
    if (!gl || width < 4 || height < 4) return;
    if (this.width === width && this.height === height && this.persistTargets.length === 2) return;

    this.width = width;
    this.height = height;

    for (const t of [...this.persistTargets, ...this.bloomTargets]) {
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.tex);
    }
    this.persistTargets = [
      createRenderTarget(gl, width, height, this.useFloatTargets),
      createRenderTarget(gl, width, height, this.useFloatTargets)
    ];
    const bw = Math.max(64, Math.floor(width * 0.5));
    const bh = Math.max(64, Math.floor(height * 0.5));
    this.bloomTargets = [
      createRenderTarget(gl, bw, bh, this.useFloatTargets),
      createRenderTarget(gl, bw, bh, this.useFloatTargets)
    ];

    for (const t of [...this.persistTargets, ...this.bloomTargets]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  clearPersistence() {
    if (!this.gl) return;
    for (const t of this.persistTargets) {
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, t.fbo);
      this.gl.clearColor(0, 0, 0, 1);
      this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    }
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
  }

  render({
    posX,
    posY,
    energy,
    jump,
    vertexCount,
    spot = null,
    skipComposite = false,
    timeSec = 0,
    pulse = 0,
    params = {},
    bgVideoEl = null
  }) {
    if (!this.supported || !this.gl || vertexCount <= 1) return false;
    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (w < 4 || h < 4) return false;

    this.ensureTargets(w, h);

    if (this.timerExt && !skipComposite) {
      if (this.pendingGpuQuery) {
        const available = gl.getQueryParameter(this.pendingGpuQuery, gl.QUERY_RESULT_AVAILABLE);
        const disjoint = gl.getParameter(this.timerExt.GPU_DISJOINT_EXT);
        if (available && !disjoint) {
          const ns = gl.getQueryParameter(this.pendingGpuQuery, gl.QUERY_RESULT);
          this.lastGpuMs = Math.max(0.05, ns * 1e-6);
          gl.deleteQuery(this.pendingGpuQuery);
          this.pendingGpuQuery = null;
        } else if (disjoint) {
          gl.deleteQuery(this.pendingGpuQuery);
          this.pendingGpuQuery = null;
        }
      }
      if (!this.pendingGpuQuery) {
        this.pendingGpuQuery = gl.createQuery();
        gl.beginQuery(this.timerExt.TIME_ELAPSED_EXT, this.pendingGpuQuery);
        this.activeQueryInFrame = true;
      }
    }

    const safeCount = Math.min(vertexCount, this.maxVertices);
    const inter = this.interleaved;
    for (let i = 0; i < safeCount; i += 1) {
      const off = i * 4;
      inter[off] = posX[i];
      inter[off + 1] = posY[i];
      inter[off + 2] = energy[i];
      inter[off + 3] = jump[i];
    }

    const slot = this.vboRing[this.vboIdx];
    this.vboIdx = (this.vboIdx + 1) % this.vboRing.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.interleaved.subarray(0, safeCount * 4));

    const prevTarget = this.persistTargets[this.persistIdx];
    const currTarget = this.persistTargets[1 - this.persistIdx];
    this.persistIdx = 1 - this.persistIdx;

    // 1. Decay previous persistence frame -> currTarget
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, currTarget.fbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.programs.decay);
    gl.bindVertexArray(this.quadVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, prevTarget.tex);
    gl.uniform1i(this.loc.decay.uPrevTex, 0);
    gl.uniform1f(this.loc.decay.uDecay, Math.max(0.05, Math.min(0.96, params.persistence ?? 0.68)));
    gl.uniform1f(this.loc.decay.uFeedbackZoom, params.feedbackZoom ?? 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2. Additive draw beam + points into currTarget
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    const aspect = w / Math.max(1, h);
    const renderMode = params.renderMode || 'beam';
    const focus = params.focus ?? 0.65;
    const persistenceVal = Math.max(0.05, Math.min(0.95, params.persistence ?? 0.68));
    // Auto-compensate BOTH beam & point additive energy for persistence & vertex density
    const trailGain = Math.max(0.24, 1.0 - persistenceVal * 0.72);
    const densityScale = Math.max(0.22, Math.min(1.0, Math.sqrt(4500 / Math.max(1200, safeCount))));
    const intensity = Math.max(0.08, params.intensity ?? 0.95) * trailGain * densityScale;

    const drawBeam = renderMode !== 'points';
    const drawPoints = renderMode === 'points' || renderMode === 'hybrid' || (params.pointOverlay ?? 0) > 0.02;

    if (drawBeam && safeCount >= 2) {
      gl.useProgram(this.programs.beam);
      gl.bindVertexArray(slot.beamVao);
      gl.uniform1f(this.loc.beam.uAspect, aspect);
      const widthPx = (params.beamWidth ?? 2.6) * (1 + pulse * 0.2);
      gl.uniform1f(this.loc.beam.uBeamWidth, Math.max(0.002, (widthPx / Math.min(w, h)) * 1.9));
      gl.uniform1f(this.loc.beam.uBeamIntensity, intensity * (renderMode === 'hybrid' ? 0.75 : 0.95));
      gl.uniform1f(this.loc.beam.uFocus, focus);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, safeCount - 1);
    }

    if (drawPoints) {
      gl.useProgram(this.programs.point);
      gl.bindVertexArray(slot.pointVao);
      // In Hybrid mode on dense meshes, sample every 4th vertex as hot dwell node (75% less overdraw!)
      const hybridStride = renderMode === 'hybrid' && safeCount > 4000 ? 4 : 1;
      if (slot.pointStride !== hybridStride) {
        gl.bindBuffer(gl.ARRAY_BUFFER, slot.vbo);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16 * hybridStride, 0);
        slot.pointStride = hybridStride;
      }
      gl.uniform1f(this.loc.point.uAspect, aspect);
      gl.uniform1f(this.loc.point.uPointSize, params.pointSize ?? 5.5);
      gl.uniform1f(this.loc.point.uPulse, pulse);
      const ptGain = renderMode === 'points' ? intensity * 1.15 : intensity * Math.max(0.32, (params.pointOverlay ?? 0.45) * 0.75);
      gl.uniform1f(this.loc.point.uPointIntensity, ptGain);
      gl.uniform1f(this.loc.point.uFocus, focus);
      gl.uniform1f(this.loc.point.uPointShape, params.pointShape === 'ring' ? 1.0 : 0.0);
      gl.drawArrays(gl.POINTS, 0, Math.max(1, Math.floor(safeCount / hybridStride)));
    }

    // Blazing tracer dot only shown in pure Point Cloud mode (Vector/Hybrid beams draw an unbroken continuous swept arc!)
    if (spot && spot.active && renderMode === 'points') {
      this.spotData[0] = spot.x;
      this.spotData[1] = spot.y;
      this.spotData[2] = 2.2;
      this.spotData[3] = 0;
      gl.useProgram(this.programs.point);
      gl.bindVertexArray(this.spotVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spotVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spotData);
      gl.uniform1f(this.loc.point.uAspect, aspect);
      gl.uniform1f(this.loc.point.uPointSize, Math.max(8.0, (params.pointSize ?? 5.5) * 1.9));
      gl.uniform1f(this.loc.point.uPulse, pulse);
      gl.uniform1f(this.loc.point.uPointIntensity, Math.max(0.45, (params.intensity ?? 1.0) * 0.75));
      gl.uniform1f(this.loc.point.uFocus, Math.max(0.45, focus));
      gl.uniform1f(this.loc.point.uPointShape, 0.0);
      gl.drawArrays(gl.POINTS, 0, 1);
    }

    if (skipComposite) {
      gl.disable(gl.BLEND);
      // 1x1 black placeholder texture + dynamic webcam texture for CRT background blend
    this.bgVideoTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.bgVideoTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

    gl.bindVertexArray(null);
      return true;
    }

    // 3. Separable half-res bloom pass
    gl.disable(gl.BLEND);
    const bloomA = this.bloomTargets[0];
    const bloomB = this.bloomTargets[1];
    gl.useProgram(this.programs.blur);
    gl.bindVertexArray(this.quadVao);

    // Horizontal pass: currTarget -> bloomA
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
    gl.viewport(0, 0, bloomA.width, bloomA.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, currTarget.tex);
    gl.uniform1i(this.loc.blur.uTex, 0);
    gl.uniform2f(this.loc.blur.uTexelStep, 1.8 / bloomA.width, 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Vertical pass: bloomA -> bloomB
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomB.fbo);
    gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
    gl.uniform2f(this.loc.blur.uTexelStep, 0.0, 1.8 / bloomB.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 4. Final CRT Screen Composite -> canvas framebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.programs.composite);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, currTarget.tex);
    gl.uniform1i(this.loc.composite.uPersistTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomB.tex);
    gl.uniform1i(this.loc.composite.uBloomTex, 1);

    const videoEl = bgVideoEl;
    const bgActive = Boolean(params.bgVideoEnabled && videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.bgVideoTex);
    if (bgActive) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoEl);
    }
    gl.uniform1i(this.loc.composite.uBgVideoTex, 2);
    const vidAspect = bgActive ? videoEl.videoWidth / Math.max(1, videoEl.videoHeight) : 4 / 3;
    const canvasAspect = w / Math.max(1, h);
    gl.uniform1f(this.loc.composite.uBgVideoOpacity, bgActive ? (params.bgVideoOpacity ?? 0.48) : 0.0);
    gl.uniform1f(this.loc.composite.uBgVideoScale, params.bgVideoScale ?? 1.0);
    gl.uniform2f(this.loc.composite.uBgVideoPos, params.bgVideoX ?? 0.0, params.bgVideoY ?? 0.0);
    gl.uniform1f(this.loc.composite.uBgVideoFeather, params.bgVideoFeather ?? 0.42);
    gl.uniform1f(this.loc.composite.uBgVideoMirror, params.bgVideoMirror !== false ? 1.0 : 0.0);
    gl.uniform1f(this.loc.composite.uBgVideoAspectComp, canvasAspect / Math.max(0.2, vidAspect));

    const coreRgb = hexToRgbNorm(params.coreColor || '#d9ffe6');
    const glowRgb = hexToRgbNorm(params.glowColor || '#1aff7a');
    const bgRgb = hexToRgbNorm(params.bgColor || '#03110a');

    gl.uniform3fv(this.loc.composite.uCoreColor, coreRgb);
    gl.uniform3fv(this.loc.composite.uGlowColor, glowRgb);
    gl.uniform3fv(this.loc.composite.uBgColor, bgRgb);

    gl.uniform1f(this.loc.composite.uBloomAmount, params.bloomAmount ?? 0.95);
    gl.uniform1f(this.loc.composite.uCurvature, params.curvature ?? 0.28);
    gl.uniform1f(this.loc.composite.uRgbSplit, (params.rgbSplit ?? 0.2) + pulse * 0.12);
    gl.uniform1f(this.loc.composite.uScanlines, params.scanlines ?? 0.24);
    gl.uniform1f(this.loc.composite.uGrit, params.grit ?? 0.25);
    gl.uniform1f(this.loc.composite.uTime, timeSec);

    gl.uniform1f(this.loc.composite.uHueRad, ((params.hueDeg ?? 0) * Math.PI) / 180);
    gl.uniform1f(this.loc.composite.uSaturation, params.saturation ?? 1.15);
    gl.uniform1f(this.loc.composite.uContrast, params.contrast ?? 1.12);
    gl.uniform1f(this.loc.composite.uBrightness, params.brightness ?? 0.02);
    gl.uniform1f(this.loc.composite.uGamma, params.gamma ?? 1.05);
    gl.uniform1f(this.loc.composite.uMonochrome, params.monochrome ? 1.0 : 0.0);
    gl.uniform1f(this.loc.composite.uInvertColors, params.invertColors ? 1.0 : 0.0);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // 1x1 black placeholder texture + dynamic webcam texture for CRT background blend
    this.bgVideoTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.bgVideoTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

    gl.bindVertexArray(null);
    if (this.activeQueryInFrame && this.timerExt) {
      gl.endQuery(this.timerExt.TIME_ELAPSED_EXT);
      this.activeQueryInFrame = false;
    }
    return true;
  }
}
