import {
  ScopeAudioEngine,
  SYNTH_MODES,
  WAVE_SHAPES,
  LFO_SHAPES,
  LFO_TARGETS,
  HARMONIC_RATIOS,
  EQ_BAND_PRESETS,
  resolveEqPreset,
  resolveRatio,
  evalOsc,
  evalLfo
} from './audioEngine.js';
import {
  BUILTIN_TARGETS,
  TRACE_MODES,
  generateProceduralTarget,
  extractPointsFromImageData,
  decodeImageFileToRgba
} from './imageSampler.js';
import {
  BUILTIN_3D_TARGETS,
  MESH_SAMPLE_MODES,
  parseObjText,
  buildProcedural3DMesh,
  compileMeshToScopeTarget
} from './objLoader3d.js';
import {
  parseGlbSceneAsync,
  compileGlbSceneToScopeTarget,
  updateGlbScopeTargetPositions
} from './glbLoader.js';
import {
  formatParamBoxValue,
  clampParamDecimals,
  stepNumericInputText
} from './digitInput.js';
import {
  RENDER_MODES,
  PHOSPHOR_PRESETS,
  resolvePhosphorPreset,
  computeDistortedScopeBuffers
} from './scopeDistortion.js';
import { ScopeWebGL2Renderer } from './scopeRenderer.js';
import { GRATICULE_STYLES, renderGraticule } from './graticule.js';
import { FACTORY_PRESETS, ScopePresetStore, FaceRigStore } from './presets.js';
import { FACE_BODY_CHANNELS, TRACKING_CATEGORIES, FaceBodyTracker, resolveTrackingChannel } from './faceBodyTracker.js';
import { ParamModulator } from './paramModulator.js';
import { MidiController } from './midiController.js';
import { GnmLiveClient } from './gnmBridge.js';
import {
  savePersistedAudioFile,
  loadPersistedAudioFile,
  clearPersistedAudioFile,
  savePersistedMedia,
  loadPersistedMedia,
  clearPersistedMedia,
  listLibrary3dModels,
  saveLibrary3dModel,
  loadLibrary3dModel,
  deleteLibrary3dModel
} from './mediaPersistence.js';

const MAX_BUFFER_VERTS = 65536;

const state = {
  targetId: 'sacred-flower',
  uploadedImage: null, // { width, height, rgba, name }
  uploadedObj: null,   // { mesh, name }
  uploadedGlb: null,   // { scene, name }
  uploaded3dFile: null, // File / Blob handle for IndexedDB persistence across presets
  activeLibrary3dId: null,
  glbClipIdx: 0,
  glbAnimPlaying: true,
  glbSpeed: 1.0,
  gnmDetail: 'clean',
  gnmExprGain: 1.65,
  gnmMirrorLR: true,
  viewerRatio: 'auto',
  meshSampleMode: 'wireframe',
  traceMode: 'edges',
  maxPoints: 6000,
  threshold: 0.22,
  imgContrast: 1.2,
  scanLineCount: 72,
  invertImage: false,
  imageScale: 0.88,
  imageRotation: 0,

  audioSource: 'synth',
  synthMode: 'waveshaper',
  waveX: 'sine',
  waveY: 'sine',
  ratioId: '3:2',
  baseFreq: 110,
  phaseDeg: 90,
  detune: 0.0,
  wavefold: 0.0,
  fmAmount: 0.0,
  ringMod: 0.0,
  synthCrush: 0.0,
  lfo1Shape: 'sine',
  lfo1Target: 'phase',
  lfo1Rate: 0.8,
  lfo1Amount: 0.0,
  lfo2Shape: 'triangle',
  lfo2Target: 'wavefold',
  lfo2Rate: 2.1,
  lfo2Amount: 0.0,
  bpm: 124,
  drive: 1.0,
  inputGain: 1.0,
  synthSpeakerOn: false,
  eqPresetId: 'flat',
  eqLowHz: 140,
  eqHighHz: 2400,
  eqBassGain: 1.0,
  eqMidGain: 1.0,
  eqHighGain: 1.0,
  kickThreshold: 0.22,
  eqHearFiltered: false,
  speakerVolume: 0.85,
  speakerMuted: false,

  renderMode: 'beam',
  renderScale: 1,
  scopePaused: false,
  beamWidth: 2.5,
  pointSize: 5.5,
  pointShape: 'gaussian',
  pointOverlay: 0.0,
  targetFps: 100000,
  tracerMix: 0.85,
  tracerSpeed: 12.0,
  tracerTail: 0.22,
  intensity: 1.0,
  focus: 0.65,
  bloomAmount: 1.05,
  persistence: 0.78,
  feedbackZoom: 0.0,

  audioWarp: 0.0,
  xyBlend: 0.0,
  fmShred: 0.0,
  bitcrush: 0.0,
  hsyncTear: 0.0,
  magnetCurl: 0.0,
  symmetryFold: 1,
  jitter: 0.0,
  retraceGlitch: 0.0,
  ruttDepth: 0.45,
  autoSpin3D: 0.0,
  tiltX: 0,
  tiltY: 0,
  tiltZ: 0,
  rgbSplit: 0.12,
  grit: 0.16,
  scanlines: 0.22,
  curvature: 0.28,

  phosphorId: 'p31-green',
  coreColor: '#d9ffe6',
  glowColor: '#1aff7a',
  bgColor: '#03110a',
  hueDeg: 0,
  saturation: 1.15,
  contrast: 1.12,
  brightness: 0.02,
  gamma: 1.05,
  monochrome: false,
  invertColors: false,

  gridStyle: 'tektronix',
  gridOpacity: 0.36,
  gridDivisions: 10,
  gridColor: '#38ff9c',
  gridLabels: true,
  activePresetId: FACTORY_PRESETS[0].id,

  bgVideoEnabled: false,
  bgVideoOpacity: 0.48,
  bgVideoScale: 1.0,
  bgVideoX: 0.0,
  bgVideoY: 0.0,
  bgVideoFeather: 0.42,
  bgVideoMirror: true
};

const DEFAULT_STATE = { ...state };

const dom = {
  crtBezel: document.getElementById('crtBezel'),
  scopeCanvas: document.getElementById('scopeCanvas'),
  graticuleCanvas: document.getElementById('graticuleCanvas'),
  miniScopeCanvas: document.getElementById('miniScopeCanvas'),
  dropOverlay: document.getElementById('dropOverlay'),
  bannerMsg: document.getElementById('bannerMsg'),
  fpsReadout: document.getElementById('fpsReadout'),
  vertexReadout: document.getElementById('vertexReadout'),
  bassMeter: document.getElementById('bassMeter'),
  midMeter: document.getElementById('midMeter'),
  highMeter: document.getElementById('highMeter'),

  quickPresetBar: document.getElementById('quickPresetBar'),
  randomGnarlyBtn: document.getElementById('randomGnarlyBtn'),
  clearTrailsBtn: document.getElementById('clearTrailsBtn'),
  snapshotBtn: document.getElementById('snapshotBtn'),
  recordBtn: document.getElementById('recordBtn'),
  fullscreenBtn: document.getElementById('fullscreenBtn'),

  audioSourceButtons: Array.from(document.querySelectorAll('[data-audio-source]')),
  audioFileControls: document.getElementById('audioFileControls'),
  audioMicControls: document.getElementById('audioMicControls'),
  synthControls: document.getElementById('synthControls'),
  synthWaveCanvas: document.getElementById('synthWaveCanvas'),
  audioFileInput: document.getElementById('audioFileInput'),
  audioPlayPauseBtn: document.getElementById('audioPlayPauseBtn'),
  audioClearFileBtn: document.getElementById('audioClearFileBtn'),
  audioFileName: document.getElementById('audioFileName'),
  audioScrubSlider: document.getElementById('audioScrubSlider'),
  audioDeviceSelect: document.getElementById('audioDeviceSelect'),
  reconnectAudioBtn: document.getElementById('reconnectAudioBtn'),
  audioSystemControls: document.getElementById('audioSystemControls'),
  systemAudioStatus: document.getElementById('systemAudioStatus'),
  reconnectSystemAudioBtn: document.getElementById('reconnectSystemAudioBtn'),

  synthModeSelect: document.getElementById('synthModeSelect'),
  waveXSelect: document.getElementById('waveXSelect'),
  waveYSelect: document.getElementById('waveYSelect'),
  ratioSelect: document.getElementById('ratioSelect'),
  lfo1ShapeSelect: document.getElementById('lfo1ShapeSelect'),
  lfo1TargetSelect: document.getElementById('lfo1TargetSelect'),
  lfo2ShapeSelect: document.getElementById('lfo2ShapeSelect'),
  lfo2TargetSelect: document.getElementById('lfo2TargetSelect'),
  synthSpeakerToggle: document.getElementById('synthSpeakerToggle'),
  synthAudioQuickBtn: document.getElementById('synthAudioQuickBtn'),
  muteAudioBtn: document.getElementById('muteAudioBtn'),
  speakerVolumeSlider: document.getElementById('speakerVolumeSlider'),
  bgVideoToggleBtn: document.getElementById('bgVideoToggleBtn'),
  bgVideoOpacitySlider: document.getElementById('bgVideoOpacitySlider'),
  bgVideoOpacityVal: document.getElementById('bgVideoOpacityVal'),
  bgVideoSettingsBtn: document.getElementById('bgVideoSettingsBtn'),
  bgVideoPopover: document.getElementById('bgVideoPopover'),
  bgVideoResetBtn: document.getElementById('bgVideoResetBtn'),
  bgVideoPopOpacitySlider: document.getElementById('bgVideoPopOpacitySlider'),
  bgVideoPopOpacityVal: document.getElementById('bgVideoPopOpacityVal'),
  bgVideoScaleSlider: document.getElementById('bgVideoScaleSlider'),
  bgVideoScaleVal: document.getElementById('bgVideoScaleVal'),
  bgVideoXSlider: document.getElementById('bgVideoXSlider'),
  bgVideoXVal: document.getElementById('bgVideoXVal'),
  bgVideoYSlider: document.getElementById('bgVideoYSlider'),
  bgVideoYVal: document.getElementById('bgVideoYVal'),
  bgVideoFeatherSlider: document.getElementById('bgVideoFeatherSlider'),
  bgVideoFeatherVal: document.getElementById('bgVideoFeatherVal'),
  bgVideoMirrorToggle: document.getElementById('bgVideoMirrorToggle'),
  cpuReadout: document.getElementById('cpuReadout'),
  gpuReadout: document.getElementById('gpuReadout'),
  topAudioPlayBtn: document.getElementById('topAudioPlayBtn'),
  pauseScopeBtn: document.getElementById('pauseScopeBtn'),
  errorConsoleBtn: document.getElementById('errorConsoleBtn'),
  errorConsoleDrawer: document.getElementById('errorConsoleDrawer'),
  errorConsoleList: document.getElementById('errorConsoleList'),
  copyErrorConsoleBtn: document.getElementById('copyErrorConsoleBtn'),
  clearErrorConsoleBtn: document.getElementById('clearErrorConsoleBtn'),
  closeErrorConsoleBtn: document.getElementById('closeErrorConsoleBtn'),
  viewerRatioSelect: document.getElementById('viewerRatioSelect'),
  eqSpectrumCanvas: document.getElementById('eqSpectrumCanvas'),
  library3dList: document.getElementById('library3dList'),
  library3dCountBadge: document.getElementById('library3dCountBadge'),
  toggleRackBtn: document.getElementById('toggleRackBtn'),
  mainWorkspace: document.getElementById('mainWorkspace'),
  rackResizer: document.getElementById('rackResizer'),
  collapseCamBtn: document.getElementById('collapseCamBtn'),
  eqPresetButtons: document.getElementById('eqPresetButtons'),
  eqHearFilteredToggle: document.getElementById('eqHearFilteredToggle'),

  imageFileInput: document.getElementById('imageFileInput'),
  objFileInput: document.getElementById('objFileInput'),
  glbAnimControls: document.getElementById('glbAnimControls'),
  glbAnimToggleBtn: document.getElementById('glbAnimToggleBtn'),
  glbClipSelect: document.getElementById('glbClipSelect'),
  gnmLiveControls: document.getElementById('gnmLiveControls'),
  gnmLiveStatus: document.getElementById('gnmLiveStatus'),
  gnmConnectBtn: document.getElementById('gnmConnectBtn'),
  gnmDetailSelect: document.getElementById('gnmDetailSelect'),
  gnmMirrorToggle: document.getElementById('gnmMirrorToggle'),
  presetConfirmModal: document.getElementById('presetConfirmModal'),
  presetConfirmTitle: document.getElementById('presetConfirmTitle'),
  presetConfirmMsg: document.getElementById('presetConfirmMsg'),
  presetConfirmInput: document.getElementById('presetConfirmInput'),
  presetConfirmCancelBtn: document.getElementById('presetConfirmCancelBtn'),
  presetConfirmOkBtn: document.getElementById('presetConfirmOkBtn'),
  clearImageBtn: document.getElementById('clearImageBtn'),
  targetSelect: document.getElementById('targetSelect'),
  meshSampleModeSelect: document.getElementById('meshSampleModeSelect'),
  uploadedImageBadge: document.getElementById('uploadedImageBadge'),
  traceModeSelect: document.getElementById('traceModeSelect'),
  invertImageToggle: document.getElementById('invertImageToggle'),

  renderModeSelect: document.getElementById('renderModeSelect'),
  renderScaleSelect: document.getElementById('renderScaleSelect'),
  pointShapeSelect: document.getElementById('pointShapeSelect'),
  targetFpsSelect: document.getElementById('targetFpsSelect'),
  zeroDistortBtn: document.getElementById('zeroDistortBtn'),
  phosphorSelect: document.getElementById('phosphorSelect'),
  coreColorPicker: document.getElementById('coreColorPicker'),
  glowColorPicker: document.getElementById('glowColorPicker'),
  bgColorPicker: document.getElementById('bgColorPicker'),
  monochromeToggle: document.getElementById('monochromeToggle'),
  invertColorsToggle: document.getElementById('invertColorsToggle'),

  gridStyleSelect: document.getElementById('gridStyleSelect'),
  gridColorPicker: document.getElementById('gridColorPicker'),
  gridLabelsToggle: document.getElementById('gridLabelsToggle'),

  presetNameInput: document.getElementById('presetNameInput'),
  presetHotkeyInput: document.getElementById('presetHotkeyInput'),
  presetIncludeLinksToggle: document.getElementById('presetIncludeLinksToggle'),
  savePresetBtn: document.getElementById('savePresetBtn'),
  factoryPresetList: document.getElementById('factoryPresetList'),
  userPresetList: document.getElementById('userPresetList'),
  exportPresetsBtn: document.getElementById('exportPresetsBtn'),
  importPresetsInput: document.getElementById('importPresetsInput'),

  // Face & Body Tracking + Modulation UI
  faceCamToggleBtn: document.getElementById('faceCamToggleBtn'),
  faceCamRecBtn: document.getElementById('faceCamRecBtn'),
  faceTabRecDot: document.getElementById('faceTabRecDot'),
  faceCamSelect: document.getElementById('faceCamSelect'),
  faceCalibrateZeroBtn: document.getElementById('faceCalibrateZeroBtn'),
  faceClearZeroBtn: document.getElementById('faceClearZeroBtn'),
  faceCamVideo: document.getElementById('faceCamVideo'),
  faceCamOverlay: document.getElementById('faceCamOverlay'),
  faceCamStatus: document.getElementById('faceCamStatus'),
  clearAllLinksBtn: document.getElementById('clearAllLinksBtn'),
  activeLinksSummary: document.getElementById('activeLinksSummary'),
  faceRigNameInput: document.getElementById('faceRigNameInput'),
  saveFaceRigBtn: document.getElementById('saveFaceRigBtn'),
  faceRigList: document.getElementById('faceRigList'),
  faceRigCountBadge: document.getElementById('faceRigCountBadge'),
  faceTabCamHost: document.getElementById('faceTabCamHost'),
  faceCamBlock: document.getElementById('faceCamBlock'),
  faceTabChannelsHost: document.getElementById('faceTabChannelsHost'),
  faceChannelCard: document.getElementById('faceChannelCard'),
  detachCamBtn: document.getElementById('detachCamBtn'),
  detachSlidersBtn: document.getElementById('detachSlidersBtn'),
  expandFaceChannelsBtn: document.getElementById('expandFaceChannelsBtn'),
  facePopoutModal: document.getElementById('facePopoutModal'),
  closeFacePopoutBtn: document.getElementById('closeFacePopoutBtn'),
  popoutCamSlot: document.getElementById('popoutCamSlot'),
  popoutChannelsSlot: document.getElementById('popoutChannelsSlot'),
  channelSearchInput: document.getElementById('channelSearchInput'),
  sliderCardScaleSlider: document.getElementById('sliderCardScaleSlider'),
  sliderCardScaleVal: document.getElementById('sliderCardScaleVal'),
  channelFilterBar: document.getElementById('channelFilterBar'),
  faceChannelList: document.getElementById('faceChannelList'),

  sliderContextMenu: document.getElementById('sliderContextMenu'),
  ctxMenuTitle: document.getElementById('ctxMenuTitle'),
  ctxMenuSubtitle: document.getElementById('ctxMenuSubtitle'),
  ctxCloseBtn: document.getElementById('ctxCloseBtn'),
  ctxSearchInput: document.getElementById('ctxSearchInput'),
  ctxTargetSelect: document.getElementById('ctxTargetSelect'),
  ctxJumpTabBtn: document.getElementById('ctxJumpTabBtn'),
  ctxDepthSlider: document.getElementById('ctxDepthSlider'),
  ctxDepthVal: document.getElementById('ctxDepthVal'),
  ctxSensitivitySlider: document.getElementById('ctxSensitivitySlider'),
  ctxSensitivityVal: document.getElementById('ctxSensitivityVal'),
  ctxSmoothSlider: document.getElementById('ctxSmoothSlider'),
  ctxSmoothVal: document.getElementById('ctxSmoothVal'),
  ctxInvertToggle: document.getElementById('ctxInvertToggle'),
  ctxAssignBtn: document.getElementById('ctxAssignBtn'),
  ctxUnlinkBtn: document.getElementById('ctxUnlinkBtn'),
  projectorOutBtn: document.getElementById('projectorOutBtn'),
  midiLearnBtn: document.getElementById('midiLearnBtn'),
  desktopRuntimeBadge: document.getElementById('desktopRuntimeBadge'),
  midiStatusText: document.getElementById('midiStatusText'),
  clearMidiMapBtn: document.getElementById('clearMidiMapBtn'),
  reloadDesktopBtn: document.getElementById('reloadDesktopBtn'),
  checkUpdateBtn: document.getElementById('checkUpdateBtn'),
  installUpdateBtn: document.getElementById('installUpdateBtn'),
  desktopUpdateStatus: document.getElementById('desktopUpdateStatus')
};

const audioEngine = new ScopeAudioEngine();
const presetStore = new ScopePresetStore();
const faceRigStore = new FaceRigStore();
const renderer = new ScopeWebGL2Renderer(dom.scopeCanvas, MAX_BUFFER_VERTS);
const tracker = new FaceBodyTracker();
const modulator = new ParamModulator();
const midi = new MidiController();
const gnmClient = new GnmLiveClient();
gnmClient.onStatusChange = (st) => {
  if (dom.gnmLiveStatus) {
    const modeLabel = st.trackingActive ? 'LIVE WEBCAM' : 'IDLE PREVIEW';
    dom.gnmLiveStatus.textContent = st.connected
      ? `GNM v4.0 · ${modeLabel} (${st.count || '...'} pts)`
      : st.text;
  }
  if (dom.gnmConnectBtn) {
    dom.gnmConnectBtn.textContent = st.connected ? 'Disconnect' : st.connecting ? 'Starting...' : 'Start Live GNM';
  }
};
gnmClient.onFrame = (target, trackingActive) => {
  if (state.targetId === '__gnm_live_face__' && activeTarget !== target) {
    activeTarget = target;
  }
  if (dom.gnmLiveStatus && gnmClient.framesReceived % 20 === 1) {
    const modeLabel = trackingActive ? 'LIVE WEBCAM' : 'IDLE PREVIEW';
    dom.gnmLiveStatus.textContent = `GNM v4.0 · ${modeLabel} (${target.count} pts)`;
  }
};

async function ensureGnmLiveConnected({ autoLaunch = true } = {}) {
  if (gnmClient.connected || gnmClient.connecting) return;
  if (autoLaunch) {
    if (dom.gnmLiveStatus) dom.gnmLiveStatus.textContent = 'Starting Python GNM v4.0 Engine...';
    try {
      if (window.crtDesktop?.startGnmBridge) {
        await window.crtDesktop.startGnmBridge();
      } else {
        await fetch('/api/gnm/start', { method: 'POST' });
      }
    } catch {}
  }
  gnmClient.setDetail(state.gnmDetail || 'clean');
  gnmClient.connect();
}
const graticuleCtx = dom.graticuleCanvas.getContext('2d');
const miniCtx = dom.miniScopeCanvas.getContext('2d');
const faceOverlayCtx = dom.faceCamOverlay.getContext('2d');
const eqSpecCtx = dom.eqSpectrumCanvas ? dom.eqSpectrumCanvas.getContext('2d') : null;
const synthWaveCtx = dom.synthWaveCanvas ? dom.synthWaveCanvas.getContext('2d') : null;

const outPosX = new Float32Array(MAX_BUFFER_VERTS);
const outPosY = new Float32Array(MAX_BUFFER_VERTS);
const outEnergy = new Float32Array(MAX_BUFFER_VERTS);
const outJump = new Uint8Array(MAX_BUFFER_VERTS);

let activeTarget = generateProceduralTarget(state.targetId, state.maxPoints);
let bannerTimer = null;
let mediaRecorder = null;
let recordedChunks = [];

function showBanner(msg, ms = 2600) {
  dom.bannerMsg.textContent = msg;
  dom.bannerMsg.classList.remove('hidden');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => dom.bannerMsg.classList.add('hidden'), ms);
}

const errorLogEntries = [];
function logConsoleEntry(level, source, detail, errObj = null) {
  const ts = new Date().toTimeString().slice(0, 8);
  const stackLine = errObj?.stack ? ` (${String(errObj.stack).split('\n')[1]?.trim() || ''})` : '';
  const text = `[${ts}] [${source}] ${String(detail || '').trim()}${stackLine}`;
  errorLogEntries.push({ level, text });
  if (errorLogEntries.length > 120) errorLogEntries.shift();

  // Mirror info/error/warn to browser/Electron stdout cleanly so user can copy from terminal OR drawer
  if (level === 'error') {
    _origConsoleError(`[CRT-ERR] ${text}`);
  } else if (level === 'warn') {
    _origConsoleWarn(`[CRT-WARN] ${text}`);
  }

  if (dom.errorConsoleBtn) {
    const errCount = errorLogEntries.filter((e) => e.level === 'error').length;
    dom.errorConsoleBtn.textContent = errCount > 0 ? `Errors (${errCount})` : `Console (${errorLogEntries.length})`;
    dom.errorConsoleBtn.classList.toggle('btn-danger-off', errCount > 0);
  }
  if (dom.errorConsoleList) {
    dom.errorConsoleList.innerHTML = '';
    for (let i = errorLogEntries.length - 1; i >= 0; i -= 1) {
      const entry = errorLogEntries[i];
      const div = document.createElement('div');
      div.className = `error-console-row${entry.level === 'warn' ? ' is-warn' : entry.level === 'info' ? ' is-info' : ''}`;
      div.textContent = entry.text;
      dom.errorConsoleList.appendChild(div);
    }
  }
}

const _origConsoleError = console.error.bind(console);
const _origConsoleWarn = console.warn.bind(console);
window.addEventListener('error', (e) => {
  logConsoleEntry('error', 'Runtime', e.message || 'Uncaught runtime error', e.error);
});
window.addEventListener('unhandledrejection', (e) => {
  logConsoleEntry('error', 'Promise', e.reason?.message || String(e.reason || 'Unhandled rejection'), e.reason);
});
console.error = (...args) => {
  _origConsoleError(...args);
  const first = args.map((a) => (a?.message ? a.message : String(a))).join(' ');
  if (!first.startsWith('[CRT-ERR]')) {
    const level = /^INFO:\s*Created TensorFlow Lite/i.test(first) ? 'info' : 'error';
    logConsoleEntry(level, level === 'info' ? 'MediaPipe' : 'console.error', first);
  }
};
console.warn = (...args) => {
  _origConsoleWarn(...args);
  const first = args.map((a) => (a?.message ? a.message : String(a))).join(' ');
  if (!first.startsWith('[CRT-WARN]')) {
    const level = /gl_context\.cc:\d+.*OpenGL error checking is disabled/i.test(first) ? 'info' : 'warn';
    logConsoleEntry(level, level === 'info' ? 'MediaPipe' : 'console.warn', first);
  }
};

function populateSelect(selectEl, items, value) {
  selectEl.innerHTML = '';
  for (const item of items) {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = item.label;
    selectEl.appendChild(opt);
  }
  if (value !== undefined) selectEl.value = value;
}

function rebuildTargetGeometry() {
  if (state.targetId === '__gnm_live_face__') {
    ensureGnmLiveConnected();
    if (gnmClient.target) {
      activeTarget = gnmClient.target;
      return;
    }
    activeTarget = compileMeshToScopeTarget(buildProcedural3DMesh('obj-icosahedron'), {
      maxPoints: state.maxPoints,
      meshSampleMode: state.meshSampleMode
    });
    return;
  }
  if (state.uploadedGlb && state.targetId === '__uploaded_glb__') {
    activeTarget = compileGlbSceneToScopeTarget(state.uploadedGlb.scene, {
      maxPoints: state.maxPoints,
      meshSampleMode: state.meshSampleMode
    });
  } else if (state.uploadedObj && state.targetId === '__uploaded_obj__') {
    activeTarget = compileMeshToScopeTarget(state.uploadedObj.mesh, {
      maxPoints: state.maxPoints,
      meshSampleMode: state.meshSampleMode
    });
  } else if (state.targetId && state.targetId.startsWith('obj-')) {
    const mesh = buildProcedural3DMesh(state.targetId);
    activeTarget = compileMeshToScopeTarget(mesh, {
      maxPoints: state.maxPoints,
      meshSampleMode: state.meshSampleMode
    });
  } else if (state.uploadedImage && state.targetId === '__uploaded__') {
    activeTarget = extractPointsFromImageData(
      state.uploadedImage.rgba,
      state.uploadedImage.width,
      state.uploadedImage.height,
      {
        traceMode: state.traceMode,
        maxPoints: state.maxPoints,
        threshold: state.threshold,
        invert: state.invertImage,
        contrast: state.imgContrast,
        scanLineCount: state.scanLineCount
      }
    );
  } else {
    activeTarget = generateProceduralTarget(state.targetId, state.maxPoints);
  }
}

function redrawGraticule(renderState = state) {
  const w = dom.graticuleCanvas.width;
  const h = dom.graticuleCanvas.height;
  const imgLabel =
    state.targetId === '__gnm_live_face__'
      ? 'GNM-3D-FACE'
      : state.uploadedGlb && state.targetId === '__uploaded_glb__'
        ? '3D-GLB'
      : state.uploadedObj && state.targetId === '__uploaded_obj__'
        ? '3D-OBJ'
        : state.uploadedImage && state.targetId === '__uploaded__'
          ? 'CUSTOM'
          : state.targetId.toUpperCase();
  renderGraticule(graticuleCtx, w, h, {
    gridStyle: renderState.gridStyle,
    gridOpacity: renderState.gridOpacity,
    gridDivisions: renderState.gridDivisions,
    gridColor: renderState.gridColor,
    gridLabels: renderState.gridLabels,
    telemetryText: `PHOSPHOR ${renderState.phosphorId.toUpperCase()} // ${renderState.renderMode.toUpperCase()}`,
    sourceLabel: `SRC:${renderState.audioSource.toUpperCase()} // TGT:${imgLabel}`
  });
}

const RATIO_MAP = {
  '4:3': 4 / 3,
  '1:1': 1,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '16:10': 16 / 10,
  '21:9': 21 / 9
};

function syncCanvasSizes() {
  const screenWrap = dom.crtBezel.querySelector('.crt-screen-wrap');
  const bezelRect = dom.crtBezel.getBoundingClientRect();
  const availW = Math.max(240, bezelRect.width - 28);
  const availH = Math.max(180, bezelRect.height - 28);

  const ratioVal = RATIO_MAP[state.viewerRatio];
  if (ratioVal && screenWrap) {
    let fitW = availW;
    let fitH = fitW / ratioVal;
    if (fitH > availH) {
      fitH = availH;
      fitW = fitH * ratioVal;
    }
    screenWrap.style.width = `${Math.round(fitW)}px`;
    screenWrap.style.height = `${Math.round(fitH)}px`;
  } else if (screenWrap) {
    screenWrap.style.width = '100%';
    screenWrap.style.height = '100%';
  }

  const rect = screenWrap.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = Math.max(0.35, Math.min(1, Number(state.renderScale) || 1));
  const sw = Math.max(240, Math.round(rect.width * dpr * scale));
  const sh = Math.max(180, Math.round(rect.height * dpr * scale));
  const gw = Math.max(320, Math.round(rect.width * dpr));
  const gh = Math.max(220, Math.round(rect.height * dpr));
  if (dom.scopeCanvas.width !== sw || dom.scopeCanvas.height !== sh || dom.graticuleCanvas.width !== gw) {
    dom.scopeCanvas.width = sw;
    dom.scopeCanvas.height = sh;
    dom.graticuleCanvas.width = gw;
    dom.graticuleCanvas.height = gh;
    redrawGraticule();
  }
}

// Precision up-to-4-decimal display formatters (preserving .00/.0 readability at clean increments)
const fmtDec = (v, minDec = 2) => formatParamBoxValue(v, { minDecimals: minDec });
const fmtSignedDec = (v, minDec = 2) => {
  const n = (Math.round(Number(v) * 10000) / 10000) || 0;
  return `${n >= 0 ? '+' : ''}${formatParamBoxValue(n, { minDecimals: minDec })}`;
};
const fmtPctDec = (v) => `${formatParamBoxValue(Number(v) * 100, { minDecimals: 0 })}%`;

// Generic slider binder
const sliderSpecs = [
  ['baseFreqSlider', 'baseFreqVal', 'baseFreq', (v) => `${fmtDec(v, 0)} Hz`],
  ['phaseDegSlider', 'phaseDegVal', 'phaseDeg', (v) => `${fmtDec(v, 0)} deg`],
  ['detuneSlider', 'detuneVal', 'detune', (v) => fmtDec(v)],
  ['wavefoldSlider', 'wavefoldVal', 'wavefold', (v) => fmtDec(v)],
  ['fmAmountSlider', 'fmAmountVal', 'fmAmount', (v) => fmtDec(v)],
  ['ringModSlider', 'ringModVal', 'ringMod', (v) => fmtDec(v)],
  ['synthCrushSlider', 'synthCrushVal', 'synthCrush', (v) => fmtDec(v)],
  ['lfo1RateSlider', 'lfo1RateVal', 'lfo1Rate', (v) => `${fmtDec(v)} Hz`],
  ['lfo1AmountSlider', 'lfo1AmountVal', 'lfo1Amount', (v) => fmtDec(v)],
  ['lfo2RateSlider', 'lfo2RateVal', 'lfo2Rate', (v) => `${fmtDec(v)} Hz`],
  ['lfo2AmountSlider', 'lfo2AmountVal', 'lfo2Amount', (v) => fmtDec(v)],
  ['bpmSlider', 'bpmVal', 'bpm', (v) => `${fmtDec(v, 0)}`],
  ['driveSlider', 'driveVal', 'drive', (v) => fmtDec(v)],
  ['inputGainSlider', 'inputGainVal', 'inputGain', (v) => fmtDec(v)],
  ['eqBassGainSlider', 'eqBassGainVal', 'eqBassGain', (v) => fmtDec(v)],
  ['eqMidGainSlider', 'eqMidGainVal', 'eqMidGain', (v) => fmtDec(v)],
  ['eqHighGainSlider', 'eqHighGainVal', 'eqHighGain', (v) => fmtDec(v)],
  ['eqLowHzSlider', 'eqLowHzVal', 'eqLowHz', (v) => `${fmtDec(v, 0)} Hz`],
  ['eqHighHzSlider', 'eqHighHzVal', 'eqHighHz', (v) => `${fmtDec(v, 0)} Hz`],
  ['kickThresholdSlider', 'kickThresholdVal', 'kickThreshold', (v) => fmtDec(v)],

  ['maxPointsSlider', 'maxPointsVal', 'maxPoints', (v) => `${Math.round(v)}`, true],
  ['thresholdSlider', 'thresholdVal', 'threshold', (v) => fmtDec(v), true],
  ['imgContrastSlider', 'imgContrastVal', 'imgContrast', (v) => fmtDec(v), true],
  ['scanLineCountSlider', 'scanLineCountVal', 'scanLineCount', (v) => `${Math.round(v)}`, true],
  ['imageScaleSlider', 'imageScaleVal', 'imageScale', (v) => fmtDec(v)],
  ['imageRotationSlider', 'imageRotationVal', 'imageRotation', (v) => `${fmtDec(v, 0)} deg`],

  ['beamWidthSlider', 'beamWidthVal', 'beamWidth', (v) => fmtDec(v, 1)],
  ['pointSizeSlider', 'pointSizeVal', 'pointSize', (v) => fmtDec(v, 1)],
  ['pointOverlaySlider', 'pointOverlayVal', 'pointOverlay', (v) => fmtDec(v)],
  ['tracerMixSlider', 'tracerMixVal', 'tracerMix', (v) => fmtDec(v)],
  ['tracerSpeedSlider', 'tracerSpeedVal', 'tracerSpeed', (v) => fmtDec(v, 1)],
  ['tracerTailSlider', 'tracerTailVal', 'tracerTail', (v) => fmtDec(v)],
  ['intensitySlider', 'intensityVal', 'intensity', (v) => fmtDec(v)],
  ['focusSlider', 'focusVal', 'focus', (v) => fmtDec(v)],
  ['bloomAmountSlider', 'bloomAmountVal', 'bloomAmount', (v) => fmtDec(v)],
  ['persistenceSlider', 'persistenceVal', 'persistence', (v) => fmtDec(v)],
  ['feedbackZoomSlider', 'feedbackZoomVal', 'feedbackZoom', (v) => fmtDec(v)],

  ['audioWarpSlider', 'audioWarpVal', 'audioWarp', (v) => fmtDec(v)],
  ['xyBlendSlider', 'xyBlendVal', 'xyBlend', (v) => fmtDec(v)],
  ['fmShredSlider', 'fmShredVal', 'fmShred', (v) => fmtDec(v)],
  ['bitcrushSlider', 'bitcrushVal', 'bitcrush', (v) => fmtDec(v)],
  ['hsyncTearSlider', 'hsyncTearVal', 'hsyncTear', (v) => fmtDec(v)],
  ['magnetCurlSlider', 'magnetCurlVal', 'magnetCurl', (v) => fmtDec(v)],
  ['symmetryFoldSlider', 'symmetryFoldVal', 'symmetryFold', (v) => `${Math.round(v)}`],
  ['jitterSlider', 'jitterVal', 'jitter', (v) => fmtDec(v)],
  ['retraceGlitchSlider', 'retraceGlitchVal', 'retraceGlitch', (v) => fmtDec(v)],

  ['ruttDepthSlider', 'ruttDepthVal', 'ruttDepth', (v) => fmtDec(v)],
  ['autoSpin3DSlider', 'autoSpin3DVal', 'autoSpin3D', (v) => fmtDec(v)],
  ['tiltXSlider', 'tiltXVal', 'tiltX', (v) => `${fmtDec(v, 0)} deg`],
  ['tiltYSlider', 'tiltYVal', 'tiltY', (v) => `${fmtDec(v, 0)} deg`],
  ['tiltZSlider', 'tiltZVal', 'tiltZ', (v) => `${fmtDec(v, 0)} deg`],
  ['rgbSplitSlider', 'rgbSplitVal', 'rgbSplit', (v) => fmtDec(v)],
  ['gritSlider', 'gritVal', 'grit', (v) => fmtDec(v)],
  ['scanlinesSlider', 'scanlinesVal', 'scanlines', (v) => fmtDec(v)],
  ['curvatureSlider', 'curvatureVal', 'curvature', (v) => fmtDec(v)],

  ['hueDegSlider', 'hueDegVal', 'hueDeg', (v) => `${fmtDec(v, 0)} deg`],
  ['saturationSlider', 'saturationVal', 'saturation', (v) => fmtDec(v)],
  ['contrastSlider', 'contrastVal', 'contrast', (v) => fmtDec(v)],
  ['brightnessSlider', 'brightnessVal', 'brightness', (v) => fmtDec(v)],
  ['gammaSlider', 'gammaVal', 'gamma', (v) => fmtDec(v)],

  ['gridOpacitySlider', 'gridOpacityVal', 'gridOpacity', (v) => fmtDec(v), false, true],
  ['gridDivisionsSlider', 'gridDivisionsVal', 'gridDivisions', (v) => `${Math.round(v)}`, false, true],

  ['bgVideoOpacitySlider', 'bgVideoOpacityVal', 'bgVideoOpacity', (v) => fmtPctDec(v)],
  ['bgVideoScaleSlider', 'bgVideoScaleVal', 'bgVideoScale', (v) => `${fmtDec(v)}x`],
  ['bgVideoXSlider', 'bgVideoXVal', 'bgVideoX', (v) => fmtSignedDec(v)],
  ['bgVideoYSlider', 'bgVideoYVal', 'bgVideoY', (v) => fmtSignedDec(v)],
  ['bgVideoFeatherSlider', 'bgVideoFeatherVal', 'bgVideoFeather', (v) => fmtPctDec(v)],
  ['glbSpeedSlider', 'glbSpeedVal', 'glbSpeed', (v) => `${fmtDec(v)}x`],
  ['gnmExprGainSlider', 'gnmExprGainVal', 'gnmExprGain', (v) => `${fmtDec(v)}x`]
];

function syncAudioEngineFromState(s = state) {
  audioEngine.setParams({
    synthMode: s.synthMode,
    waveX: s.waveX,
    waveY: s.waveY,
    ratioId: s.ratioId,
    baseFreq: s.baseFreq,
    phaseDeg: s.phaseDeg,
    detune: s.detune,
    wavefold: s.wavefold,
    fmAmount: s.fmAmount,
    ringMod: s.ringMod,
    synthCrush: s.synthCrush,
    lfo1Shape: s.lfo1Shape,
    lfo1Target: s.lfo1Target,
    lfo1Rate: s.lfo1Rate,
    lfo1Amount: s.lfo1Amount,
    lfo2Shape: s.lfo2Shape,
    lfo2Target: s.lfo2Target,
    lfo2Rate: s.lfo2Rate,
    lfo2Amount: s.lfo2Amount,
    bpm: s.bpm,
    drive: s.drive,
    inputGain: s.inputGain,
    eqPresetId: s.eqPresetId,
    eqLowHz: s.eqLowHz,
    eqHighHz: s.eqHighHz,
    eqBassGain: s.eqBassGain,
    eqMidGain: s.eqMidGain,
    eqHighGain: s.eqHighGain,
    kickThreshold: s.kickThreshold,
    eqHearFiltered: s.eqHearFiltered,
    speakerVolume: s.speakerVolume,
    speakerMuted: s.speakerMuted
  });
}

function updateVolumeButtonUI() {
  if (!dom.muteAudioBtn || !dom.speakerVolumeSlider) return;
  dom.speakerVolumeSlider.value = String(state.speakerVolume);
  const pct = Math.round((state.speakerMuted ? 0 : state.speakerVolume) * 100);
  dom.muteAudioBtn.textContent = state.speakerMuted || state.speakerVolume <= 0.001 ? 'Muted' : `Vol ${pct}%`;
  dom.muteAudioBtn.classList.toggle('muted', Boolean(state.speakerMuted || state.speakerVolume <= 0.001));
  dom.muteAudioBtn.setAttribute('aria-pressed', String(Boolean(state.speakerMuted)));
  if (dom.synthAudioQuickBtn) {
    dom.synthAudioQuickBtn.textContent = state.synthSpeakerOn ? 'Synth Out: ON' : 'Synth Out: OFF';
    dom.synthAudioQuickBtn.classList.toggle('btn-accent', Boolean(state.synthSpeakerOn));
    dom.synthAudioQuickBtn.setAttribute('aria-pressed', String(Boolean(state.synthSpeakerOn)));
  }
}

function renderEqButtons() {
  if (!dom.eqPresetButtons) return;
  dom.eqPresetButtons.innerHTML = '';
  for (const preset of EQ_BAND_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-chip ${state.eqPresetId === preset.id ? 'active' : ''}`;
    btn.textContent = preset.label;
    btn.addEventListener('click', () => {
      state.eqPresetId = preset.id;
      state.eqBassGain = preset.eqBassGain;
      state.eqMidGain = preset.eqMidGain;
      state.eqHighGain = preset.eqHighGain;
      state.eqLowHz = preset.eqLowHz;
      state.eqHighHz = preset.eqHighHz;
      attachShiftPrecisionSliders(document);
      syncAllControlsFromState();
      recordUndoStep(`EQ: ${preset.label}`);
      showBanner(`EQ Applied: ${preset.label}`);
    });
    dom.eqPresetButtons.appendChild(btn);
  }
}

function setSliderDomPrecision(el, val, bounds) {
  if (!el) return;
  if (!el.dataset.origStep) el.dataset.origStep = el.getAttribute('step') ?? '';
  const orig = Number(el.dataset.origStep || 0.01);
  if (!bounds?.integer && Number.isFinite(val) && orig > 0 && Math.abs(Math.round(val / orig) * orig - val) > 1e-6) {
    el.step = 'any';
  }
  el.value = String(val);
}

function syncAllControlsFromState() {
  for (const [sliderId, outId, key, fmt] of sliderSpecs) {
    const el = document.getElementById(sliderId);
    const out = document.getElementById(outId);
    const meta = sliderMetaMap.get(key);
    const bounds = sliderBounds[key];
    if (el && state[key] !== undefined) setSliderDomPrecision(el, state[key], bounds);
    if (out && state[key] !== undefined) out.textContent = fmt(state[key]);
    if (meta?.numEl && document.activeElement !== meta.numEl && state[key] !== undefined) {
      meta.numEl.value = formatParamBoxValue(state[key], bounds);
    }
  }

  dom.targetSelect.value = state.targetId;
  if (dom.gnmMirrorToggle) dom.gnmMirrorToggle.checked = state.gnmMirrorLR !== false;
  dom.meshSampleModeSelect.value = state.meshSampleMode;
  dom.traceModeSelect.value = state.traceMode;
  dom.invertImageToggle.checked = Boolean(state.invertImage);
  dom.synthModeSelect.value = state.synthMode;
  dom.waveXSelect.value = state.waveX;
  dom.waveYSelect.value = state.waveY;
  dom.ratioSelect.value = state.ratioId;
  dom.lfo1ShapeSelect.value = state.lfo1Shape;
  dom.lfo1TargetSelect.value = state.lfo1Target;
  dom.lfo2ShapeSelect.value = state.lfo2Shape;
  dom.lfo2TargetSelect.value = state.lfo2Target;
  dom.synthSpeakerToggle.checked = Boolean(state.synthSpeakerOn);
  dom.eqHearFilteredToggle.checked = Boolean(state.eqHearFiltered);

  dom.renderModeSelect.value = state.renderMode;
  if (dom.renderScaleSelect) dom.renderScaleSelect.value = String(state.renderScale);
  dom.pointShapeSelect.value = state.pointShape;
  dom.targetFpsSelect.value = String(state.targetFps);
  dom.phosphorSelect.value = state.phosphorId;
  dom.coreColorPicker.value = state.coreColor;
  dom.glowColorPicker.value = state.glowColor;
  dom.bgColorPicker.value = state.bgColor;
  dom.monochromeToggle.checked = Boolean(state.monochrome);
  dom.invertColorsToggle.checked = Boolean(state.invertColors);

  dom.gridStyleSelect.value = state.gridStyle;
  dom.gridColorPicker.value = state.gridColor;
  dom.gridLabelsToggle.checked = Boolean(state.gridLabels);

  if (dom.bgVideoToggleBtn) {
    dom.bgVideoToggleBtn.textContent = state.bgVideoEnabled ? 'BG Cam: ON' : 'BG Cam: OFF';
    dom.bgVideoToggleBtn.classList.toggle('btn-accent', Boolean(state.bgVideoEnabled));
    dom.bgVideoToggleBtn.setAttribute('aria-pressed', state.bgVideoEnabled ? 'true' : 'false');
  }
  if (dom.bgVideoPopOpacitySlider) dom.bgVideoPopOpacitySlider.value = String(state.bgVideoOpacity);
  if (dom.bgVideoPopOpacityVal) dom.bgVideoPopOpacityVal.textContent = `${Math.round(Number(state.bgVideoOpacity) * 100)}%`;
  if (dom.bgVideoMirrorToggle) dom.bgVideoMirrorToggle.checked = state.bgVideoMirror !== false;
  if (dom.viewerRatioSelect) dom.viewerRatioSelect.value = state.viewerRatio || 'auto';
  if (dom.pauseScopeBtn) {
    dom.pauseScopeBtn.textContent = state.scopePaused ? 'Resume' : 'Pause Viewer';
    dom.pauseScopeBtn.classList.toggle('btn-accent', Boolean(state.scopePaused));
  }

  updateVolumeButtonUI();
  renderEqButtons();
  syncAudioEngineFromState(state);
  redrawGraticule();
  renderQuickPresetButtons();
  renderFactoryPresetList();
}

const LAST_SESSION_KEY = 'oscilloscope_last_session_v1';
let desktopHydrated = !window.crtDesktop?.loadConfig;
let lastSessionSaveTimer = null;

function getActiveTabName() {
  return document.querySelector('.rack-tab.active')?.dataset?.tab || 'sound';
}

function setActiveTabName(name) {
  if (!name) return;
  const tabs = Array.from(document.querySelectorAll('.rack-tab'));
  const panes = Array.from(document.querySelectorAll('.tab-pane'));
  if (!tabs.some((t) => t.dataset.tab === name)) return;
  tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  panes.forEach((p) => p.classList.toggle('active', p.dataset.pane === name));
}

function loadLocalLastSession() {
  try {
    const raw = window.localStorage?.getItem(LAST_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && parsed.state ? parsed : null;
  } catch {
    return null;
  }
}

function buildDesktopConfigPayload(lastSession = null) {
  return {
    userPresets: presetStore.userPresets,
    defaultPresetId: presetStore.getDefaultPresetId(),
    faceRigs: faceRigStore.rigs,
    modLinks: modulator.exportLinksMap(),
    midiMappings: midi.mappings,
    lastSession: lastSession || loadLocalLastSession() || null
  };
}

function saveDesktopConfig() {
  if (!window.crtDesktop?.saveConfig || !desktopHydrated) return;
  try {
    window.crtDesktop.saveConfig(buildDesktopConfigPayload());
  } catch {
    // Ignore desktop config write failure
  }
}

function buildLastSessionPayload() {
  const snap = captureStudioSnapshot();
  snap.state.synthSpeakerOn = false;
  if (snap.state.audioSource === 'mic' || snap.state.audioSource === 'system') {
    snap.state.audioSource = 'synth';
  }
  return {
    state: snap.state,
    modLinks: snap.modLinks,
    activeTab: getActiveTabName(),
    savedAt: Date.now()
  };
}

function saveLastSessionNow({ syncDisk = false } = {}) {
  const payload = buildLastSessionPayload();
  try {
    window.localStorage?.setItem(LAST_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota error
  }
  if (desktopHydrated) {
    const fullCfg = buildDesktopConfigPayload(payload);
    if (syncDisk && window.crtDesktop?.saveConfigSync) {
      try {
        window.crtDesktop.saveConfigSync(fullCfg);
      } catch {}
    } else if (window.crtDesktop?.saveConfig) {
      try {
        window.crtDesktop.saveConfig(fullCfg);
      } catch {}
    }
  }
  return payload;
}

function scheduleLastSessionSave() {
  clearTimeout(lastSessionSaveTimer);
  lastSessionSaveTimer = setTimeout(() => {
    saveLastSessionNow({ syncDisk: false });
  }, 220);
}

function applyLastSession(session) {
  if (!session || typeof session !== 'object' || !session.state) return false;
  for (const [k, v] of Object.entries(session.state)) {
    if (k in state && !UNDO_EXCLUDE_KEYS.has(k) && v !== undefined) {
      state[k] = v;
    }
  }
  if (session.modLinks && typeof session.modLinks === 'object') {
    modulator.setLinksMap(session.modLinks);
  }
  if (session.activeTab) {
    setActiveTabName(session.activeTab);
  }
  attachShiftPrecisionSliders(document);
  syncAllControlsFromState();
  syncGlbAnimationControls();
  refreshModulationBadges();
  renderFactoryPresetList();
  renderUserPresetList();
  renderFaceRigList();
  rebuildTargetGeometry();
  redrawGraticule();
  return true;
}

const UNDO_EXCLUDE_KEYS = new Set([
  'uploadedImage',
  'uploadedObj',
  'uploadedGlb',
  'uploaded3dFile',
  'uploaded3dName',
  'uploaded3dLibraryId',
  'bgVideoEnabled'
]);
const undoStack = [];
const redoStack = [];
const MAX_UNDO_STEPS = 80;
let isApplyingUndoRedo = false;
let lastStableSnapshot = null;

function captureStudioSnapshot() {
  const stateSnap = {};
  for (const [k, v] of Object.entries(state)) {
    if (UNDO_EXCLUDE_KEYS.has(k)) continue;
    if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      stateSnap[k] = v;
    }
  }
  return {
    state: stateSnap,
    modLinks: modulator.exportLinksMap()
  };
}

function resetUndoHistory() {
  undoStack.length = 0;
  redoStack.length = 0;
  lastStableSnapshot = captureStudioSnapshot();
}

function recordUndoStep(label = 'Edit') {
  if (isApplyingUndoRedo || !lastStableSnapshot) return;
  const nextSnap = captureStudioSnapshot();
  if (JSON.stringify(lastStableSnapshot) === JSON.stringify(nextSnap)) return;
  undoStack.push({ snap: lastStableSnapshot, label });
  if (undoStack.length > MAX_UNDO_STEPS) undoStack.shift();
  redoStack.length = 0;
  lastStableSnapshot = nextSnap;
  scheduleLastSessionSave();
}

function applyStudioSnapshot(snap) {
  if (!snap) return;
  isApplyingUndoRedo = true;
  try {
    const prevTargetId = state.targetId;
    const prevAudioSource = state.audioSource;
    for (const [k, v] of Object.entries(snap.state || {})) {
      if (k in state && !UNDO_EXCLUDE_KEYS.has(k)) {
        state[k] = v;
      }
    }
    modulator.setLinksMap(snap.modLinks || {});
    attachShiftPrecisionSliders(document);
    syncAllControlsFromState();
    syncGlbAnimationControls();
    refreshModulationBadges();
    renderFactoryPresetList();
    renderUserPresetList();
    renderFaceRigList();
    if (state.targetId !== prevTargetId) rebuildTargetGeometry();
    if (state.audioSource !== prevAudioSource) {
      switchAudioSource(state.audioSource, { autoplay: false });
    }
    redrawGraticule();
    saveDesktopConfig();
    saveLastSessionNow({ syncDisk: false });
    lastStableSnapshot = captureStudioSnapshot();
  } finally {
    isApplyingUndoRedo = false;
  }
}

function performUndo() {
  recordUndoStep('Parameter Edit');
  if (undoStack.length === 0) {
    showBanner('Nothing to Undo');
    return false;
  }
  const entry = undoStack.pop();
  redoStack.push({ snap: captureStudioSnapshot(), label: entry.label });
  applyStudioSnapshot(entry.snap);
  showBanner(`Undo: ${entry.label}`);
  return true;
}

function performRedo() {
  if (redoStack.length === 0) {
    showBanner('Nothing to Redo');
    return false;
  }
  const entry = redoStack.pop();
  undoStack.push({ snap: captureStudioSnapshot(), label: entry.label });
  applyStudioSnapshot(entry.snap);
  showBanner(`Redo: ${entry.label}`);
  return true;
}

function applyPreset(preset, { silent = false } = {}) {
  if (!preset) return;
  const s = preset.settings || {};
  const preserveExternalAudio = audioEngine.hasLoadedFile() || state.audioSource !== 'synth';
  const audioLockKeys = new Set(['audioSource', 'synthMode', 'ratioId', 'baseFreq', 'fmAmount', 'bpm', 'drive', 'inputGain']);
  const sessionLockKeys = new Set(['speakerVolume', 'speakerMuted', 'scopePaused']);
  const incomingIsCustom3D = s.targetId === '__uploaded_glb__' || s.targetId === '__uploaded_obj__' || Boolean(s.uploaded3dMeta);

  for (const [key, val] of Object.entries(s)) {
    if (key in state && val !== undefined) {
      if (sessionLockKeys.has(key)) {
        continue;
      }
      // Preserve active uploaded image ONLY when switching generic 2D/synth patches; allow explicit 3D targets & custom 3D patches
      if (
        key === 'targetId' &&
        !incomingIsCustom3D &&
        !String(val).startsWith('obj-') &&
        state.uploadedImage &&
        state.targetId === '__uploaded__'
      ) {
        continue;
      }
      // Never lose or clobber user's loaded audio file or live mic/system feed when switching presets
      if (preserveExternalAudio && audioLockKeys.has(key)) {
        continue;
      }
      state[key] = val;
    }
  }
  if (preset.modLinks && typeof preset.modLinks === 'object') {
    modulator.setLinksMap(preset.modLinks);
    refreshModulationBadges();
  }
  state.activePresetId = preset.id;
  attachShiftPrecisionSliders(document);
  syncAllControlsFromState();
  syncGlbAnimationControls();
  rebuildTargetGeometry();
  redrawGraticule();

  // If this preset references a custom uploaded .OBJ / .GLB file, restore its binary blob automatically from IndexedDB
  if (incomingIsCustom3D) {
    const meta = s.uploaded3dMeta;
    const expectedName = meta?.fileName || '';
    const alreadyReady =
      (s.targetId === '__uploaded_glb__' && state.uploadedGlb && (!expectedName || state.uploadedGlb.name === expectedName)) ||
      (s.targetId === '__uploaded_obj__' && state.uploadedObj && (!expectedName || state.uploadedObj.name === expectedName));

    if (!alreadyReady) {
      const lookupKeys = [meta?.mediaKey, `preset_3d_${preset.id}`, 'active_3d_file'].filter(Boolean);
      (async () => {
        let restored = null;
        for (const k of lookupKeys) {
          restored = await loadPersistedMedia(k);
          if (restored?.file) break;
        }
        if (!restored?.file && expectedName) {
          const libItems = await listLibrary3dModels();
          const match = libItems.find((m) => m.name.toLowerCase() === expectedName.toLowerCase());
          if (match) restored = await loadLibrary3dModel(match.id);
        }
        if (restored?.file) {
          pending3dPresetId = null;
          await handleObjFile(restored.file, { silent: true, skipPersist: true, preserveCurrentSettings: true });
          showBanner(`Loaded 3D Preset: ${preset.name} (${restored.name})`);
        } else {
          pending3dPresetId = preset.id;
          const msg = `Preset "${preset.name}" needs 3D file "${expectedName || s.targetId}" — click Load 3D .OBJ/.GLB once to attach & save it.`;
          logConsoleEntry('error', '3D Preset', msg);
          showBanner(msg, 5200);
        }
      })();
    } else {
      pending3dPresetId = null;
    }
  } else {
    pending3dPresetId = null;
  }

  if (!silent) {
    recordUndoStep(`Load Patch: ${preset.name}`);
    showBanner(`Loaded Patch: ${preset.name}`);
  }
}

function renderQuickPresetButtons() {
  if (!dom.quickPresetBar) return;
  dom.quickPresetBar.innerHTML = '';
  for (const preset of FACTORY_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-chip ${state.activePresetId === preset.id ? 'active' : ''}`;
    btn.textContent = preset.name;
    btn.addEventListener('click', () => applyPreset(preset));
    dom.quickPresetBar.appendChild(btn);
  }
}

function renderFactoryPresetList() {
  if (!dom.factoryPresetList) return;
  dom.factoryPresetList.innerHTML = '';
  const defaultId = presetStore.getDefaultPresetId();
  for (const preset of FACTORY_PRESETS) {
    const row = document.createElement('div');
    row.className = 'user-preset-row';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn ${state.activePresetId === preset.id ? 'btn-accent' : 'btn-secondary'}`;
    btn.style.flex = '1';
    btn.style.textAlign = 'left';
    btn.textContent = preset.name;
    btn.addEventListener('click', () => applyPreset(preset));

    const isDef = defaultId === preset.id;
    const defBtn = document.createElement('button');
    defBtn.type = 'button';
    defBtn.className = `btn btn-xs ${isDef ? 'btn-accent' : 'btn-secondary'}`;
    defBtn.title = isDef ? 'Startup Default (click to clear)' : 'Load this preset every time the app starts';
    defBtn.textContent = isDef ? '★ Default' : 'Set Default';
    defBtn.addEventListener('click', () => {
      const nextId = isDef ? '' : preset.id;
      presetStore.setDefaultPresetId(nextId);
      saveDesktopConfig();
      renderFactoryPresetList();
      renderUserPresetList();
      showBanner(nextId ? `Startup Default Preset: ${preset.name}` : 'Cleared Startup Default Preset');
    });

    row.appendChild(btn);
    row.appendChild(defBtn);
    dom.factoryPresetList.appendChild(row);
  }
}

let activeConfirmResolver = null;
let activeConfirmHasInput = false;

function requestPresetConfirm({ title = 'Confirm Action', message = 'Are you sure?', okLabel = 'Confirm', danger = false } = {}) {
  if (!dom.presetConfirmModal) return Promise.resolve(true);
  if (activeConfirmResolver) {
    activeConfirmResolver(activeConfirmHasInput ? null : false);
    activeConfirmResolver = null;
  }
  activeConfirmHasInput = false;
  dom.presetConfirmTitle.textContent = title;
  dom.presetConfirmMsg.textContent = message;
  if (dom.presetConfirmInput) {
    dom.presetConfirmInput.value = '';
    dom.presetConfirmInput.classList.add('hidden');
  }
  dom.presetConfirmOkBtn.textContent = okLabel;
  dom.presetConfirmOkBtn.classList.toggle('btn-danger-off', Boolean(danger));
  dom.presetConfirmOkBtn.classList.toggle('btn-accent', !danger);
  dom.presetConfirmModal.classList.remove('hidden');
  dom.presetConfirmOkBtn.focus({ preventScroll: true });

  return new Promise((resolve) => {
    activeConfirmResolver = resolve;
  });
}

function requestPresetPrompt({ title = 'Rename', message = 'Enter new name:', okLabel = 'Save', initialValue = '', placeholder = 'New name...' } = {}) {
  if (!dom.presetConfirmModal || !dom.presetConfirmInput) return Promise.resolve(null);
  if (activeConfirmResolver) {
    activeConfirmResolver(activeConfirmHasInput ? null : false);
    activeConfirmResolver = null;
  }
  activeConfirmHasInput = true;
  dom.presetConfirmTitle.textContent = title;
  dom.presetConfirmMsg.textContent = message;
  dom.presetConfirmInput.value = String(initialValue || '');
  dom.presetConfirmInput.placeholder = placeholder;
  dom.presetConfirmInput.classList.remove('hidden');
  dom.presetConfirmOkBtn.textContent = okLabel;
  dom.presetConfirmOkBtn.classList.remove('btn-danger-off');
  dom.presetConfirmOkBtn.classList.add('btn-accent');
  dom.presetConfirmModal.classList.remove('hidden');
  setTimeout(() => {
    dom.presetConfirmInput.focus({ preventScroll: true });
    dom.presetConfirmInput.select();
  }, 0);

  return new Promise((resolve) => {
    activeConfirmResolver = resolve;
  });
}

function resolvePresetConfirm(accepted) {
  const wasInput = activeConfirmHasInput;
  const typedValue = dom.presetConfirmInput ? dom.presetConfirmInput.value.trim() : '';
  activeConfirmHasInput = false;
  dom.presetConfirmInput?.classList.add('hidden');
  dom.presetConfirmModal?.classList.add('hidden');
  if (activeConfirmResolver) {
    const fn = activeConfirmResolver;
    activeConfirmResolver = null;
    if (wasInput) {
      fn(accepted && typedValue ? typedValue : null);
    } else {
      fn(Boolean(accepted));
    }
  }
}

function renderUserPresetList() {
  dom.userPresetList.innerHTML = '';
  const customs = presetStore.getAll().filter((p) => !p.factory);
  if (customs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'mono-hint';
    empty.textContent = 'No user patches saved yet.';
    dom.userPresetList.appendChild(empty);
    return;
  }
  const defaultId = presetStore.getDefaultPresetId();
  for (const preset of customs) {
    const row = document.createElement('div');
    row.className = 'user-preset-row';

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = `btn ${state.activePresetId === preset.id ? 'btn-accent' : 'btn-secondary'}`;
    loadBtn.style.flex = '1';
    loadBtn.style.textAlign = 'left';
    loadBtn.textContent = preset.hotkey ? `[${preset.hotkey}] ${preset.name}` : preset.name;
    loadBtn.addEventListener('click', () => applyPreset(preset));

    const isDef = defaultId === preset.id;
    const defBtn = document.createElement('button');
    defBtn.type = 'button';
    defBtn.className = `btn btn-xs ${isDef ? 'btn-accent' : 'btn-secondary'}`;
    defBtn.title = isDef ? 'Startup Default (click to clear)' : 'Load this preset every time the app starts';
    defBtn.textContent = isDef ? '★ Default' : 'Set Def';
    defBtn.addEventListener('click', () => {
      const nextId = isDef ? '' : preset.id;
      presetStore.setDefaultPresetId(nextId);
      saveDesktopConfig();
      renderFactoryPresetList();
      renderUserPresetList();
      showBanner(nextId ? `Startup Default Preset: ${preset.name}` : 'Cleared Startup Default Preset');
    });

    const keySel = document.createElement('select');
    keySel.style.width = '54px';
    keySel.ariaLabel = `Hotkey for ${preset.name}`;
    keySel.innerHTML = '<option value="">-</option>' + ['1','2','3','4','5','6','7','8','9','0'].map((k) => `<option value="${k}">${k}</option>`).join('');
    keySel.value = preset.hotkey || '';
    keySel.addEventListener('change', () => {
      presetStore.assignHotkey(preset.id, keySel.value);
      saveDesktopConfig();
      renderUserPresetList();
    });

    const updateBtn = document.createElement('button');
    updateBtn.type = 'button';
    updateBtn.className = 'btn btn-secondary btn-xs';
    updateBtn.title = 'Overwrite with current settings';
    updateBtn.textContent = 'Update';
    updateBtn.addEventListener('click', async () => {
      const ok = await requestPresetConfirm({
        title: 'Confirm Preset Update',
        message: `Overwrite preset "${preset.name}" with current studio settings?`,
        okLabel: 'Overwrite',
        danger: false
      });
      if (!ok) return;
      const links = dom.presetIncludeLinksToggle?.checked ? modulator.exportLinksMap() : null;
      const settingsCopy = { ...state };
      if ((state.targetId === '__uploaded_glb__' || state.targetId === '__uploaded_obj__') && state.uploaded3dFile) {
        const mediaKey = `preset_3d_${preset.id}`;
        await savePersistedMedia(mediaKey, state.uploaded3dFile);
        settingsCopy.uploaded3dMeta = { mediaKey, fileName: state.uploaded3dFile.name, targetId: state.targetId };
      }
      presetStore.saveUserPreset(preset.name, settingsCopy, preset.hotkey || '', links);
      saveDesktopConfig();
      renderUserPresetList();
      showBanner(`Updated Patch: ${preset.name}`);
    });

    const renBtn = document.createElement('button');
    renBtn.type = 'button';
    renBtn.className = 'btn btn-secondary btn-xs';
    renBtn.title = 'Rename saved preset';
    renBtn.textContent = 'Ren';
    renBtn.addEventListener('click', async () => {
      const nextName = await requestPresetPrompt({
        title: 'Rename Preset',
        message: `Enter a new name for "${preset.name}":`,
        okLabel: 'Rename',
        initialValue: preset.name
      });
      if (!nextName || nextName === preset.name) return;
      presetStore.renameUserPreset(preset.id, nextName);
      saveDesktopConfig();
      renderUserPresetList();
      showBanner(`Renamed Preset → ${nextName}`);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-secondary btn-xs';
    delBtn.textContent = 'Del';
    delBtn.addEventListener('click', async () => {
      const ok = await requestPresetConfirm({
        title: 'Confirm Delete Preset',
        message: `Delete saved preset "${preset.name}"? This cannot be undone.`,
        okLabel: 'Delete',
        danger: true
      });
      if (!ok) return;
      presetStore.deleteUserPreset(preset.id);
      clearPersistedMedia(`preset_3d_${preset.id}`);
      saveDesktopConfig();
      renderUserPresetList();
      renderFactoryPresetList();
      showBanner(`Deleted Patch: ${preset.name}`);
    });

    row.appendChild(loadBtn);
    row.appendChild(defBtn);
    row.appendChild(keySel);
    row.appendChild(renBtn);
    row.appendChild(updateBtn);
    row.appendChild(delBtn);
    dom.userPresetList.appendChild(row);
  }
}

function applyFaceRig(rig) {
  if (!rig) return;
  modulator.setLinksMap(rig.modLinks || {});
  refreshModulationBadges();
  recordUndoStep(`Load Motion Rig: ${rig.name}`);
  const count = Object.keys(rig.modLinks || {}).length;
  showBanner(`Applied Motion Rig "${rig.name}" (${count} link${count === 1 ? '' : 's'})`);
}

function renderFaceRigList() {
  if (!dom.faceRigList) return;
  if (dom.faceRigCountBadge) {
    dom.faceRigCountBadge.textContent = String(faceRigStore.rigs.length);
  }
  dom.faceRigList.innerHTML = '';
  if (faceRigStore.rigs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'mono-hint';
    empty.textContent = 'Configure links below, name your rig above, and click Save Links for 1-click recall.';
    dom.faceRigList.appendChild(empty);
    return;
  }

  for (const rig of faceRigStore.rigs) {
    const row = document.createElement('div');
    row.className = 'user-preset-row';
    const linkCount = Object.keys(rig.modLinks || {}).length;

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'btn btn-secondary';
    applyBtn.style.flex = '1';
    applyBtn.style.textAlign = 'left';
    applyBtn.textContent = `${rig.name} (${linkCount})`;
    applyBtn.title = 'Click to apply all Face/Body motion links in this preset at once';
    applyBtn.addEventListener('click', () => applyFaceRig(rig));

    const renBtn = document.createElement('button');
    renBtn.type = 'button';
    renBtn.className = 'btn btn-secondary btn-xs';
    renBtn.title = 'Rename motion link preset';
    renBtn.textContent = 'Ren';
    renBtn.addEventListener('click', async () => {
      const nextName = await requestPresetPrompt({
        title: 'Rename Motion Rig',
        message: `Enter a new name for "${rig.name}":`,
        okLabel: 'Rename',
        initialValue: rig.name
      });
      if (!nextName || nextName === rig.name) return;
      faceRigStore.renameRig(rig.id, nextName);
      saveDesktopConfig();
      renderFaceRigList();
      showBanner(`Renamed Motion Rig → ${nextName}`);
    });

    const updBtn = document.createElement('button');
    updBtn.type = 'button';
    updBtn.className = 'btn btn-secondary btn-xs';
    updBtn.title = 'Overwrite this rig with currently configured Face/Body links';
    updBtn.textContent = 'Update';
    updBtn.addEventListener('click', async () => {
      const ok = await requestPresetConfirm({
        title: 'Update Motion Rig',
        message: `Overwrite "${rig.name}" with current Face/Body links?`,
        okLabel: 'Overwrite',
        danger: false
      });
      if (!ok) return;
      faceRigStore.saveRig(rig.name, modulator.exportLinksMap());
      saveDesktopConfig();
      renderFaceRigList();
      showBanner(`Updated Motion Rig: ${rig.name}`);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-secondary btn-xs';
    delBtn.textContent = 'Del';
    delBtn.addEventListener('click', async () => {
      const ok = await requestPresetConfirm({
        title: 'Delete Motion Rig',
        message: `Delete motion link preset "${rig.name}"?`,
        okLabel: 'Delete',
        danger: true
      });
      if (!ok) return;
      faceRigStore.deleteRig(rig.id);
      saveDesktopConfig();
      renderFaceRigList();
      showBanner(`Deleted Motion Rig: ${rig.name}`);
    });

    row.appendChild(applyBtn);
    row.appendChild(renBtn);
    row.appendChild(updBtn);
    row.appendChild(delBtn);
    dom.faceRigList.appendChild(row);
  }
}

async function handleImageFile(file, { skipPersist = false, silent = false } = {}) {
  if (!file) return;
  try {
    const decoded = await decodeImageFileToRgba(file, 300);
    state.uploadedImage = decoded;
    if (!skipPersist) savePersistedMedia('active_image_file', file);
    // Ensure custom target option exists in dropdown
    if (!dom.targetSelect.querySelector('option[value="__uploaded__"]')) {
      const opt = document.createElement('option');
      opt.value = '__uploaded__';
      opt.textContent = `Custom Image: ${decoded.name}`;
      dom.targetSelect.prepend(opt);
    } else {
      dom.targetSelect.querySelector('option[value="__uploaded__"]').textContent = `Custom Image: ${decoded.name}`;
    }
    state.targetId = '__uploaded__';
    dom.targetSelect.value = '__uploaded__';
    dom.uploadedImageBadge.textContent = `Loaded: ${decoded.name} (${decoded.width}x${decoded.height})`;
    rebuildTargetGeometry();
    redrawGraticule();
    scheduleLastSessionSave();
    if (!silent) showBanner(`Image Vectorized: ${decoded.name}`);
  } catch (err) {
    if (!silent) showBanner(err?.message || 'Image decode failed');
  }
}

function syncGlbAnimationControls() {
  if (dom.gnmLiveControls) {
    dom.gnmLiveControls.classList.toggle('hidden', state.targetId !== '__gnm_live_face__');
  }
  if (dom.gnmDetailSelect && state.gnmDetail) {
    dom.gnmDetailSelect.value = state.gnmDetail;
  }
  const glb = state.uploadedGlb;
  const active = Boolean(glb && state.targetId === '__uploaded_glb__');
  if (!dom.glbAnimControls) return;
  dom.glbAnimControls.classList.toggle('hidden', !active || glb.scene.animations.length === 0);
  if (!active || glb.scene.animations.length === 0) return;

  if (dom.glbClipSelect) {
    dom.glbClipSelect.innerHTML = '';
    for (const anim of glb.scene.animations) {
      const opt = document.createElement('option');
      opt.value = String(anim.id);
      opt.textContent = `${anim.name} (${anim.duration.toFixed(1)}s)`;
      dom.glbClipSelect.appendChild(opt);
    }
    dom.glbClipSelect.value = String(state.glbClipIdx ?? 0);
  }
  if (dom.glbAnimToggleBtn) {
    dom.glbAnimToggleBtn.textContent = state.glbAnimPlaying ? 'Pause Anim' : 'Play Anim';
    dom.glbAnimToggleBtn.classList.toggle('btn-accent', Boolean(state.glbAnimPlaying));
  }
}

let pending3dPresetId = null;

async function refresh3dLibraryUi() {
  if (!dom.library3dList) return;
  const items = await listLibrary3dModels();
  if (dom.library3dCountBadge) {
    dom.library3dCountBadge.textContent = `${items.length} Saved`;
  }

  // Keep saved 3D models accessible directly inside the Active Target dropdown
  let libGroup = dom.targetSelect.querySelector('optgroup[data-lib3d="1"]');
  if (items.length > 0) {
    if (!libGroup) {
      libGroup = document.createElement('optgroup');
      libGroup.dataset.lib3d = '1';
      libGroup.label = 'Saved 3D Library (.GLB / .OBJ)';
      dom.targetSelect.appendChild(libGroup);
    }
    libGroup.innerHTML = '';
    for (const item of items) {
      const opt = document.createElement('option');
      opt.value = `lib:${item.id}`;
      opt.textContent = `[3D Lib] ${item.name}`;
      libGroup.appendChild(opt);
    }
  } else if (libGroup) {
    libGroup.remove();
  }

  dom.library3dList.innerHTML = '';
  if (items.length === 0) {
    const hint = document.createElement('div');
    hint.className = 'mono-hint';
    hint.textContent = 'Uploaded .OBJ and .GLB models are automatically saved here until you delete them.';
    dom.library3dList.appendChild(hint);
    return;
  }

  for (const item of items) {
    const isActive =
      state.activeLibrary3dId === item.id &&
      (state.targetId === '__uploaded_glb__' || state.targetId === '__uploaded_obj__');
    const row = document.createElement('div');
    row.className = 'user-preset-row';

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = `btn ${isActive ? 'btn-accent' : 'btn-secondary'}`;
    loadBtn.style.flex = '1';
    loadBtn.style.textAlign = 'left';
    const clipsText = item.clipCount > 0 ? ` · ${item.clipCount}c` : '';
    loadBtn.innerHTML = `${item.name} <span class="library-3d-meta">(${item.vertCount}v${clipsText} · ${item.kind.toUpperCase()})</span>`;
    loadBtn.addEventListener('click', async () => {
      const loaded = await loadLibrary3dModel(item.id);
      if (!loaded?.file) {
        logConsoleEntry('error', '3D Library', `Saved 3D file "${item.name}" could not be read from IndexedDB.`);
        showBanner(`Missing 3D library blob: ${item.name}`, 3600);
        return;
      }
      state.activeLibrary3dId = item.id;
      await handleObjFile(loaded.file, { skipLibrarySave: true });
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-secondary btn-xs';
    delBtn.textContent = 'Del';
    delBtn.title = 'Remove permanently from 3D Library';
    delBtn.addEventListener('click', async () => {
      const ok = await requestPresetConfirm({
        title: 'Delete 3D Model From Library',
        message: `Remove "${item.name}" from your saved 3D Library?`,
        okLabel: 'Delete',
        danger: true
      });
      if (!ok) return;
      await deleteLibrary3dModel(item.id);
      if (state.activeLibrary3dId === item.id) state.activeLibrary3dId = null;
      await refresh3dLibraryUi();
      showBanner(`Removed from 3D Library: ${item.name}`);
    });

    row.appendChild(loadBtn);
    row.appendChild(delBtn);
    dom.library3dList.appendChild(row);
  }
}

async function handleObjFile(file, { silent = false, skipPersist = false, skipLibrarySave = false, preserveCurrentSettings = false } = {}) {
  if (!file) return;
  const name = file.name || 'model';
  logConsoleEntry('info', '3D Load', `Parsing "${name}" (${Math.round((file.size || 0) / 1024)} KB)...`);
  if (/\.(glb|gltf)$/i.test(name)) {
    try {
      const data = /\.gltf$/i.test(name) ? await file.text() : await file.arrayBuffer();
      const scene = await parseGlbSceneAsync(data);
      state.uploadedGlb = { scene, name };
      state.uploaded3dFile = file;
      if (!skipPersist) await savePersistedMedia('active_3d_file', file);
      if (!skipLibrarySave) {
        const savedMeta = await saveLibrary3dModel({
          file,
          name,
          kind: 'glb',
          vertCount: scene.verticesCount,
          edgeCount: scene.edges.length,
          clipCount: scene.animations.length
        });
        if (savedMeta) state.activeLibrary3dId = savedMeta.id;
      }
      if (!preserveCurrentSettings) {
        state.glbClipIdx = 0;
        state.glbAnimPlaying = true;
        glbAnimPhaseSec = 0;
      }
      if (!dom.targetSelect.querySelector('option[value="__uploaded_glb__"]')) {
        const opt = document.createElement('option');
        opt.value = '__uploaded_glb__';
        opt.textContent = `Custom 3D .GLB: ${name}`;
        dom.targetSelect.prepend(opt);
      } else {
        dom.targetSelect.querySelector('option[value="__uploaded_glb__"]').textContent = `Custom 3D .GLB: ${name}`;
      }
      state.targetId = '__uploaded_glb__';
      dom.targetSelect.value = '__uploaded_glb__';
      const animNote = scene.animations.length > 0 ? ` · ${scene.animations.length} clip(s)` : ' · static mesh';
      dom.uploadedImageBadge.textContent = `3D GLB: ${name} (${scene.verticesCount}v / ${scene.edges.length}e${animNote})`;
      logConsoleEntry('info', 'GLB Ready', `${name}: ${scene.verticesCount} vertices, ${scene.edges.length} edges${animNote}`);
      syncGlbAnimationControls();
      rebuildTargetGeometry();
      redrawGraticule();
      await refresh3dLibraryUi();

      // If user clicked a saved 3D preset earlier that was missing its GLB binary, bind & persist it automatically!
      if (pending3dPresetId && !skipPersist) {
        const targetPreset = presetStore.getById(pending3dPresetId);
        pending3dPresetId = null;
        if (targetPreset && !targetPreset.factory) {
          const mediaKey = `preset_3d_${targetPreset.id}`;
          await savePersistedMedia(mediaKey, file);
          targetPreset.settings.uploaded3dMeta = { mediaKey, fileName: name, targetId: '__uploaded_glb__' };
          targetPreset.settings.targetId = '__uploaded_glb__';
          presetStore.persist();
          saveDesktopConfig();
          renderUserPresetList();
          if (!silent) showBanner(`Attached "${name}" to preset "${targetPreset.name}" ✓`, 4000);
          return;
        }
      }
      if (!silent) showBanner(`GLB Mapped & Saved to Library: ${name}${animNote}`);
    } catch (err) {
      const msg = err?.message || '3D .GLB parse failed';
      logConsoleEntry('error', 'GLB Load', msg, err);
      showBanner(msg, 4800);
    }
    return;
  }
  try {
    const text = await file.text();
    const mesh = parseObjText(text);
    state.uploadedObj = { mesh, name };
    state.uploaded3dFile = file;
    if (!skipPersist) await savePersistedMedia('active_3d_file', file);
    if (!skipLibrarySave) {
      const savedMeta = await saveLibrary3dModel({
        file,
        name,
        kind: 'obj',
        vertCount: mesh.vertices.length,
        edgeCount: mesh.edges.length,
        clipCount: 0
      });
      if (savedMeta) state.activeLibrary3dId = savedMeta.id;
    }
    if (!dom.targetSelect.querySelector('option[value="__uploaded_obj__"]')) {
      const opt = document.createElement('option');
      opt.value = '__uploaded_obj__';
      opt.textContent = `Custom 3D .OBJ: ${state.uploadedObj.name}`;
      dom.targetSelect.prepend(opt);
    } else {
      dom.targetSelect.querySelector('option[value="__uploaded_obj__"]').textContent = `Custom 3D .OBJ: ${state.uploadedObj.name}`;
    }
    state.targetId = '__uploaded_obj__';
    dom.targetSelect.value = '__uploaded_obj__';
    dom.uploadedImageBadge.textContent = `3D OBJ: ${state.uploadedObj.name} (${mesh.vertices.length}v / ${mesh.edges.length}e)`;
    logConsoleEntry('info', 'OBJ Ready', `${name}: ${mesh.vertices.length} vertices, ${mesh.edges.length} edges`);
    syncGlbAnimationControls();
    rebuildTargetGeometry();
    redrawGraticule();
    await refresh3dLibraryUi();

    if (pending3dPresetId && !skipPersist) {
      const targetPreset = presetStore.getById(pending3dPresetId);
      pending3dPresetId = null;
      if (targetPreset && !targetPreset.factory) {
        const mediaKey = `preset_3d_${targetPreset.id}`;
        await savePersistedMedia(mediaKey, file);
        targetPreset.settings.uploaded3dMeta = { mediaKey, fileName: name, targetId: '__uploaded_obj__' };
        targetPreset.settings.targetId = '__uploaded_obj__';
        presetStore.persist();
        saveDesktopConfig();
        renderUserPresetList();
        if (!silent) showBanner(`Attached "${name}" to preset "${targetPreset.name}" ✓`, 4000);
        return;
      }
    }
    if (!silent) showBanner(`OBJ Mapped & Saved to Library: ${state.uploadedObj.name}`);
  } catch (err) {
    const msg = err?.message || '3D .OBJ parse failed';
    logConsoleEntry('error', 'OBJ Load', msg, err);
    showBanner(msg, 4500);
  }
}

async function handleAudioFile(file) {
  if (!file) return;
  await savePersistedAudioFile(file);
  await switchAudioSource('file', { file, autoplay: true });
}

async function populateAudioDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    const inputs = devs.filter((d) => d.kind === 'audioinput');
    dom.audioDeviceSelect.innerHTML = '';
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = 'Default Audio Input';
    dom.audioDeviceSelect.appendChild(defOpt);
    for (const dev of inputs) {
      const opt = document.createElement('option');
      opt.value = dev.deviceId;
      opt.textContent = dev.label || `Audio Input ${dom.audioDeviceSelect.length}`;
      dom.audioDeviceSelect.appendChild(opt);
    }
  } catch {
    // Ignore permission-restricted enumeration
  }
}

async function switchAudioSource(sourceType, opts = {}) {
  state.audioSource = sourceType;
  for (const btn of dom.audioSourceButtons) {
    btn.classList.toggle('active', btn.dataset.audioSource === sourceType);
  }
  dom.synthControls.classList.remove('hidden');
  dom.audioFileControls.classList.toggle('hidden', sourceType !== 'file');
  dom.audioMicControls.classList.toggle('hidden', sourceType !== 'mic');
  dom.audioSystemControls?.classList.toggle('hidden', sourceType !== 'system');

  if (sourceType === 'mic') {
    await populateAudioDevices();
  }

  const ok = await audioEngine.start(sourceType, opts);
  if (!ok && audioEngine.error) {
    if (sourceType === 'system') logConsoleEntry('warn', 'System Audio', audioEngine.error);
    showBanner(audioEngine.error, 4200);
    // Revert pills cleanly to active engine source
    state.audioSource = audioEngine.sourceType;
    for (const btn of dom.audioSourceButtons) {
      btn.classList.toggle('active', btn.dataset.audioSource === state.audioSource);
    }
    dom.synthControls.classList.remove('hidden');
    dom.audioFileControls.classList.toggle('hidden', state.audioSource !== 'file');
    dom.audioMicControls.classList.toggle('hidden', state.audioSource !== 'mic');
    dom.audioSystemControls?.classList.toggle('hidden', state.audioSource !== 'system');
  } else if (sourceType === 'file') {
    dom.audioFileName.textContent = audioEngine.fileName || 'Audio File Ready';
    showBanner(audioEngine.error || `Audio Track Patched: ${audioEngine.fileName}`, 3200);
  } else if (sourceType === 'system') {
    const label = audioEngine.systemTrackLabel || 'Windows / Tab Audio';
    if (dom.systemAudioStatus) dom.systemAudioStatus.textContent = `LIVE: ${label}`;
    showBanner(`System Audio Live: ${label}`, 3000);
  } else {
    showBanner(`Audio Patched: ${sourceType.toUpperCase()}`);
  }
  syncAudioEngineFromState(state);
  redrawGraticule();
}

// =========================================================================
// Parameter Modulation + Face/Body Real-Time Movement Sliders
// =========================================================================

const sliderBounds = {};
const sliderMetaMap = new Map(); // paramKey -> { paramKey, label, sliderId, outId, rowEl, badgeEl, fmt }
const channelDomMap = new Map(); // channelId -> { rowEl, sliderEl, valEl, badgeEl, ch }
let activeChannelCategory = 'all';
let contextTarget = null; // { mode: 'assign-channel-to-param'|'assign-param-to-channel', paramKey, channelId }

function buildSliderMetadata() {
  for (const [sliderId, outId, key, fmt, needsRebuild, needsGrid] of sliderSpecs) {
    const el = document.getElementById(sliderId);
    const out = document.getElementById(outId);
    if (!el) continue;
    const min = Number(el.min || 0);
    const max = Number(el.max || 1);
    const step = Number(el.step || 0.01);
    const integer = Number.isInteger(min) && Number.isInteger(max) && Number.isInteger(step);
    const bounds = { min, max, integer };
    sliderBounds[key] = bounds;

    const rowEl = el.closest('.slider-row');
    const tabName = rowEl?.closest('.tab-pane')?.dataset.pane || '';
    const headEl = rowEl?.querySelector('.slider-head') || null;
    const headSpan = headEl?.querySelector('span') || null;
    const label = headSpan ? headSpan.textContent.trim() : key;
    let badgeEl = rowEl?.querySelector('.mod-badge') || null;
    if (!badgeEl && headSpan) {
      badgeEl = document.createElement('span');
      badgeEl.className = 'mod-badge hidden';
      badgeEl.title = 'Click to turn automation ON/OFF · Right-click slider to edit';
      badgeEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const link = modulator.getLink(key);
        if (!link) return;
        const nextOn = link.enabled === false;
        modulator.setLinkEnabled(key, nextOn);
        refreshModulationBadges();
        showBanner(`${label} automation ${nextOn ? 'ON' : 'PAUSED'}`);
      });
      headSpan.appendChild(badgeEl);
    }

    // Far-right 4-decimal editable Set Value box + Left Modified Live Value readout
    let numEl = null;
    if (headEl && out) {
      let valGroup = headEl.querySelector('.slider-val-group');
      if (!valGroup) {
        valGroup = document.createElement('div');
        valGroup.className = 'slider-val-group';
        out.classList.add('slider-mod-val', 'hidden');
        out.title = 'Live modulated value while Face/Body automation is ON';
        numEl = document.createElement('input');
        numEl.type = 'text';
        numEl.inputMode = 'decimal';
        numEl.className = 'param-num-input';
        numEl.ariaLabel = `${label} Set Value`;
        numEl.title = 'Type exact value (up to 4 decimals), or highlight a digit and press ↑/↓ · Double-click to reset default';
        numEl.value = formatParamBoxValue(state[key], bounds);

        const commitNumValue = (rawNum, { reformatBox = false } = {}) => {
          const clean = clampParamDecimals(rawNum, bounds);
          if (clean === null) return;
          state[key] = clean;
          setSliderDomPrecision(el, clean, bounds);
          if (reformatBox) numEl.value = formatParamBoxValue(clean, bounds);
          if (!modulator.getLink(key) || modulator.getLink(key)?.enabled === false) {
            out.textContent = fmt(clean);
          }
          syncAudioEngineFromState(state);
          if (needsRebuild) rebuildTargetGeometry();
          if (needsGrid) redrawGraticule();
        };

        numEl.addEventListener('input', () => {
          const txt = numEl.value.trim();
          if (txt === '' || txt === '-' || txt === '.' || txt === '-.') return;
          if (/^-?\d*(\.\d{0,4})?$/.test(txt)) {
            commitNumValue(txt, { reformatBox: false });
          }
        });
        numEl.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const res = stepNumericInputText(
              numEl.value,
              numEl.selectionStart ?? numEl.value.length,
              numEl.selectionEnd ?? numEl.value.length,
              e.key === 'ArrowUp' ? +1 : -1,
              { ...bounds, shift: e.shiftKey, fallbackStep: Math.min(0.01, step || 0.01) }
            );
            if (!res) return;
            numEl.value = res.text;
            numEl.setSelectionRange(res.selStart, res.selEnd);
            commitNumValue(res.value, { reformatBox: false });
          } else if (e.key === 'Enter') {
            commitNumValue(numEl.value, { reformatBox: true });
            recordUndoStep(`${label}`);
            numEl.blur();
          }
        });
        numEl.addEventListener('blur', () => {
          const parsed = clampParamDecimals(numEl.value, bounds);
          if (parsed === null) {
            numEl.value = formatParamBoxValue(state[key], bounds);
          } else {
            commitNumValue(parsed, { reformatBox: true });
            recordUndoStep(`${label}`);
          }
        });
        numEl.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          const defVal = DEFAULT_STATE[key] !== undefined ? DEFAULT_STATE[key] : Number(el.defaultValue || el.min || 0);
          commitNumValue(defVal, { reformatBox: true });
          recordUndoStep(`Reset ${label}`);
          showBanner(`Reset ${label} → ${formatParamBoxValue(defVal, bounds)}`);
        });

        valGroup.appendChild(out);
        valGroup.appendChild(numEl);
        headEl.appendChild(valGroup);
      }
    }

    // Compact DAW-style inline modulation impact, sensitivity & smooth controls directly inside each parameter card
    let modStripEl = null;
    let impactSliderEl = null;
    let impactValEl = null;
    let sensSliderEl = null;
    let sensValEl = null;
    let smoothSliderEl = null;
    let smoothValEl = null;
    let modToggleBtn = null;
    if (rowEl) {
      modStripEl = document.createElement('div');
      modStripEl.className = 'param-mod-controls hidden';

      const createModDial = ({ labelText, title, min, max, sliderStep, defaultVal, minDecimals = 2, readVal, writeVal, ariaLabel }) => {
        const dial = document.createElement('label');
        dial.className = 'param-mod-dial';
        dial.title = `${title} (4 decimals; type or highlight digit + ↑/↓; double-click to reset)`;
        const lbl = document.createElement('span');
        lbl.textContent = labelText;
        const rangeEl = document.createElement('input');
        rangeEl.type = 'range';
        rangeEl.min = String(min);
        rangeEl.max = String(max);
        rangeEl.step = String(sliderStep);
        rangeEl.value = String(defaultVal);
        rangeEl.ariaLabel = ariaLabel;

        const numBox = document.createElement('input');
        numBox.type = 'text';
        numBox.inputMode = 'decimal';
        numBox.className = 'param-mod-num param-num-input';
        numBox.ariaLabel = `${ariaLabel} Exact`;
        numBox.value = formatParamBoxValue(defaultVal, { minDecimals });

        const commitDialVal = (rawVal, { reformatBox = false } = {}) => {
          const cfg = modulator.getLink(key);
          if (!cfg) return;
          const clean = clampParamDecimals(rawVal, { min, max, integer: false });
          if (clean === null) return;
          writeVal(cfg, clean);
          setSliderDomPrecision(rangeEl, clean, { integer: false });
          if (reformatBox) numBox.value = formatParamBoxValue(clean, { minDecimals });
          modulator.persist();
          refreshModulationBadges();
        };

        rangeEl.addEventListener('input', () => {
          const cfg = modulator.getLink(key);
          if (!cfg) return;
          const v = Number(rangeEl.value);
          writeVal(cfg, v);
          if (document.activeElement !== numBox) numBox.value = formatParamBoxValue(v, { minDecimals });
          modulator.persist();
          refreshModulationBadges();
        });
        rangeEl.addEventListener('dblclick', () => {
          commitDialVal(defaultVal, { reformatBox: true });
          recordUndoStep(`Reset ${label} ${labelText}`);
        });
        numBox.addEventListener('input', () => {
          const txt = numBox.value.trim();
          if (txt === '' || txt === '-' || txt === '.' || txt === '-.') return;
          if (/^-?\d*(\.\d{0,4})?$/.test(txt)) commitDialVal(txt, { reformatBox: false });
        });
        numBox.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const res = stepNumericInputText(
              numBox.value,
              numBox.selectionStart ?? numBox.value.length,
              numBox.selectionEnd ?? numBox.value.length,
              e.key === 'ArrowUp' ? +1 : -1,
              { min, max, integer: false, shift: e.shiftKey, fallbackStep: Math.min(0.01, sliderStep || 0.01) }
            );
            if (!res) return;
            numBox.value = res.text;
            numBox.setSelectionRange(res.selStart, res.selEnd);
            commitDialVal(res.value, { reformatBox: false });
          } else if (e.key === 'Enter') {
            commitDialVal(numBox.value, { reformatBox: true });
            recordUndoStep(`${label} ${labelText}`);
            numBox.blur();
          }
        });
        numBox.addEventListener('blur', () => {
          const cfg = modulator.getLink(key);
          const parsed = clampParamDecimals(numBox.value, { min, max, integer: false });
          if (parsed === null) {
            numBox.value = formatParamBoxValue(cfg ? readVal(cfg) : defaultVal, { minDecimals });
          } else {
            commitDialVal(parsed, { reformatBox: true });
            recordUndoStep(`${label} ${labelText}`);
          }
        });
        numBox.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          commitDialVal(defaultVal, { reformatBox: true });
          recordUndoStep(`Reset ${label} ${labelText}`);
        });

        dial.appendChild(lbl);
        dial.appendChild(rangeEl);
        dial.appendChild(numBox);
        return { dial, rangeEl, numEl: numBox };
      };

      const impCtl = createModDial({
        labelText: 'Imp',
        title: 'Impact on this parameter (drag small e.g. 0.10 for subtle movement)',
        min: -1.5,
        max: 1.5,
        sliderStep: 0.01,
        defaultVal: 0.75,
        readVal: (c) => c.amount ?? 0.75,
        writeVal: (c, v) => {
          c.amount = v;
        },
        ariaLabel: `${label} Impact`
      });
      impactSliderEl = impCtl.rangeEl;
      impactValEl = impCtl.numEl;

      const sensCtl = createModDial({
        labelText: 'Sens',
        title: 'Motion Sensitivity (<1 = fine control over huge motions; >1 = fast micro-trigger)',
        min: 0.1,
        max: 4.0,
        sliderStep: 0.01,
        defaultVal: 1.0,
        readVal: (c) => c.sensitivity ?? 1.0,
        writeVal: (c, v) => {
          c.sensitivity = v;
        },
        ariaLabel: `${label} Sensitivity`
      });
      sensSliderEl = sensCtl.rangeEl;
      sensValEl = sensCtl.numEl;

      const smoothCtl = createModDial({
        labelText: 'Smth',
        title: 'Signal Noise Smoothing (0 = instant raw; higher = smooth jitter removal)',
        min: 0,
        max: 0.95,
        sliderStep: 0.01,
        defaultVal: 0.25,
        readVal: (c) => c.smooth ?? 0.25,
        writeVal: (c, v) => {
          c.smooth = v;
        },
        ariaLabel: `${label} Smoothing`
      });
      smoothSliderEl = smoothCtl.rangeEl;
      smoothValEl = smoothCtl.numEl;

      modToggleBtn = document.createElement('button');
      modToggleBtn.type = 'button';
      modToggleBtn.className = 'btn btn-xs btn-accent';
      modToggleBtn.textContent = 'ON';
      modToggleBtn.title = 'Turn modulation ON or OFF temporarily';
      modToggleBtn.addEventListener('click', () => {
        const cfg = modulator.getLink(key);
        if (!cfg) return;
        modulator.setLinkEnabled(key, cfg.enabled === false);
        refreshModulationBadges();
        recordUndoStep(`Toggle ${label} Link`);
      });

      modStripEl.appendChild(impCtl.dial);
      modStripEl.appendChild(sensCtl.dial);
      modStripEl.appendChild(smoothCtl.dial);
      modStripEl.appendChild(modToggleBtn);
      rowEl.appendChild(modStripEl);
      applyZeroTicks(document);
    }

    sliderMetaMap.set(key, {
      paramKey: key,
      label,
      tabName,
      sliderId,
      outId,
      rowEl,
      badgeEl,
      modStripEl,
      impactSliderEl,
      impactValEl,
      sensSliderEl,
      sensValEl,
      smoothSliderEl,
      smoothValEl,
      modToggleBtn,
      numEl,
      fmt,
      el
    });

    el.addEventListener('pointerdown', () => {
      if (midi.learning) {
        midi.selectPendingParam(key, label);
        showBanner(`MIDI Learn: Turn any knob/fader for "${label}"`);
      }
    });

    if (rowEl) {
      rowEl.title = 'Double-click slider to reset to default · Right-click to link to Face/Body';
      rowEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openSliderContextMenu({ mode: 'assign-channel-to-param', paramKey: key, x: e.clientX, y: e.clientY });
      });
    }
  }
}

function populateChannelFilterBar() {
  dom.channelFilterBar.innerHTML = '';
  for (const cat of TRACKING_CATEGORIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-chip ${activeChannelCategory === cat.id ? 'active' : ''}`;
    btn.textContent = cat.label;
    btn.addEventListener('click', () => {
      activeChannelCategory = cat.id;
      populateChannelFilterBar();
      filterFaceChannelRows();
    });
    dom.channelFilterBar.appendChild(btn);
  }
}

function formatTrackingSignalValue(ch, val) {
  if (ch?.bipolar) {
    const signed = (val - 0.5) * 2.0;
    return fmtSignedDec(signed, 2);
  }
  return fmtDec(val, 2);
}

const channelSectionMap = new Map(); // catId -> sectionEl

function buildFaceChannelList() {
  dom.faceChannelList.innerHTML = '';
  channelDomMap.clear();
  channelSectionMap.clear();

  const catGroups = TRACKING_CATEGORIES.filter((c) => c.id !== 'all');
  for (const cat of catGroups) {
    const channels = FACE_BODY_CHANNELS.filter((ch) => ch.category === cat.id);
    if (channels.length === 0) continue;

    const section = document.createElement('section');
    section.className = 'channel-cat-section';
    const header = document.createElement('div');
    header.className = 'channel-cat-header';
    header.textContent = `${cat.label.replace(/\s*\(\d+\)$/, '')} (${channels.length})`;
    const grid = document.createElement('div');
    grid.className = 'channel-cat-grid';
    section.appendChild(header);
    section.appendChild(grid);
    dom.faceChannelList.appendChild(section);
    channelSectionMap.set(cat.id, section);

    for (const ch of channels) {
      const neutral = ch.bipolar ? 0.5 : 0;
      const row = document.createElement('div');
      row.className = `channel-row${ch.bipolar ? ' bipolar' : ''}`;
      row.title = `${ch.description} — Double-click to reset · Right-click to assign`;

      const head = document.createElement('div');
      head.className = 'channel-head';

      const leftTitle = document.createElement('div');
      const nameSpan = document.createElement('span');
      nameSpan.className = 'channel-name';
      nameSpan.textContent = ch.label;
      const catSpan = document.createElement('span');
      catSpan.className = 'channel-cat';
      catSpan.textContent = ch.category;
      const badgeSpan = document.createElement('span');
      badgeSpan.className = 'mod-badge hidden';
      badgeSpan.title = 'Click to turn automation ON/OFF · Right-click card to assign';
      badgeSpan.addEventListener('click', (e) => {
        e.stopPropagation();
        const links = modulator.getLinksForChannel(ch.id);
        if (links.length === 0) return;
        const anyOn = links.some((l) => l.enabled !== false);
        modulator.setChannelEnabled(ch.id, !anyOn);
        refreshModulationBadges();
        showBanner(`${ch.label} automation ${!anyOn ? 'ON' : 'PAUSED'}`);
      });
      leftTitle.appendChild(nameSpan);
      leftTitle.appendChild(catSpan);
      leftTitle.appendChild(badgeSpan);

      const valOut = document.createElement('span');
      valOut.className = 'channel-val';
      valOut.textContent = formatTrackingSignalValue(ch, neutral);

      head.appendChild(leftTitle);
      head.appendChild(valOut);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '1';
      slider.step = '0.01';
      slider.value = String(neutral);
      slider.ariaLabel = ch.label;

      slider.addEventListener('input', () => {
        const val = Number(slider.value);
        valOut.textContent = formatTrackingSignalValue(ch, val);
        tracker.setManualSignal(ch.id, val);
      });
      slider.addEventListener('dblclick', () => {
        slider.value = String(neutral);
        valOut.textContent = formatTrackingSignalValue(ch, neutral);
        tracker.setManualSignal(ch.id, neutral);
        showBanner(`Reset ${ch.label} → ${formatTrackingSignalValue(ch, neutral)}`);
      });

      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openSliderContextMenu({
          mode: 'assign-param-to-channel',
          channelId: ch.id,
          x: e.clientX,
          y: e.clientY,
          targetDoc: row.ownerDocument
        });
      });

      row.appendChild(head);
      row.appendChild(slider);
      grid.appendChild(row);
      channelDomMap.set(ch.id, { rowEl: row, sliderEl: slider, valEl: valOut, badgeEl: badgeSpan, ch });
    }
  }
  applyZeroTicks(document);
}

function filterFaceChannelRows() {
  const q = (dom.channelSearchInput.value || '').trim().toLowerCase();
  const visiblePerCat = new Map();
  for (const { rowEl, ch } of channelDomMap.values()) {
    const catOk = activeChannelCategory === 'all' || ch.category === activeChannelCategory;
    const textOk =
      !q ||
      ch.label.toLowerCase().includes(q) ||
      ch.id.toLowerCase().includes(q) ||
      ch.description.toLowerCase().includes(q) ||
      ch.category.toLowerCase().includes(q);
    const vis = catOk && textOk;
    rowEl.classList.toggle('hidden', !vis);
    if (vis) visiblePerCat.set(ch.category, (visiblePerCat.get(ch.category) || 0) + 1);
  }
  for (const [catId, sectionEl] of channelSectionMap.entries()) {
    sectionEl.classList.toggle('hidden', !visiblePerCat.get(catId));
  }
}

function refreshModulationBadges() {
  // Update badges on every oscilloscope parameter slider
  for (const [paramKey, meta] of sliderMetaMap.entries()) {
    const link = modulator.getLink(paramKey);
    const isActive = Boolean(link && link.enabled !== false);
    if (meta.rowEl) {
      meta.rowEl.classList.toggle('is-linked', isActive);
      meta.rowEl.classList.toggle('is-bypassed', Boolean(link && !isActive));
    }
    if (meta.badgeEl) {
      if (link) {
        const ch = resolveTrackingChannel(link.channelId);
        meta.badgeEl.textContent = isActive ? `⚡ ${ch ? ch.label : link.channelId}` : `⏸ ${ch ? ch.label : link.channelId} (OFF)`;
        meta.badgeEl.classList.remove('hidden');
      } else {
        meta.badgeEl.textContent = '';
        meta.badgeEl.classList.add('hidden');
      }
    }
    if (meta.modStripEl) {
      meta.modStripEl.classList.toggle('hidden', !link);
      if (link) {
        const amt = Number(link.amount ?? 0.75);
        const sens = Number(link.sensitivity ?? 1.0);
        const smth = Number(link.smooth ?? 0.25);
        if (meta.impactSliderEl && Number(meta.impactSliderEl.value) !== amt) {
          setSliderDomPrecision(meta.impactSliderEl, amt, { integer: false });
        }
        if (meta.impactValEl && document.activeElement !== meta.impactValEl) {
          meta.impactValEl.value = formatParamBoxValue(amt, { minDecimals: 2 });
        }
        if (meta.sensSliderEl && Number(meta.sensSliderEl.value) !== sens) {
          setSliderDomPrecision(meta.sensSliderEl, sens, { integer: false });
        }
        if (meta.sensValEl && document.activeElement !== meta.sensValEl) {
          meta.sensValEl.value = formatParamBoxValue(sens, { minDecimals: 2 });
        }
        if (meta.smoothSliderEl && Number(meta.smoothSliderEl.value) !== smth) {
          setSliderDomPrecision(meta.smoothSliderEl, smth, { integer: false });
        }
        if (meta.smoothValEl && document.activeElement !== meta.smoothValEl) {
          meta.smoothValEl.value = formatParamBoxValue(smth, { minDecimals: 2 });
        }
        if (meta.modToggleBtn) {
          meta.modToggleBtn.textContent = isActive ? 'ON' : 'OFF';
          meta.modToggleBtn.classList.toggle('btn-accent', isActive);
          meta.modToggleBtn.classList.toggle('btn-danger-off', !isActive);
          meta.modToggleBtn.classList.remove('btn-secondary');
        }
      }
    }
    const outEl = document.getElementById(meta.outId);
    if (outEl) {
      outEl.classList.toggle('hidden', !isActive);
    }
    if (!isActive) {
      if (meta.rowEl) {
        meta.rowEl.style.removeProperty('--mod-live');
        meta.rowEl.style.removeProperty('--mod-lo');
        meta.rowEl.style.removeProperty('--mod-hi');
      }
      if (outEl && state[paramKey] !== undefined) {
        outEl.textContent = meta.fmt(state[paramKey]);
      }
    }
  }

  // Update badges on every Face & Body channel row
  for (const [channelId, entry] of channelDomMap.entries()) {
    const links = modulator.getLinksForChannel(channelId);
    const anyOn = links.some((l) => l.enabled !== false);
    entry.rowEl.classList.toggle('linked', links.length > 0 && anyOn);
    entry.rowEl.classList.toggle('linked-bypassed', links.length > 0 && !anyOn);
    if (links.length > 0) {
      const firstMeta = sliderMetaMap.get(links[0].paramKey);
      const prefix = anyOn ? '→' : '⏸ OFF';
      entry.badgeEl.textContent =
        links.length === 1
          ? `${prefix} ${firstMeta ? firstMeta.label : links[0].paramKey}`
          : `${prefix} (${links.length})`;
      entry.badgeEl.classList.remove('hidden');
    } else {
      entry.badgeEl.textContent = '';
      entry.badgeEl.classList.add('hidden');
    }
  }

  // Update Active Links Summary card in Face & Body tab
  dom.activeLinksSummary.innerHTML = '';
  saveDesktopConfig();
  const entries = Object.entries(modulator.links);
  if (entries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'mono-hint';
    empty.textContent = 'No linked parameters yet. Right-click any slider anywhere to link it.';
    dom.activeLinksSummary.appendChild(empty);
    return;
  }

  for (const [paramKey, cfg] of entries) {
    const meta = sliderMetaMap.get(paramKey);
    const ch = resolveTrackingChannel(cfg.channelId);
    const sensVal = Number(cfg.sensitivity ?? 1.0);
    const isEnabled = cfg.enabled !== false;
    const item = document.createElement('div');
    item.className = `active-link-item${isEnabled ? '' : ' is-bypassed'}`;

    const topRow = document.createElement('div');
    topRow.className = 'active-link-top';
    const text = document.createElement('span');
    text.textContent = `${ch ? ch.label : cfg.channelId} → ${meta ? meta.label : paramKey} (${fmtSignedDec(cfg.amount)} · ${fmtDec(sensVal)}x)`;

    const actions = document.createElement('div');
    actions.className = 'row-actions';
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = `btn btn-xs ${isEnabled ? 'btn-accent' : 'btn-danger-off'}`;
    toggleBtn.textContent = isEnabled ? 'ON' : 'OFF';
    toggleBtn.title = 'Turn automation ON or OFF temporarily without unlinking';
    toggleBtn.addEventListener('click', () => {
      modulator.setLinkEnabled(paramKey, !isEnabled);
      refreshModulationBadges();
      recordUndoStep(`Toggle ${meta ? meta.label : paramKey} Link`);
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn btn-secondary btn-xs';
    del.textContent = 'Unlink';
    del.addEventListener('click', () => {
      modulator.clearLink(paramKey);
      refreshModulationBadges();
      recordUndoStep(`Unlink ${meta ? meta.label : paramKey}`);
    });
    actions.appendChild(toggleBtn);
    actions.appendChild(del);
    topRow.appendChild(text);
    topRow.appendChild(actions);

    item.appendChild(topRow);
    dom.activeLinksSummary.appendChild(item);
  }
}

let contextJumpTarget = null;

function updateContextJumpButton() {
  if (!dom.ctxJumpTabBtn || !contextTarget) return;
  const val = dom.ctxTargetSelect.value;
  contextJumpTarget = null;
  if (!val) {
    dom.ctxJumpTabBtn.classList.add('hidden');
    return;
  }

  if (contextTarget.mode === 'assign-channel-to-param') {
    const chLinks = modulator.getLinksForChannel(val);
    const chEntry = channelDomMap.get(val);
    if (chLinks.length > 0 && chEntry) {
      contextJumpTarget = { tab: 'face', el: chEntry.rowEl, label: 'Face/Body' };
      dom.ctxJumpTabBtn.textContent = 'Go to Face/Body Slider →';
      dom.ctxJumpTabBtn.classList.remove('hidden');
      return;
    }
  } else {
    const meta = sliderMetaMap.get(val);
    const link = modulator.getLink(val);
    if (link && meta && meta.tabName) {
      const cap = meta.tabName.charAt(0).toUpperCase() + meta.tabName.slice(1);
      contextJumpTarget = { tab: meta.tabName, el: meta.rowEl, label: cap };
      dom.ctxJumpTabBtn.textContent = `Go to ${cap} Tab (${meta.label}) →`;
      dom.ctxJumpTabBtn.classList.remove('hidden');
      return;
    }
  }
  dom.ctxJumpTabBtn.classList.add('hidden');
}

function populateContextTargetOptions() {
  if (!contextTarget) return;
  const q = (dom.ctxSearchInput.value || '').trim().toLowerCase();
  dom.ctxTargetSelect.innerHTML = '';

  if (contextTarget.mode === 'assign-channel-to-param') {
    const existing = modulator.getLink(contextTarget.paramKey);
    for (const ch of FACE_BODY_CHANNELS) {
      if (q && !ch.label.toLowerCase().includes(q) && !ch.id.toLowerCase().includes(q) && !ch.category.toLowerCase().includes(q)) {
        continue;
      }
      const chLinks = modulator.getLinksForChannel(ch.id);
      const opt = document.createElement('option');
      opt.value = ch.id;
      const suffix = chLinks.length > 0 ? ` ★ [${chLinks.length} linked]` : '';
      opt.textContent = `[${ch.category.toUpperCase()}] ${ch.label}${suffix}`;
      if (chLinks.length > 0) opt.className = 'is-assigned-opt';
      if (existing && existing.channelId === ch.id) opt.selected = true;
      dom.ctxTargetSelect.appendChild(opt);
    }
  } else {
    const existingLinks = modulator.getLinksForChannel(contextTarget.channelId);
    for (const meta of sliderMetaMap.values()) {
      if (q && !meta.label.toLowerCase().includes(q) && !meta.paramKey.toLowerCase().includes(q)) {
        continue;
      }
      const link = modulator.getLink(meta.paramKey);
      const opt = document.createElement('option');
      opt.value = meta.paramKey;
      const driver = link ? resolveTrackingChannel(link.channelId) : null;
      const tabTag = meta.tabName ? `[${meta.tabName.toUpperCase()}] ` : '';
      opt.textContent = link ? `${tabTag}${meta.label} ⚡ (${driver ? driver.label : link.channelId})` : `${tabTag}${meta.label}`;
      if (link) opt.className = 'is-assigned-opt';
      if (existingLinks.some((l) => l.paramKey === meta.paramKey)) opt.selected = true;
      dom.ctxTargetSelect.appendChild(opt);
    }
  }
  updateContextJumpButton();
  if (!dom.sliderContextMenu.classList.contains('hidden')) {
    const r = dom.sliderContextMenu.getBoundingClientRect();
    clampPopupPosition(dom.sliderContextMenu, r.left, r.top, dom.sliderContextMenu.ownerDocument.defaultView || window);
  }
}

let detachedCamWin = null;
let detachedCamVideo = null;
let detachedCamOverlay = null;
let detachedCamOverlayCtx = null;
let detachedSlidersWin = null;
let floatingCamFallback = null;
let floatingSlidersFallback = null;

function clampPopupPosition(el, desiredX, desiredY, hostWin = window) {
  if (!el || !hostWin) return;
  const rect = el.getBoundingClientRect();
  const w = Math.max(180, rect.width || el.offsetWidth || 288);
  const h = Math.max(120, rect.height || el.offsetHeight || 480);
  const maxL = Math.max(8, hostWin.innerWidth - w - 8);
  const maxT = Math.max(8, hostWin.innerHeight - h - 8);
  const left = Math.max(8, Math.min(maxL, desiredX));
  const top = Math.max(8, Math.min(maxT, desiredY));
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
  el.style.right = 'auto';
  el.style.bottom = 'auto';
}

function openSliderContextMenu({ mode, paramKey = '', channelId = '', x = 120, y = 120, targetDoc = document }) {
  contextTarget = { mode, paramKey, channelId };
  dom.ctxSearchInput.value = '';

  if (mode === 'assign-channel-to-param') {
    const meta = sliderMetaMap.get(paramKey);
    const existing = modulator.getLink(paramKey);
    dom.ctxMenuTitle.textContent = `Link Slider: ${meta ? meta.label : paramKey}`;
    dom.ctxMenuSubtitle.textContent = 'Choose a Head, Body, or Facial movement driver:';
    dom.ctxDepthSlider.value = String(existing ? existing.amount : 0.75);
    if (dom.ctxSensitivitySlider) dom.ctxSensitivitySlider.value = String(existing?.sensitivity ?? 1.0);
    if (dom.ctxSmoothSlider) dom.ctxSmoothSlider.value = String(existing?.smooth ?? 0.25);
    dom.ctxInvertToggle.checked = Boolean(existing?.invert);
    dom.ctxUnlinkBtn.classList.toggle('hidden', !existing);
  } else {
    const ch = resolveTrackingChannel(channelId);
    const existing = modulator.getLinksForChannel(channelId)[0] || null;
    dom.ctxMenuTitle.textContent = `Assign Movement: ${ch ? ch.label : channelId}`;
    dom.ctxMenuSubtitle.textContent = 'Choose the Oscilloscope parameter to drive:';
    dom.ctxDepthSlider.value = String(existing ? existing.amount : 0.75);
    if (dom.ctxSensitivitySlider) dom.ctxSensitivitySlider.value = String(existing?.sensitivity ?? 1.0);
    if (dom.ctxSmoothSlider) dom.ctxSmoothSlider.value = String(existing?.smooth ?? 0.25);
    dom.ctxInvertToggle.checked = Boolean(existing?.invert);
    dom.ctxUnlinkBtn.classList.toggle('hidden', !existing);
  }
  const dVal = Number(dom.ctxDepthSlider.value);
  dom.ctxDepthVal.textContent = fmtSignedDec(dVal);
  if (dom.ctxSensitivitySlider && dom.ctxSensitivityVal) {
    dom.ctxSensitivityVal.textContent = `${fmtDec(dom.ctxSensitivitySlider.value)}x`;
  }
  if (dom.ctxSmoothSlider && dom.ctxSmoothVal) {
    dom.ctxSmoothVal.textContent = fmtPctDec(dom.ctxSmoothSlider.value);
  }

  populateContextTargetOptions();

  const hostDoc = targetDoc && targetDoc.body ? targetDoc : document;
  if (dom.sliderContextMenu.ownerDocument !== hostDoc) {
    hostDoc.adoptNode(dom.sliderContextMenu);
    hostDoc.body.appendChild(dom.sliderContextMenu);
  }
  const hostWin = hostDoc.defaultView || window;
  dom.sliderContextMenu.classList.remove('hidden');
  clampPopupPosition(dom.sliderContextMenu, x, y, hostWin);
  dom.ctxSearchInput.focus({ preventScroll: true });
  hostWin.requestAnimationFrame(() => {
    if (!dom.sliderContextMenu.classList.contains('hidden')) {
      clampPopupPosition(dom.sliderContextMenu, x, y, hostWin);
    }
  });
}

function closeSliderContextMenu() {
  dom.sliderContextMenu.classList.add('hidden');
  if (dom.sliderContextMenu.ownerDocument !== document) {
    document.adoptNode(dom.sliderContextMenu);
    document.body.appendChild(dom.sliderContextMenu);
  }
  contextTarget = null;
}

const FACE_CAM_PREF_KEY = 'oscilloscope_face_cam_id_v1';

async function populateFaceCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    const rawCams = devs.filter((d) => d.kind === 'videoinput');
    const isVirtual = (d) => /snap camera|obs virtual|manycam|youcam|virtual/i.test(d.label || '');
    const cams = [...rawCams.filter((d) => !isVirtual(d)), ...rawCams.filter((d) => isVirtual(d))];
    let savedId = '';
    try {
      savedId = window.localStorage?.getItem(FACE_CAM_PREF_KEY) || '';
    } catch {}
    const prev = dom.faceCamSelect.value || savedId;
    dom.faceCamSelect.innerHTML = '';
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = 'Auto (Physical Webcam First)';
    dom.faceCamSelect.appendChild(defOpt);
    for (const c of cams) {
      const opt = document.createElement('option');
      opt.value = c.deviceId;
      opt.textContent = c.label || `Camera ${dom.faceCamSelect.length}`;
      dom.faceCamSelect.appendChild(opt);
    }
    if (prev && Array.from(dom.faceCamSelect.options).some((o) => o.value === prev)) {
      dom.faceCamSelect.value = prev;
    }
  } catch {
    // Ignore permission error
  }
}

function paintLandmarksOnOverlay(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  if (!tracker.cameraRunning) return;

  if (tracker.latestFaceLandmarks) {
    ctx.fillStyle = '#20f28b';
    for (let i = 0; i < tracker.latestFaceLandmarks.length; i += 4) {
      const lm = tracker.latestFaceLandmarks[i];
      ctx.fillRect(lm.x * w - 1, lm.y * h - 1, 2, 2);
    }
  }
  if (tracker.latestPoseLandmarks) {
    ctx.fillStyle = '#00d9ff';
    for (const idx of [11, 12, 13, 14, 15, 16, 23, 24]) {
      const lm = tracker.latestPoseLandmarks[idx];
      if (lm && (lm.visibility ?? 1) > 0.35) {
        ctx.beginPath();
        ctx.arc(lm.x * w, lm.y * h, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawFaceCamPreviewOverlay() {
  paintLandmarksOnOverlay(faceOverlayCtx, dom.faceCamOverlay.width, dom.faceCamOverlay.height);
  if (detachedCamWin && !detachedCamWin.closed && detachedCamOverlay && detachedCamOverlayCtx) {
    paintLandmarksOnOverlay(detachedCamOverlayCtx, detachedCamOverlay.width, detachedCamOverlay.height);
  }
}

function randomizeGnarly() {
  const rand = (min, max) => min + Math.random() * (max - min);
  const modes = RENDER_MODES.map((m) => m.id);
  const traces = TRACE_MODES.map((m) => m.id);
  const phosphors = PHOSPHOR_PRESETS;
  const p = phosphors[Math.floor(Math.random() * phosphors.length)];

  state.renderMode = modes[Math.floor(Math.random() * modes.length)];
  state.traceMode = traces[Math.floor(Math.random() * traces.length)];
  state.audioWarp = Number(rand(0.18, 0.85).toFixed(2));
  state.fmShred = Number(rand(0.06, 0.65).toFixed(2));
  state.bitcrush = Math.random() < 0.45 ? Number(rand(0.08, 0.52).toFixed(2)) : 0;
  state.hsyncTear = Number(rand(0.04, 0.55).toFixed(2));
  state.magnetCurl = Number(rand(-0.95, 0.95).toFixed(2));
  state.symmetryFold = [1, 1, 2, 4, 6][Math.floor(Math.random() * 5)];
  state.jitter = Number(rand(0.02, 0.22).toFixed(2));
  state.retraceGlitch = Math.random() < 0.35 ? Number(rand(0.05, 0.35).toFixed(2)) : 0;
  state.tiltX = state.renderMode === 'rutt-etra' ? Math.round(rand(12, 45)) : Math.round(rand(-25, 25));
  state.tiltY = Math.round(rand(-30, 30));
  state.rgbSplit = Number(rand(0.08, 0.72).toFixed(2));
  state.grit = Number(rand(0.12, 0.65).toFixed(2));
  state.pointSize = Number(rand(4.0, 14.0).toFixed(1));
  state.pointShape = Math.random() < 0.4 ? 'ring' : 'gaussian';
  state.persistence = Number(rand(0.55, 0.88).toFixed(2));
  state.bloomAmount = Number(rand(0.75, 1.55).toFixed(2));

  state.phosphorId = p.id;
  state.coreColor = p.coreColor;
  state.glowColor = p.glowColor;
  state.bgColor = p.bgColor;
  state.monochrome = p.id === 'silver-bw';
  state.activePresetId = '';

  attachShiftPrecisionSliders(document);
  syncAllControlsFromState();
  rebuildTargetGeometry();
  recordUndoStep('Randomize Gnarly');
  showBanner('Gnarly Distortion Patch Randomized');
}

function drawMiniXyPreview(audioSample) {
  if (!miniCtx || !audioSample) return;
  const w = dom.miniScopeCanvas.width;
  const h = dom.miniScopeCanvas.height;
  miniCtx.fillStyle = '#041009';
  miniCtx.fillRect(0, 0, w, h);

  const l = audioSample.left;
  const r = audioSample.right;
  if (!l || !r || l.length < 2) return;

  miniCtx.strokeStyle = state.glowColor || '#1aff7a';
  miniCtx.lineWidth = 1.1;
  miniCtx.beginPath();
  const stride = Math.max(1, Math.floor(l.length / 96));
  for (let i = 0; i < l.length; i += stride) {
    const px = w * 0.5 + l[i] * w * 0.42;
    const py = h * 0.5 - r[i] * h * 0.42;
    if (i === 0) miniCtx.moveTo(px, py);
    else miniCtx.lineTo(px, py);
  }
  miniCtx.stroke();
}

function evaluateSynthModWaveValues(timeSec, p = state, kickLevel = 0) {
  const twopi = Math.PI * 2;
  const ratio = resolveRatio(p.ratioId);
  const beatHz = Math.max(0.25, (Number(p.bpm) || 124) / 60);
  const phaseRad = ((Number(p.phaseDeg) || 0) * Math.PI) / 180;
  const detuneRatio = 1 + (Number(p.detune) || 0) * 0.04;

  const lfo1 = evalLfo(p.lfo1Shape || 'sine', timeSec, Number(p.lfo1Rate) || 0.8);
  const lfo2 = evalLfo(p.lfo2Shape || 'triangle', timeSec, Number(p.lfo2Rate) || 2.1);

  const lfo1Mod = (t) => (p.lfo1Target === t ? lfo1 * (Number(p.lfo1Amount) || 0) : 0);
  const lfo2Mod = (t) => (p.lfo2Target === t ? lfo2 * (Number(p.lfo2Amount) || 0) : 0);
  const dynPhase = phaseRad + (lfo1Mod('phase') + lfo2Mod('phase')) * Math.PI;
  const dynFold = Math.max(0, (Number(p.wavefold) || 0) + (lfo1Mod('wavefold') + lfo2Mod('wavefold')) * 1.2);
  const dynFm = Math.max(0, (Number(p.fmAmount) || 0) + (lfo1Mod('fmAmount') + lfo2Mod('fmAmount')) * 0.8);
  const dynRing = Math.max(0, (Number(p.ringMod) || 0) + (lfo1Mod('ringMod') + lfo2Mod('ringMod')) * 0.8);

  const px = timeSec * beatHz * ratio.rx * twopi;
  const py = timeSec * beatHz * ratio.ry * detuneRatio * twopi + dynPhase;

  const wx = evalOsc(p.waveX || 'sine', px);
  const wy = evalOsc(p.waveY || 'sine', py);
  const modSig = Math.sin(px * (1 + dynFm * 2.5) + wy * dynFm * 2.0);
  let folded = wx * (1 - Math.min(0.6, dynRing * 0.5)) + modSig * Math.min(0.6, dynRing * 0.5);
  if (dynFold > 0.02) folded = Math.sin(folded * (1 + dynFold * 2.4));
  if ((p.synthCrush || 0) > 0.04) {
    const q = Math.max(2, Math.round(16 * (1 - p.synthCrush * 0.85)));
    folded = Math.round(folded * q) / q;
  }

  return {
    lfo1: Math.max(-1, Math.min(1, lfo1)),
    lfo2: Math.max(-1, Math.min(1, lfo2)),
    wx: Math.max(-1, Math.min(1, wx)),
    wy: Math.max(-1, Math.min(1, wy)),
    folded: Math.max(-1, Math.min(1, folded)),
    beatSaw: (timeSec * beatHz) % 1,
    sh: Math.max(-1, Math.min(1, evalLfo('s&h', timeSec, beatHz))),
    kick: Math.max(0, Math.min(1, kickLevel))
  };
}

function updateWaveAndAudioSignals(trackingSignals, nowMs, p, audioLevels = {}) {
  const timeSec = nowMs * 0.001;
  const kickLevel = Math.max(0, Math.min(1, Number(audioLevels.kick) || 0));
  const wv = evaluateSynthModWaveValues(timeSec, p, kickLevel);
  const mapped = {
    modAudioBass: Math.max(0, Math.min(1, Number(audioLevels.bass) || 0)),
    modAudioMid: Math.max(0, Math.min(1, Number(audioLevels.mid) || 0)),
    modAudioHigh: Math.max(0, Math.min(1, Number(audioLevels.high) || 0)),
    modAudioVolume: Math.max(0, Math.min(1, Number(audioLevels.volume) || 0)),
    modAudioKick: wv.kick,
    modLfo1: 0.5 + 0.5 * wv.lfo1,
    modLfo2: 0.5 + 0.5 * wv.lfo2,
    modWaveX: 0.5 + 0.5 * wv.wx,
    modWaveY: 0.5 + 0.5 * wv.wy,
    modWaveFold: 0.5 + 0.5 * wv.folded,
    modBeatPulse: wv.beatSaw,
    modSampleHold: 0.5 + 0.5 * wv.sh
  };
  for (const [id, val] of Object.entries(mapped)) {
    const ov = tracker.manualOverride?.[id];
    if (!ov || nowMs > (ov.holdUntil || 0)) {
      trackingSignals[id] = val;
    }
  }
}

function drawSynthWaveVisualizer(timeSec, p = state) {
  if (!synthWaveCtx || !dom.synthWaveCanvas) return;
  const w = dom.synthWaveCanvas.width;
  const h = dom.synthWaveCanvas.height;
  const xyBoxW = 86;
  const scopeW = w - xyBoxW - 6;

  synthWaveCtx.fillStyle = '#04080c';
  synthWaveCtx.fillRect(0, 0, w, h);

  // Subtle graticule + center zero axis
  synthWaveCtx.strokeStyle = 'rgba(32, 242, 139, 0.12)';
  synthWaveCtx.lineWidth = 1;
  synthWaveCtx.beginPath();
  synthWaveCtx.moveTo(0, h * 0.5);
  synthWaveCtx.lineTo(scopeW, h * 0.5);
  synthWaveCtx.moveTo(scopeW + 3, 4);
  synthWaveCtx.lineTo(scopeW + 3, h - 4);
  for (let gx = 1; gx < 6; gx += 1) {
    const x = (scopeW / 6) * gx;
    synthWaveCtx.moveTo(x, 0);
    synthWaveCtx.lineTo(x, h);
  }
  synthWaveCtx.stroke();

  const windowSec = 1.6;
  const sampleCount = 96;
  const traces = [
    { key: 'wx', color: '#20f28b', lw: 1.5 },
    { key: 'wy', color: '#00d9ff', lw: 1.3 },
    { key: 'lfo1', color: '#ffd84d', lw: 1.3 },
    { key: 'lfo2', color: '#ff5ea8', lw: 1.2 }
  ];

  const sampled = [];
  for (let i = 0; i <= sampleCount; i += 1) {
    const u = i / sampleCount;
    const t = timeSec - (1 - u) * windowSec;
    sampled.push(evaluateSynthModWaveValues(t, p, 0));
  }

  for (const tr of traces) {
    synthWaveCtx.strokeStyle = tr.color;
    synthWaveCtx.lineWidth = tr.lw;
    synthWaveCtx.beginPath();
    for (let i = 0; i <= sampleCount; i += 1) {
      const px = (i / sampleCount) * scopeW;
      const py = h * 0.5 - sampled[i][tr.key] * (h * 0.39);
      if (i === 0) synthWaveCtx.moveTo(px, py);
      else synthWaveCtx.lineTo(px, py);
    }
    synthWaveCtx.stroke();
  }

  // Right-side live XY synth figure preview
  const cx = scopeW + 6 + xyBoxW * 0.5;
  const cy = h * 0.5;
  const rad = Math.min(xyBoxW, h) * 0.39;
  const ratio = resolveRatio(p.ratioId);
  const phaseRad = ((Number(p.phaseDeg) || 0) * Math.PI) / 180;
  const foldAmt = Number(p.wavefold) || 0;
  const fmAmt = Number(p.fmAmount) || 0;
  const ringAmt = Number(p.ringMod) || 0;

  synthWaveCtx.strokeStyle = 'rgba(32, 242, 139, 0.2)';
  synthWaveCtx.strokeRect(scopeW + 7, 3, xyBoxW - 9, h - 6);

  synthWaveCtx.strokeStyle = '#20f28b';
  synthWaveCtx.lineWidth = 1.4;
  synthWaveCtx.beginPath();
  const xyPts = 128;
  for (let i = 0; i <= xyPts; i += 1) {
    const a = (i / xyPts) * Math.PI * 2;
    let vx = evalOsc(p.waveX || 'sine', a * ratio.rx + timeSec * 1.4);
    let vy = evalOsc(p.waveY || 'sine', a * ratio.ry + phaseRad + timeSec * 1.4);
    if (fmAmt > 0.02) {
      vx = evalOsc(p.waveX || 'sine', a * ratio.rx + Math.sin(a * ratio.ry * 2.0) * fmAmt * 2.5 + timeSec * 1.4);
    }
    if (ringAmt > 0.02) {
      const car = Math.sin(a * 3.0);
      vx = vx * (1 - ringAmt * 0.5) + vx * car * ringAmt * 0.8;
      vy = vy * (1 - ringAmt * 0.5) + vy * car * ringAmt * 0.8;
    }
    if (foldAmt > 0.02) {
      vx = Math.sin(vx * (1 + foldAmt * 2.2));
      vy = Math.sin(vy * (1 + foldAmt * 2.2));
    }
    const sx = cx + vx * rad;
    const sy = cy - vy * rad;
    if (i === 0) synthWaveCtx.moveTo(sx, sy);
    else synthWaveCtx.lineTo(sx, sy);
  }
  synthWaveCtx.stroke();
}

function drawEqSpectrumVisualizer(audioSample, params = state) {
  if (!eqSpecCtx || !dom.eqSpectrumCanvas || !audioSample) return;
  const w = dom.eqSpectrumCanvas.width;
  const h = dom.eqSpectrumCanvas.height;
  const kickMeterW = 42;
  const plotW = w - kickMeterW - 6;

  eqSpecCtx.fillStyle = '#070b10';
  eqSpecCtx.fillRect(0, 0, w, h);

  const lowHz = Math.max(30, Number(params.eqLowHz) || 140);
  const highHz = Math.max(lowHz + 100, Number(params.eqHighHz) || 2400);
  const bassG = Math.max(0, Number(params.eqBassGain ?? 1.0));
  const midG = Math.max(0, Number(params.eqMidGain ?? 1.0));
  const highG = Math.max(0, Number(params.eqHighGain ?? 1.0));
  const thresh = Math.max(0, Math.min(1, Number(params.kickThreshold ?? 0.22)));

  const logMin = Math.log10(30);
  const logMax = Math.log10(12000);
  const hzToX = (hz) => Math.max(0, Math.min(plotW, ((Math.log10(Math.max(30, hz)) - logMin) / (logMax - logMin)) * plotW));

  const xLow = hzToX(lowHz);
  const xHigh = hzToX(highHz);

  // Subtle band tint backgrounds
  eqSpecCtx.fillStyle = 'rgba(32, 242, 139, 0.05)';
  eqSpecCtx.fillRect(0, 0, xLow, h);
  eqSpecCtx.fillStyle = 'rgba(0, 217, 255, 0.04)';
  eqSpecCtx.fillRect(xLow, 0, Math.max(0, xHigh - xLow), h);
  eqSpecCtx.fillStyle = 'rgba(255, 156, 42, 0.04)';
  eqSpecCtx.fillRect(xHigh, 0, Math.max(0, plotW - xHigh), h);

  // Live FFT spectrum bars colored by EQ band
  const bins = audioSample.freqBins;
  if (bins && bins.length > 4) {
    const nyquist = (audioEngine.audioCtx?.sampleRate || 48000) * 0.5;
    const barCount = 48;
    const barW = Math.max(2, plotW / barCount - 1);
    for (let bi = 0; bi < barCount; bi += 1) {
      const f0 = Math.pow(10, logMin + (bi / barCount) * (logMax - logMin));
      const f1 = Math.pow(10, logMin + ((bi + 1) / barCount) * (logMax - logMin));
      const k0 = Math.max(0, Math.min(bins.length - 1, Math.floor((f0 / nyquist) * bins.length)));
      const k1 = Math.max(k0 + 1, Math.min(bins.length, Math.ceil((f1 / nyquist) * bins.length)));
      let peak = 0;
      for (let k = k0; k < k1; k += 1) {
        if (bins[k] > peak) peak = bins[k];
      }
      const norm = Math.min(1, peak / 255);
      const barH = Math.max(2, norm * (h - 14));
      const fc = (f0 + f1) * 0.5;
      eqSpecCtx.fillStyle = fc < lowHz ? 'rgba(32, 242, 139, 0.78)' : fc < highHz ? 'rgba(0, 217, 255, 0.75)' : 'rgba(255, 156, 42, 0.75)';
      eqSpecCtx.fillRect((bi / barCount) * plotW, h - barH, barW, barH);
    }
  }

  // EQ response curve (0..3 gain range)
  eqSpecCtx.strokeStyle = 'rgba(235, 250, 245, 0.86)';
  eqSpecCtx.lineWidth = 1.6;
  eqSpecCtx.beginPath();
  for (let px = 0; px <= plotW; px += 4) {
    const hz = Math.pow(10, logMin + (px / plotW) * (logMax - logMin));
    const gain = hz < lowHz ? bassG : hz < highHz ? midG : highG;
    const gy = h - 8 - Math.min(1, gain / 3.0) * (h - 20);
    if (px === 0) eqSpecCtx.moveTo(px, gy);
    else eqSpecCtx.lineTo(px, gy);
  }
  eqSpecCtx.stroke();

  // Crossover cutoff lines + labels
  eqSpecCtx.save();
  eqSpecCtx.setLineDash([3, 3]);
  eqSpecCtx.lineWidth = 1;
  eqSpecCtx.font = '9px monospace';

  eqSpecCtx.strokeStyle = 'rgba(32, 242, 139, 0.85)';
  eqSpecCtx.beginPath();
  eqSpecCtx.moveTo(xLow, 0);
  eqSpecCtx.lineTo(xLow, h);
  eqSpecCtx.stroke();
  eqSpecCtx.fillStyle = '#7dffbd';
  eqSpecCtx.fillText(`${Math.round(lowHz)}Hz`, Math.min(plotW - 34, xLow + 3), 11);

  eqSpecCtx.strokeStyle = 'rgba(255, 156, 42, 0.85)';
  eqSpecCtx.beginPath();
  eqSpecCtx.moveTo(xHigh, 0);
  eqSpecCtx.lineTo(xHigh, h);
  eqSpecCtx.stroke();
  eqSpecCtx.fillStyle = '#ffbe70';
  eqSpecCtx.fillText(`${Math.round(highHz)}Hz`, Math.max(4, Math.min(plotW - 42, xHigh + 3)), 11);

  // Horizontal Kick Threshold line across Bass + Kick Meter
  const threshY = h - 6 - Math.min(1, thresh / 0.85) * (h - 14);
  eqSpecCtx.strokeStyle = '#ff4b72';
  eqSpecCtx.beginPath();
  eqSpecCtx.moveTo(0, threshY);
  eqSpecCtx.lineTo(w - 4, threshY);
  eqSpecCtx.stroke();
  eqSpecCtx.fillStyle = '#ff8ba3';
  eqSpecCtx.fillText(`GATE ${thresh.toFixed(2)}`, 4, Math.max(10, threshY - 3));
  eqSpecCtx.restore();

  // Right-side live Kick Level Meter + beat flash indicator
  const mx = plotW + 6;
  const mw = kickMeterW - 6;
  eqSpecCtx.fillStyle = '#0e141b';
  eqSpecCtx.fillRect(mx, 0, mw, h);
  eqSpecCtx.strokeStyle = '#26313e';
  eqSpecCtx.strokeRect(mx + 0.5, 0.5, mw - 1, h - 1);

  const kickLvl = Math.min(1, Number(audioSample.bass || 0) / 0.85);
  const hit = Number(audioSample.transient || 0) > 0.04;
  const lvlH = Math.max(2, kickLvl * (h - 14));
  eqSpecCtx.fillStyle = hit ? '#ffffff' : '#20f28b';
  eqSpecCtx.fillRect(mx + 4, h - 6 - lvlH, mw - 8, lvlH);

  eqSpecCtx.font = 'bold 8.5px monospace';
  eqSpecCtx.fillStyle = hit ? '#ffea70' : '#95abb8';
  eqSpecCtx.fillText(hit ? 'KICK!' : 'KICK', mx + 4, 11);
}

function zeroAllDistortions() {
  state.audioWarp = 0.0;
  state.xyBlend = 0.0;
  state.fmShred = 0.0;
  state.bitcrush = 0.0;
  state.hsyncTear = 0.0;
  state.magnetCurl = 0.0;
  state.symmetryFold = 1;
  state.jitter = 0.0;
  state.retraceGlitch = 0.0;
  state.autoSpin3D = 0.0;
  state.feedbackZoom = 0.0;
  state.rgbSplit = 0.0;
  state.grit = 0.0;
  state.scanlines = 0.0;
  state.detune = 0.0;
  state.wavefold = 0.0;
  state.fmAmount = 0.0;
  state.ringMod = 0.0;
  state.synthCrush = 0.0;
  state.lfo1Amount = 0.0;
  state.lfo2Amount = 0.0;
  attachShiftPrecisionSliders(document);
  syncAllControlsFromState();
  recordUndoStep('Zero Distortions');
  showBanner('Zeroed all distortions & motion');
}

function initUI() {
  populateSelect(dom.synthModeSelect, SYNTH_MODES, state.synthMode);
  populateSelect(dom.waveXSelect, WAVE_SHAPES, state.waveX);
  populateSelect(dom.waveYSelect, WAVE_SHAPES, state.waveY);
  populateSelect(dom.ratioSelect, HARMONIC_RATIOS, state.ratioId);
  populateSelect(dom.lfo1ShapeSelect, LFO_SHAPES, state.lfo1Shape);
  populateSelect(dom.lfo1TargetSelect, LFO_TARGETS, state.lfo1Target);
  populateSelect(dom.lfo2ShapeSelect, LFO_SHAPES, state.lfo2Shape);
  populateSelect(dom.lfo2TargetSelect, LFO_TARGETS, state.lfo2Target);
  populateSelect(dom.targetSelect, [...BUILTIN_TARGETS, ...BUILTIN_3D_TARGETS], state.targetId);
  populateSelect(dom.meshSampleModeSelect, MESH_SAMPLE_MODES, state.meshSampleMode);
  populateSelect(dom.traceModeSelect, TRACE_MODES, state.traceMode);
  populateSelect(dom.renderModeSelect, RENDER_MODES, state.renderMode);
  populateSelect(dom.phosphorSelect, PHOSPHOR_PRESETS, state.phosphorId);
  populateSelect(dom.gridStyleSelect, GRATICULE_STYLES, state.gridStyle);

  // Tabs
  const tabs = Array.from(document.querySelectorAll('.rack-tab'));
  const panes = Array.from(document.querySelectorAll('.tab-pane'));
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      setActiveTabName(tab.dataset.tab);
      scheduleLastSessionSave();
    });
  }

  // Bind all sliders (input + double-click reset to default)
  for (const [sliderId, outId, key, fmt, needsRebuild, needsGrid] of sliderSpecs) {
    const el = document.getElementById(sliderId);
    const out = document.getElementById(outId);
    if (!el) continue;
    el.addEventListener('input', () => {
      const val = Number(el.value);
      state[key] = val;
      if (out) out.textContent = fmt(val);
      const meta = sliderMetaMap.get(key);
      if (meta?.numEl && document.activeElement !== meta.numEl) {
        meta.numEl.value = formatParamBoxValue(val, sliderBounds[key]);
      }
      syncAudioEngineFromState(state);
      if (needsRebuild) rebuildTargetGeometry();
      if (needsGrid) redrawGraticule();
    });
    el.addEventListener('dblclick', () => {
      const defVal = DEFAULT_STATE[key] !== undefined ? DEFAULT_STATE[key] : Number(el.defaultValue || el.min || 0);
      state[key] = defVal;
      setSliderDomPrecision(el, defVal, sliderBounds[key]);
      if (out) out.textContent = fmt(defVal);
      const meta = sliderMetaMap.get(key);
      if (meta?.numEl) meta.numEl.value = formatParamBoxValue(defVal, sliderBounds[key]);
      syncAudioEngineFromState(state);
      if (needsRebuild) rebuildTargetGeometry();
      if (needsGrid) redrawGraticule();
      recordUndoStep(`Reset ${meta ? meta.label : key}`);
      showBanner(`Reset ${meta ? meta.label : key} → ${fmt(defVal)}`);
    });
  }

  // Audio source buttons — switching away preserves any loaded file cleanly!
  for (const btn of dom.audioSourceButtons) {
    btn.addEventListener('click', () => {
      if (btn.dataset.audioSource === 'file' && !audioEngine.hasLoadedFile()) {
        dom.audioFileInput.click();
      } else {
        switchAudioSource(btn.dataset.audioSource);
      }
    });
  }

  dom.audioFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleAudioFile(file);
  });
  dom.audioPlayPauseBtn.addEventListener('click', () => {
    if (!audioEngine.fileAudioEl && audioEngine.hasLoadedFile()) {
      switchAudioSource('file', { autoplay: true });
      return;
    }
    audioEngine.toggleFilePlayback();
  });
  dom.audioClearFileBtn.addEventListener('click', async () => {
    audioEngine.teardownAudioGraph({ forgetLoadedFile: true });
    await clearPersistedAudioFile();
    dom.audioFileName.textContent = 'No file loaded (saved automatically once chosen)';
    await switchAudioSource('synth');
    showBanner('Cleared saved audio file');
  });
  dom.audioScrubSlider.addEventListener('input', () => {
    audioEngine.seekFile(Number(dom.audioScrubSlider.value));
  });
  dom.reconnectAudioBtn.addEventListener('click', () => {
    switchAudioSource('mic', { deviceId: dom.audioDeviceSelect.value });
  });
  dom.reconnectSystemAudioBtn?.addEventListener('click', () => {
    switchAudioSource('system');
  });

  dom.synthModeSelect.addEventListener('change', () => {
    state.synthMode = dom.synthModeSelect.value;
    syncAudioEngineFromState(state);
  });
  dom.waveXSelect.addEventListener('change', () => {
    state.waveX = dom.waveXSelect.value;
    syncAudioEngineFromState(state);
  });
  dom.waveYSelect.addEventListener('change', () => {
    state.waveY = dom.waveYSelect.value;
    syncAudioEngineFromState(state);
  });
  dom.ratioSelect.addEventListener('change', () => {
    state.ratioId = dom.ratioSelect.value;
    syncAudioEngineFromState(state);
  });
  dom.lfo1ShapeSelect.addEventListener('change', () => {
    state.lfo1Shape = dom.lfo1ShapeSelect.value;
    syncAudioEngineFromState(state);
  });
  dom.lfo1TargetSelect.addEventListener('change', () => {
    state.lfo1Target = dom.lfo1TargetSelect.value;
    syncAudioEngineFromState(state);
  });
  dom.lfo2ShapeSelect.addEventListener('change', () => {
    state.lfo2Shape = dom.lfo2ShapeSelect.value;
    syncAudioEngineFromState(state);
  });
  dom.lfo2TargetSelect.addEventListener('change', () => {
    state.lfo2Target = dom.lfo2TargetSelect.value;
    syncAudioEngineFromState(state);
  });
  const toggleSynthSpeakerOutput = async (enabled, announce = true) => {
    state.synthSpeakerOn = Boolean(enabled);
    await audioEngine.ensureResumed();
    if (state.synthSpeakerOn) {
      if (state.speakerMuted) state.speakerMuted = false;
      if (state.speakerVolume < 0.05) state.speakerVolume = 0.65;
    }
    await audioEngine.setSynthSpeakerEnabled(state.synthSpeakerOn);
    updateVolumeButtonUI();
    syncAudioEngineFromState(state);
    if (announce) {
      showBanner(
        state.synthSpeakerOn
          ? state.audioSource === 'synth'
            ? `Synth Speaker Output ON (${Math.round(state.speakerVolume * 100)}%)`
            : 'Synth Audio Output ON (active alongside / in Synth mode)'
          : 'Synth Audio Output OFF'
      );
    }
  };

  dom.synthSpeakerToggle.addEventListener('change', () => {
    toggleSynthSpeakerOutput(dom.synthSpeakerToggle.checked);
  });
  if (dom.synthAudioQuickBtn) {
    dom.synthAudioQuickBtn.addEventListener('click', () => {
      toggleSynthSpeakerOutput(!state.synthSpeakerOn);
    });
  }

  // Image & 3D OBJ controls (reset input.value so re-picking the same file always fires change)
  dom.imageFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) handleImageFile(file);
  });
  dom.objFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) handleObjFile(file);
  });
  dom.clearImageBtn.addEventListener('click', () => {
    state.uploadedImage = null;
    state.uploadedObj = null;
    state.uploadedGlb = null;
    dom.targetSelect.querySelector('option[value="__uploaded__"]')?.remove();
    dom.targetSelect.querySelector('option[value="__uploaded_obj__"]')?.remove();
    dom.targetSelect.querySelector('option[value="__uploaded_glb__"]')?.remove();
    state.targetId = 'sacred-flower';
    dom.targetSelect.value = state.targetId;
    dom.uploadedImageBadge.textContent = 'Built-in procedural target active';
    syncGlbAnimationControls();
    rebuildTargetGeometry();
    redrawGraticule();
  });
  dom.targetSelect.addEventListener('change', async () => {
    const val = dom.targetSelect.value;
    if (val.startsWith('lib:')) {
      const libId = val.slice(4);
      const loaded = await loadLibrary3dModel(libId);
      if (loaded?.file) {
        state.activeLibrary3dId = libId;
        await handleObjFile(loaded.file, { skipLibrarySave: true });
      }
      return;
    }
    state.targetId = val;
    syncGlbAnimationControls();
    rebuildTargetGeometry();
    redrawGraticule();
    refresh3dLibraryUi();
  });
  dom.gnmConnectBtn?.addEventListener('click', () => {
    if (gnmClient.connected) {
      gnmClient.disconnect();
    } else {
      ensureGnmLiveConnected({ autoLaunch: true });
    }
  });
  dom.gnmDetailSelect?.addEventListener('change', () => {
    state.gnmDetail = dom.gnmDetailSelect.value || 'clean';
    gnmClient.setDetail(state.gnmDetail);
  });
  dom.gnmMirrorToggle?.addEventListener('change', () => {
    state.gnmMirrorLR = dom.gnmMirrorToggle.checked;
  });
  dom.glbAnimToggleBtn?.addEventListener('click', () => {
    state.glbAnimPlaying = !state.glbAnimPlaying;
    syncGlbAnimationControls();
    showBanner(state.glbAnimPlaying ? 'GLB Animation Playing' : 'GLB Animation Paused');
  });
  dom.glbClipSelect?.addEventListener('change', () => {
    state.glbClipIdx = Number(dom.glbClipSelect.value) || 0;
    glbAnimPhaseSec = 0;
  });
  dom.meshSampleModeSelect.addEventListener('change', () => {
    state.meshSampleMode = dom.meshSampleModeSelect.value;
    rebuildTargetGeometry();
  });
  dom.traceModeSelect.addEventListener('change', () => {
    state.traceMode = dom.traceModeSelect.value;
    rebuildTargetGeometry();
  });
  dom.invertImageToggle.addEventListener('change', () => {
    state.invertImage = dom.invertImageToggle.checked;
    rebuildTargetGeometry();
  });

  // Resizable & collapsible Right Control Rack + Camera Tracker Card
  if (dom.toggleRackBtn && dom.mainWorkspace) {
    dom.toggleRackBtn.addEventListener('click', () => {
      const collapsed = dom.mainWorkspace.classList.toggle('rack-collapsed');
      dom.toggleRackBtn.textContent = collapsed ? 'Show Rack' : 'Hide Rack';
      dom.toggleRackBtn.classList.toggle('btn-accent', collapsed);
    });
  }
  if (dom.collapseCamBtn && dom.faceCamBlock) {
    dom.collapseCamBtn.addEventListener('click', () => {
      const collapsed = dom.faceCamBlock.classList.toggle('collapsed');
      dom.collapseCamBtn.textContent = collapsed ? '+' : '−';
    });
  }
  if (dom.rackResizer && dom.mainWorkspace) {
    let resizingRack = false;
    dom.rackResizer.addEventListener('pointerdown', (e) => {
      resizingRack = true;
      dom.rackResizer.classList.add('dragging');
      dom.rackResizer.setPointerCapture?.(e.pointerId);
    });
    dom.rackResizer.addEventListener('pointermove', (e) => {
      if (!resizingRack) return;
      const rect = dom.mainWorkspace.getBoundingClientRect();
      const nextW = Math.max(260, Math.min(820, Math.round(rect.right - e.clientX)));
      dom.mainWorkspace.style.setProperty('--rack-w', `${nextW}px`);
    });
    const endRackResize = () => {
      if (!resizingRack) return;
      resizingRack = false;
      dom.rackResizer.classList.remove('dragging');
    };
    dom.rackResizer.addEventListener('pointerup', endRackResize);
    dom.rackResizer.addEventListener('pointercancel', endRackResize);
  }

  // Render & color controls
  const gpuNodeName = renderer.getGpuInfo();
  const hwThreads = navigator.hardwareConcurrency || '?';
  if (dom.gpuReadout) {
    dom.gpuReadout.textContent = `GPU: ${gpuNodeName}`;
    dom.gpuReadout.title = `WebGL2 GPU Node (${gpuNodeName})`;
  }
  if (dom.cpuReadout) {
    dom.cpuReadout.textContent = `CPU: ${hwThreads}T · --ms`;
    dom.cpuReadout.title = `Main Thread CPU Node (${hwThreads} logical cores)`;
  }
  const setScopePaused = (paused, msg = null) => {
    state.scopePaused = Boolean(paused);
    if (dom.pauseScopeBtn) {
      dom.pauseScopeBtn.textContent = state.scopePaused ? 'Resume' : 'Pause';
      dom.pauseScopeBtn.classList.toggle('btn-accent', state.scopePaused);
    }
    if (state.scopePaused && dom.fpsReadout) {
      dom.fpsReadout.textContent = 'PAUSED (0 FPS)';
    }
    if (msg) showBanner(msg);
  };
  if (dom.pauseScopeBtn) {
    dom.pauseScopeBtn.addEventListener('click', () => {
      setScopePaused(!state.scopePaused, state.scopePaused ? 'CRT Scope Resumed' : 'CRT Scope Paused (GPU idle)');
    });
  }

  const updateTopPlayButton = () => {
    if (!dom.topAudioPlayBtn) return;
    const tr = audioEngine.getTransportState();
    const isPlaying =
      state.audioSource === 'file'
        ? Boolean(tr?.playing)
        : state.audioSource === 'synth'
          ? Boolean(state.synthSpeakerOn)
          : true;
    dom.topAudioPlayBtn.textContent = isPlaying ? '⏸ Audio' : '▶ Play';
    dom.topAudioPlayBtn.classList.toggle('btn-accent', isPlaying);
  };
  if (dom.topAudioPlayBtn) {
    dom.topAudioPlayBtn.addEventListener('click', async () => {
      if (audioEngine.fileAudioEl) {
        audioEngine.toggleFilePlayback();
      } else if (audioEngine.hasLoadedFile()) {
        await switchAudioSource('file', { autoplay: true });
      } else if (dom.synthAudioQuickBtn) {
        dom.synthAudioQuickBtn.click();
      }
      updateTopPlayButton();
    });
  }

  if (dom.errorConsoleBtn && dom.errorConsoleDrawer) {
    dom.errorConsoleBtn.addEventListener('click', () => {
      dom.errorConsoleDrawer.classList.toggle('hidden');
    });
    dom.closeErrorConsoleBtn?.addEventListener('click', () => {
      dom.errorConsoleDrawer.classList.add('hidden');
    });
    dom.copyErrorConsoleBtn?.addEventListener('click', async () => {
      const txt = errorLogEntries.map((e) => e.text).join('\n') || 'No errors recorded.';
      try {
        await navigator.clipboard.writeText(txt);
        showBanner('Copied diagnostic console logs to clipboard');
      } catch {
        console.log(txt);
        showBanner('Printed logs to terminal console');
      }
    });
    dom.clearErrorConsoleBtn?.addEventListener('click', () => {
      errorLogEntries.length = 0;
      dom.errorConsoleBtn.textContent = 'Console (0)';
      dom.errorConsoleBtn.classList.remove('btn-danger-off');
      if (dom.errorConsoleList) {
        dom.errorConsoleList.innerHTML = '<div class="mono-hint">Console cleared.</div>';
      }
    });
  }

  if (dom.viewerRatioSelect) {
    dom.viewerRatioSelect.addEventListener('change', () => {
      state.viewerRatio = dom.viewerRatioSelect.value || 'auto';
      syncCanvasSizes();
      showBanner(`Viewer Output Ratio: ${state.viewerRatio.toUpperCase()}`);
    });
  }

  // Top-Bar Background Webcam Feed + Soft Edge Blend Controls
  const updateBgVideoUi = () => {
    const on = Boolean(state.bgVideoEnabled);
    if (dom.bgVideoToggleBtn) {
      dom.bgVideoToggleBtn.textContent = on ? 'BG Cam: ON' : 'BG Cam: OFF';
      dom.bgVideoToggleBtn.classList.toggle('btn-accent', on);
      dom.bgVideoToggleBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const pctText = `${Math.round(Number(state.bgVideoOpacity ?? 0.48) * 100)}%`;
    if (dom.bgVideoOpacityVal) dom.bgVideoOpacityVal.textContent = pctText;
    if (dom.bgVideoPopOpacityVal) dom.bgVideoPopOpacityVal.textContent = pctText;
    if (dom.bgVideoOpacitySlider) dom.bgVideoOpacitySlider.value = String(state.bgVideoOpacity ?? 0.48);
    if (dom.bgVideoPopOpacitySlider) dom.bgVideoPopOpacitySlider.value = String(state.bgVideoOpacity ?? 0.48);
  };

  if (dom.bgVideoToggleBtn) {
    dom.bgVideoToggleBtn.addEventListener('click', async () => {
      if (state.bgVideoEnabled) {
        state.bgVideoEnabled = false;
        updateBgVideoUi();
        showBanner('Background Camera Feed OFF');
        return;
      }
      state.bgVideoEnabled = true;
      updateBgVideoUi();
      const hasLiveVideo =
        (tracker.cameraRunning || tracker.videoOnlyFallback) &&
        dom.faceCamVideo?.srcObject &&
        dom.faceCamVideo.readyState >= 2;
      if (!hasLiveVideo) {
        dom.faceCamStatus.textContent = 'STARTING CAMERA FOR BG FEED...';
        let ok = await tracker.startCamera(dom.faceCamVideo, dom.faceCamSelect?.value || '');
        if (ok) {
          await populateFaceCameras();
          setCameraRecUi(true);
          dom.faceCamToggleBtn.textContent = 'Stop Camera Tracking';
          dom.faceCamStatus.textContent = `LIVE (${tracker.activeCameraLabel || 'Webcam'}) · TRACKING + BG VIDEO`;
        } else {
          ok = await tracker.startVideoOnlyFallback(dom.faceCamVideo, dom.faceCamSelect?.value || '');
          if (ok) {
            dom.faceCamStatus.textContent = 'BG CAM VIDEO ACTIVE (RAW STREAM)';
          } else {
            state.bgVideoEnabled = false;
            updateBgVideoUi();
            showBanner(tracker.modelError || 'Camera could not be started for BG feed.', 4500);
            return;
          }
        }
      }
      showBanner('Background Camera Feed ON · Use Blend ▾ to scale, move & feather');
    });
  }

  if (dom.bgVideoSettingsBtn && dom.bgVideoPopover) {
    dom.bgVideoSettingsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = dom.bgVideoPopover.classList.contains('hidden');
      dom.bgVideoPopover.classList.toggle('hidden', !open);
      dom.bgVideoSettingsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        dom.bgVideoPopover.style.left = '0px';
        dom.bgVideoPopover.style.right = 'auto';
        const r = dom.bgVideoPopover.getBoundingClientRect();
        let shiftX = 0;
        if (r.right > window.innerWidth - 8) shiftX = window.innerWidth - 8 - r.right;
        if (r.left + shiftX < 8) shiftX = 8 - r.left;
        if (shiftX !== 0) dom.bgVideoPopover.style.left = `${Math.round(shiftX)}px`;
        if (r.bottom > window.innerHeight - 8) {
          const btnRect = dom.bgVideoSettingsBtn.getBoundingClientRect();
          const upTop = -(r.height + 6);
          if (btnRect.top + upTop >= 8) {
            dom.bgVideoPopover.style.top = `${Math.round(upTop)}px`;
          }
        } else {
          dom.bgVideoPopover.style.top = '';
        }
      }
    });
    window.addEventListener('pointerdown', (e) => {
      if (
        !dom.bgVideoPopover.classList.contains('hidden') &&
        !dom.bgVideoPopover.contains(e.target) &&
        !dom.bgVideoSettingsBtn.contains(e.target)
      ) {
        dom.bgVideoPopover.classList.add('hidden');
        dom.bgVideoSettingsBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  if (dom.bgVideoOpacitySlider) {
    dom.bgVideoOpacitySlider.addEventListener('input', () => {
      state.bgVideoOpacity = Number(dom.bgVideoOpacitySlider.value);
      updateBgVideoUi();
    });
  }
  if (dom.bgVideoPopOpacitySlider) {
    dom.bgVideoPopOpacitySlider.addEventListener('input', () => {
      state.bgVideoOpacity = Number(dom.bgVideoPopOpacitySlider.value);
      updateBgVideoUi();
    });
    dom.bgVideoPopOpacitySlider.addEventListener('dblclick', () => {
      state.bgVideoOpacity = DEFAULT_STATE.bgVideoOpacity;
      updateBgVideoUi();
    });
  }
  if (dom.bgVideoMirrorToggle) {
    dom.bgVideoMirrorToggle.addEventListener('change', () => {
      state.bgVideoMirror = dom.bgVideoMirrorToggle.checked;
    });
  }
  if (dom.bgVideoResetBtn) {
    dom.bgVideoResetBtn.addEventListener('click', () => {
      state.bgVideoOpacity = DEFAULT_STATE.bgVideoOpacity;
      state.bgVideoScale = DEFAULT_STATE.bgVideoScale;
      state.bgVideoX = DEFAULT_STATE.bgVideoX;
      state.bgVideoY = DEFAULT_STATE.bgVideoY;
      state.bgVideoFeather = DEFAULT_STATE.bgVideoFeather;
      state.bgVideoMirror = DEFAULT_STATE.bgVideoMirror;
      syncAllControlsFromState();
      showBanner('BG Video scale/position/feather reset');
    });
  }

  // Alt+Drag directly on CRT bezel to reposition background webcam feed visually
  let bgDrag = null;
  dom.crtBezel.addEventListener('pointerdown', (e) => {
    if (!state.bgVideoEnabled || !e.altKey || e.button !== 0) return;
    const rect = dom.crtBezel.getBoundingClientRect();
    bgDrag = {
      startX: e.clientX,
      startY: e.clientY,
      origX: state.bgVideoX,
      origY: state.bgVideoY,
      w: Math.max(100, rect.width),
      h: Math.max(100, rect.height)
    };
    dom.crtBezel.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  });
  dom.crtBezel.addEventListener('pointermove', (e) => {
    if (!bgDrag) return;
    const dx = (e.clientX - bgDrag.startX) / bgDrag.w;
    const dy = (bgDrag.startY - e.clientY) / bgDrag.h;
    state.bgVideoX = Math.max(-1, Math.min(1, Number((bgDrag.origX + dx).toFixed(3))));
    state.bgVideoY = Math.max(-1, Math.min(1, Number((bgDrag.origY + dy).toFixed(3))));
    syncAllControlsFromState();
  });
  dom.crtBezel.addEventListener('pointerup', () => { bgDrag = null; });
  dom.crtBezel.addEventListener('pointercancel', () => { bgDrag = null; });

  dom.renderModeSelect.addEventListener('change', () => {
    state.renderMode = dom.renderModeSelect.value;
    redrawGraticule();
  });
  dom.pointShapeSelect.addEventListener('change', () => {
    state.pointShape = dom.pointShapeSelect.value;
  });
  dom.targetFpsSelect.addEventListener('change', () => {
    state.targetFps = Number(dom.targetFpsSelect.value) || 100000;
  });
  if (dom.renderScaleSelect) {
    dom.renderScaleSelect.addEventListener('change', () => {
      state.renderScale = Number(dom.renderScaleSelect.value) || 1;
      syncCanvasSizes();
      showBanner(`GPU Render Scale: ${Math.round(state.renderScale * 100)}%`);
    });
  }
  dom.zeroDistortBtn.addEventListener('click', zeroAllDistortions);

  dom.phosphorSelect.addEventListener('change', () => {
    const p = resolvePhosphorPreset(dom.phosphorSelect.value);
    state.phosphorId = p.id;
    state.coreColor = p.coreColor;
    state.glowColor = p.glowColor;
    state.bgColor = p.bgColor;
    state.gridColor = p.glowColor;
    state.monochrome = p.id === 'silver-bw';
    attachShiftPrecisionSliders(document);
  syncAllControlsFromState();
  });
  dom.coreColorPicker.addEventListener('input', () => {
    state.coreColor = dom.coreColorPicker.value;
  });
  dom.glowColorPicker.addEventListener('input', () => {
    state.glowColor = dom.glowColorPicker.value;
  });
  dom.bgColorPicker.addEventListener('input', () => {
    state.bgColor = dom.bgColorPicker.value;
  });
  dom.monochromeToggle.addEventListener('change', () => {
    state.monochrome = dom.monochromeToggle.checked;
  });
  dom.invertColorsToggle.addEventListener('change', () => {
    state.invertColors = dom.invertColorsToggle.checked;
  });

  // Grid controls
  dom.gridStyleSelect.addEventListener('change', () => {
    state.gridStyle = dom.gridStyleSelect.value;
    redrawGraticule();
  });
  dom.gridColorPicker.addEventListener('input', () => {
    state.gridColor = dom.gridColorPicker.value;
    redrawGraticule();
  });
  dom.gridLabelsToggle.addEventListener('change', () => {
    state.gridLabels = dom.gridLabelsToggle.checked;
    redrawGraticule();
  });

  // Presets & Actions + Volume / EQ Controls
  dom.muteAudioBtn.addEventListener('click', async () => {
    await audioEngine.ensureResumed();
    state.speakerMuted = !state.speakerMuted;
    updateVolumeButtonUI();
    syncAudioEngineFromState(state);
    showBanner(state.speakerMuted ? 'Speakers Muted (Scope still active)' : `Volume ${Math.round(state.speakerVolume * 100)}%`);
  });

  dom.speakerVolumeSlider.addEventListener('input', async () => {
    await audioEngine.ensureResumed();
    state.speakerVolume = Number(dom.speakerVolumeSlider.value);
    if (state.speakerVolume > 0.01 && state.speakerMuted) {
      state.speakerMuted = false;
    }
    updateVolumeButtonUI();
    syncAudioEngineFromState(state);
  });
  dom.speakerVolumeSlider.addEventListener('dblclick', async () => {
    await audioEngine.ensureResumed();
    state.speakerVolume = DEFAULT_STATE.speakerVolume;
    state.speakerMuted = false;
    updateVolumeButtonUI();
    syncAudioEngineFromState(state);
    showBanner(`Reset Speaker Volume → ${Math.round(state.speakerVolume * 100)}%`);
  });

  dom.eqHearFilteredToggle.addEventListener('change', () => {
    state.eqHearFiltered = dom.eqHearFilteredToggle.checked;
    syncAudioEngineFromState(state);
    showBanner(state.eqHearFiltered ? 'Hearing Isolated EQ Band' : 'Hearing Full Unfiltered Mix');
  });

  dom.presetConfirmCancelBtn?.addEventListener('click', () => resolvePresetConfirm(false));
  dom.presetConfirmOkBtn?.addEventListener('click', () => resolvePresetConfirm(true));
  dom.presetConfirmInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      resolvePresetConfirm(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      resolvePresetConfirm(false);
    }
  });
  dom.presetConfirmModal?.addEventListener('click', (e) => {
    if (e.target === dom.presetConfirmModal) resolvePresetConfirm(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && dom.presetConfirmModal && !dom.presetConfirmModal.classList.contains('hidden')) {
      resolvePresetConfirm(false);
    }
  });

  dom.savePresetBtn.addEventListener('click', async () => {
    const name = dom.presetNameInput.value.trim();
    if (!name) return;
    const exists = presetStore.userPresets.some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (exists) {
      const ok = await requestPresetConfirm({
        title: 'Confirm Preset Update',
        message: `A preset named "${name}" already exists. Overwrite it with current settings?`,
        okLabel: 'Overwrite',
        danger: false
      });
      if (!ok) return;
    }
    const hotkey = dom.presetHotkeyInput?.value || '';
    const links = dom.presetIncludeLinksToggle?.checked ? modulator.exportLinksMap() : null;
    const settingsCopy = { ...state };
    const saved = presetStore.saveUserPreset(name, settingsCopy, hotkey, links);
    if (saved && (state.targetId === '__uploaded_glb__' || state.targetId === '__uploaded_obj__') && state.uploaded3dFile) {
      const mediaKey = `preset_3d_${saved.id}`;
      await savePersistedMedia(mediaKey, state.uploaded3dFile);
      saved.settings.uploaded3dMeta = { mediaKey, fileName: state.uploaded3dFile.name, targetId: state.targetId };
      presetStore.persist();
    }
    saveDesktopConfig();
    dom.presetNameInput.value = '';
    if (dom.presetHotkeyInput) dom.presetHotkeyInput.value = '';
    renderUserPresetList();
    dom.crtBezel.focus({ preventScroll: true });
    showBanner(`${exists ? 'Updated' : 'Saved'} Patch: ${name}`);
  });

  dom.exportPresetsBtn.addEventListener('click', () => {
    const json = presetStore.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oscilloscope-presets-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    showBanner('Presets JSON Exported');
  });

  dom.importPresetsInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = presetStore.importJson(text);
      saveDesktopConfig();
      renderUserPresetList();
      showBanner(`Imported ${count} Patch(es)`);
    } catch (err) {
      showBanner(err?.message || 'Preset import failed');
    }
  });

  dom.randomGnarlyBtn.addEventListener('click', randomizeGnarly);
  dom.clearTrailsBtn.addEventListener('click', () => renderer.clearPersistence());

  dom.snapshotBtn.addEventListener('click', () => {
    // Re-render current frame synchronously so preserveDrawingBuffer:false exports crisp PNGs too
    if (lastRenderSnapshot) {
      renderer.render(lastRenderSnapshot);
    }
    const out = document.createElement('canvas');
    out.width = dom.scopeCanvas.width;
    out.height = dom.scopeCanvas.height;
    const octx = out.getContext('2d');
    octx.drawImage(dom.scopeCanvas, 0, 0);
    octx.drawImage(dom.graticuleCanvas, 0, 0);
    const link = document.createElement('a');
    link.download = `oscilloscope-art-${Date.now()}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
    showBanner('Snapshot PNG Exported');
  });

  dom.recordBtn.addEventListener('click', () => {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      mediaRecorder.stop();
      dom.recordBtn.textContent = 'Record WebM';
      dom.recordBtn.classList.remove('recording');
      return;
    }
    if (!dom.scopeCanvas.captureStream || typeof MediaRecorder === 'undefined') {
      showBanner('MediaRecorder unavailable in this browser.');
      return;
    }
    recordedChunks = [];
    const stream = dom.scopeCanvas.captureStream(60);
    mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    mediaRecorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunks.push(ev.data);
    };
    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `oscilloscope-session-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showBanner('WebM Video Saved');
    };
    mediaRecorder.start();
    dom.recordBtn.textContent = 'Stop Rec';
    dom.recordBtn.classList.add('recording');
    showBanner('Recording 60fps CRT WebM...');
  });

  dom.fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      dom.crtBezel.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // Clean Projector Output Window (auto-fullscreens onto Display #2 in Electron)
  let projectorWin = null;
  if (dom.projectorOutBtn) {
    dom.projectorOutBtn.addEventListener('click', () => {
      if (projectorWin && !projectorWin.closed) {
        projectorWin.close();
        projectorWin = null;
        dom.projectorOutBtn.textContent = 'Projector Out';
        dom.projectorOutBtn.classList.remove('btn-accent');
        return;
      }
      const pop = window.open('/projector.html', 'crt_xy_projector_out', 'popup=yes,resizable=yes,width=1280,height=720');
      if (!pop) {
        showBanner('Popup blocked — allow popups or run desktop app (`npm run desktop`).', 3200);
        return;
      }
      projectorWin = pop;
      dom.projectorOutBtn.textContent = 'Close Projector';
      dom.projectorOutBtn.classList.add('btn-accent');
      pop.addEventListener('beforeunload', () => {
        projectorWin = null;
        dom.projectorOutBtn.textContent = 'Projector Out';
        dom.projectorOutBtn.classList.remove('btn-accent');
      });
      showBanner('Projector Output Opened (F = Fullscreen, B = Blackout, G = Grid)');
    });
  }

  // Hardware WebMIDI CC + Learn Integration
  const refreshMidiUi = (status) => {
    if (dom.midiLearnBtn) {
      dom.midiLearnBtn.textContent = status.learning
        ? status.pendingLabel
          ? 'Turn MIDI Knob...'
          : 'MIDI Learn: Pick Slider'
        : status.bindings > 0
          ? `MIDI (${status.bindings})`
          : 'MIDI Learn';
      dom.midiLearnBtn.classList.toggle('btn-accent', status.learning);
    }
    if (dom.midiStatusText) {
      if (!status.supported) {
        dom.midiStatusText.textContent = 'WebMIDI unavailable in this browser context.';
      } else {
        dom.midiStatusText.textContent = `MIDI: ${status.devices} device(s) · ${status.bindings} knob binding(s)`;
      }
    }
  };
  midi.onStatusChange = refreshMidiUi;
  midi.onLearnBound = ({ label, midiKey }) => {
    saveDesktopConfig();
    showBanner(`MIDI Bound: ${midiKey.toUpperCase()} -> ${label}`);
  };
  midi.onParamChange = (paramKey, normValue) => {
    const spec = sliderSpecs.find((s) => s[2] === paramKey);
    const bounds = sliderBounds[paramKey];
    const meta = sliderMetaMap.get(paramKey);
    if (!spec || !bounds || !meta) return;
    let mapped = bounds.min + normValue * (bounds.max - bounds.min);
    if (bounds.integer) mapped = Math.round(mapped);
    else mapped = Number(mapped.toFixed(4));
    state[paramKey] = mapped;
    if (meta.el) setSliderDomPrecision(meta.el, mapped, bounds);
    if (meta.numEl && document.activeElement !== meta.numEl) meta.numEl.value = formatParamBoxValue(mapped, bounds);
    const out = document.getElementById(spec[1]);
    if (out) out.textContent = spec[3](mapped);
    syncAudioEngineFromState(state);
    if (spec[4]) rebuildTargetGeometry();
    if (spec[5]) redrawGraticule();
  };
  midi.connect().then(() => refreshMidiUi(midi.getStatusSummary()));

  if (dom.midiLearnBtn) {
    dom.midiLearnBtn.addEventListener('click', () => {
      midi.setLearning(!midi.learning);
      if (midi.learning) {
        showBanner('MIDI Learn ON: Click any slider, then turn a MIDI knob/fader');
      } else {
        showBanner('MIDI Learn OFF');
      }
    });
  }
  if (dom.clearMidiMapBtn) {
    dom.clearMidiMapBtn.addEventListener('click', () => {
      midi.clearAll();
      saveDesktopConfig();
      showBanner('Cleared all MIDI controller bindings');
    });
  }

  // Electron Desktop Runtime + GitHub Releases Updater + Fast git-pull Reload
  if (window.crtDesktop?.isElectron) {
    window.crtDesktop.getInfo().then((info) => {
      if (dom.desktopRuntimeBadge && info) {
        const count = info.displays?.length || 1;
        const modeTag = info.isPackaged ? 'Desktop' : 'Repo';
        dom.desktopRuntimeBadge.textContent = `${modeTag} v${info.version} · ${count} Monitor${count > 1 ? 's' : ''}`;
      }
      if (dom.checkUpdateBtn && info && !info.isPackaged) {
        dom.checkUpdateBtn.textContent = 'Pull Git Updates';
      }
    });
    window.crtDesktop.onUpdateStatus?.((st) => {
      if (dom.desktopUpdateStatus && st?.message) dom.desktopUpdateStatus.textContent = st.message;
      if (st?.state === 'ready' && dom.installUpdateBtn) {
        dom.installUpdateBtn.classList.remove('hidden');
      }
      if (st?.message) showBanner(st.message, 3200);
    });
    dom.checkUpdateBtn?.addEventListener('click', () => window.crtDesktop.checkUpdates());
    dom.installUpdateBtn?.addEventListener('click', () => window.crtDesktop.installUpdate());
    dom.reloadDesktopBtn?.addEventListener('click', () => window.crtDesktop.reloadApp());
    window.addEventListener('beforeunload', () => {
      if (projectorWin && !projectorWin.closed) projectorWin.close();
    });
  } else {
    dom.checkUpdateBtn?.addEventListener('click', () => {
      if (dom.desktopUpdateStatus) {
        dom.desktopUpdateStatus.textContent = 'Running in browser — run `npm run desktop` for the native Electron app & updater.';
      }
    });
    dom.reloadDesktopBtn?.addEventListener('click', () => window.location.reload());
  }

  // Drag & Drop Image OR Audio directly onto the CRT
  dom.crtBezel.addEventListener('dragover', (e) => {
    e.preventDefault();
    dom.dropOverlay.classList.remove('hidden');
  });
  dom.crtBezel.addEventListener('dragleave', () => {
    dom.dropOverlay.classList.add('hidden');
  });
  dom.crtBezel.addEventListener('drop', (e) => {
    e.preventDefault();
    dom.dropOverlay.classList.add('hidden');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (file.type.startsWith('audio/') || /\.(wav|mp3|ogg|flac|m4a|webm)$/i.test(file.name)) {
      handleAudioFile(file);
    } else if (/\.(obj|glb|gltf)$/i.test(file.name)) {
      handleObjFile(file);
    } else if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) {
      handleImageFile(file);
    }
  });

  // Record undo checkpoints + auto-save session whenever any slider, select, checkbox, or color picker changes
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'SELECT')) return;
    scheduleLastSessionSave();
  });
  document.addEventListener('change', (e) => {
    scheduleLastSessionSave();
    const t = e.target;
    if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'SELECT')) return;
    if (t.classList?.contains('param-num-input') || ['text', 'search', 'file'].includes((t.type || '').toLowerCase())) return;
    const rowLabel = t.closest('.slider-row')?.querySelector('.slider-head span')?.textContent?.trim() || t.ariaLabel || t.id || 'Parameter';
    recordUndoStep(rowLabel);
  });
  window.addEventListener('beforeunload', () => saveLastSessionNow({ syncDisk: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveLastSessionNow({ syncDisk: false });
  });

  // Global keyboard shortcuts: Ctrl/Cmd+Z Undo, Ctrl/Cmd+Y or Ctrl+Shift+Z Redo, plus 1-9/0 patch hotkeys
  window.addEventListener('keydown', (e) => {
    const activeEl = document.activeElement;
    const isPlainTextInput =
      activeEl &&
      ((activeEl.tagName === 'TEXTAREA') ||
        (activeEl.tagName === 'INPUT' &&
          ['text', 'search', 'password'].includes((activeEl.type || '').toLowerCase()) &&
          !activeEl.classList.contains('param-num-input')));

    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'z' || k === 'y') {
        if (isPlainTextInput) return;
        e.preventDefault();
        if (activeEl?.classList?.contains('param-num-input')) activeEl.blur();
        if (k === 'y' || e.shiftKey) performRedo();
        else performUndo();
        return;
      }
    }

    if (activeEl && ['INPUT', 'TEXTAREA'].includes(activeEl.tagName)) {
      const type = (activeEl.type || '').toLowerCase();
      if (['text', 'search'].includes(type)) return;
    }
    const match = /^Digit([0-9])$/.exec(e.code);
    if (match) {
      const preset = presetStore.getByHotkey(match[1]);
      if (preset) applyPreset(preset);
    }
  });

  // Face & Body Tracking Controls + Modulation Matrix + Right-Click Context Menu
  buildSliderMetadata();
  populateChannelFilterBar();
  buildFaceChannelList();
  refreshModulationBadges();
  populateFaceCameras();

  dom.channelSearchInput.addEventListener('input', filterFaceChannelRows);

  const applySliderCardScale = (pxRaw) => {
    const px = Math.max(95, Math.min(240, Number(pxRaw) || 126));
    const ratio = Math.max(0.78, Math.min(1.5, px / 126));
    dom.faceChannelCard.style.setProperty('--slider-card-w', `${px}px`);
    dom.faceChannelCard.style.setProperty('--card-scale', ratio.toFixed(3));
    if (dom.sliderCardScaleSlider) dom.sliderCardScaleSlider.value = String(px);
    if (dom.sliderCardScaleVal) dom.sliderCardScaleVal.textContent = `${px}px`;
  };
  try {
    const savedScale = window.localStorage?.getItem('oscilloscope_slider_card_w');
    if (savedScale) applySliderCardScale(savedScale);
  } catch {}
  if (dom.sliderCardScaleSlider) {
    dom.sliderCardScaleSlider.addEventListener('input', () => {
      applySliderCardScale(dom.sliderCardScaleSlider.value);
      try { window.localStorage?.setItem('oscilloscope_slider_card_w', dom.sliderCardScaleSlider.value); } catch {}
    });
    dom.sliderCardScaleSlider.addEventListener('dblclick', () => {
      applySliderCardScale(126);
      try { window.localStorage?.setItem('oscilloscope_slider_card_w', '126'); } catch {}
    });
  }

  const makeFloatingDraggable = (panelEl, handleEl) => {
    let dragging = false;
    let ox = 0;
    let oy = 0;
    handleEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      const rect = panelEl.getBoundingClientRect();
      ox = e.clientX - rect.left;
      oy = e.clientY - rect.top;
      handleEl.setPointerCapture?.(e.pointerId);
    });
    handleEl.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const rect = panelEl.getBoundingClientRect();
      const maxX = Math.max(8, window.innerWidth - Math.min(rect.width || 240, window.innerWidth - 16) - 8);
      const maxY = Math.max(8, window.innerHeight - Math.min(rect.height || 180, window.innerHeight - 16) - 8);
      panelEl.style.left = `${Math.max(8, Math.min(maxX, e.clientX - ox))}px`;
      panelEl.style.top = `${Math.max(8, Math.min(maxY, e.clientY - oy))}px`;
      panelEl.style.right = 'auto';
    });
    const stop = () => { dragging = false; };
    handleEl.addEventListener('pointerup', stop);
    handleEl.addEventListener('pointercancel', stop);
  };

  const dockFloatingCamFallback = () => {
    if (!floatingCamFallback) return;
    dom.faceTabCamHost.appendChild(dom.faceCamBlock);
    floatingCamFallback.remove();
    floatingCamFallback = null;
    if (dom.detachCamBtn) dom.detachCamBtn.textContent = 'Pop Out Cam Alone';
  };

  const dockFloatingSlidersFallback = () => {
    if (!floatingSlidersFallback) return;
    dom.faceTabChannelsHost.appendChild(dom.faceChannelCard);
    floatingSlidersFallback.remove();
    floatingSlidersFallback = null;
    if (dom.detachSlidersBtn) dom.detachSlidersBtn.textContent = 'Pop Out Sliders';
  };

  const closeDetachedCamPopup = () => {
    if (detachedCamWin && !detachedCamWin.closed) {
      detachedCamWin.close();
    }
    detachedCamWin = null;
    detachedCamVideo = null;
    detachedCamOverlay = null;
    detachedCamOverlayCtx = null;
    dockFloatingCamFallback();
    if (dom.detachCamBtn) dom.detachCamBtn.textContent = 'Pop Out Cam Alone';
  };

  const dockDetachedSlidersBack = () => {
    closeSliderContextMenu();
    if (dom.faceChannelCard.ownerDocument !== document) {
      document.adoptNode(dom.faceChannelCard);
    }
    dom.faceTabChannelsHost.appendChild(dom.faceChannelCard);
    dockFloatingSlidersFallback();
    detachedSlidersWin = null;
    if (dom.detachSlidersBtn) dom.detachSlidersBtn.textContent = 'Pop Out Sliders';
  };

  const openDetachedCamWindow = () => {
    if (detachedCamWin && !detachedCamWin.closed) {
      closeDetachedCamPopup();
      return;
    }
    if (floatingCamFallback) {
      dockFloatingCamFallback();
      return;
    }
    const pop = window.open('', 'crt_xy_cam_alone', 'popup=yes,resizable=yes,width=520,height=430,left=60,top=70');
    if (!pop || pop.closed) {
      // Draggable/resizable floating panel fallback if browser blocks popups
      floatingCamFallback = document.createElement('div');
      floatingCamFallback.className = 'floating-detached-panel';
      floatingCamFallback.style.width = '440px';
      floatingCamFallback.style.height = '340px';
      floatingCamFallback.innerHTML =
        '<div class="floating-detached-head"><span>CAMERA FEED (DRAG / RESIZE)</span><div class="btn-row"><button type="button" data-act="collapse" class="btn btn-secondary btn-xs">−</button><button type="button" data-act="dock" class="btn btn-secondary btn-xs">Dock</button></div></div>';
      const body = document.createElement('div');
      body.className = 'floating-detached-body';
      body.appendChild(dom.faceCamBlock);
      floatingCamFallback.appendChild(body);
      floatingCamFallback.querySelector('[data-act="dock"]').addEventListener('click', dockFloatingCamFallback);
      floatingCamFallback.querySelector('[data-act="collapse"]').addEventListener('click', (ev) => {
        const c = floatingCamFallback.classList.toggle('collapsed');
        ev.currentTarget.textContent = c ? '+' : '−';
      });
      makeFloatingDraggable(floatingCamFallback, floatingCamFallback.querySelector('.floating-detached-head'));
      document.body.appendChild(floatingCamFallback);
      if (dom.detachCamBtn) dom.detachCamBtn.textContent = 'Dock Cam';
      return;
    }

    detachedCamWin = pop;
    pop.document.open();
    pop.document.write(
      `<!DOCTYPE html><html><head><title>CRT-XY // Camera Feed</title><link rel="stylesheet" href="/styles.css"></head><body class="detached-popup-body">` +
        `<div class="face-popout-head"><strong>CRT-XY · Camera Tracker Feed</strong><div class="btn-row">` +
        `<button type="button" id="popToggleCamBtn" class="btn btn-accent btn-xs">${tracker.cameraRunning ? 'Stop Cam' : 'Start Cam'}</button>` +
        `<button type="button" id="popDockCamBtn" class="btn btn-secondary btn-xs">Close / Dock</button>` +
        `</div></div>` +
        `<div class="detached-cam-stage"><video id="popCamVideo" autoplay playsinline muted></video><canvas id="popCamOverlay" width="320" height="240"></canvas></div>` +
        `</body></html>`
    );
    pop.document.close();
    detachedCamVideo = pop.document.getElementById('popCamVideo');
    detachedCamOverlay = pop.document.getElementById('popCamOverlay');
    detachedCamOverlayCtx = detachedCamOverlay.getContext('2d');
    if (dom.faceCamVideo.srcObject) {
      detachedCamVideo.srcObject = dom.faceCamVideo.srcObject;
      detachedCamVideo.play?.().catch(() => {});
    }
    pop.document.getElementById('popToggleCamBtn').addEventListener('click', async () => {
      dom.faceCamToggleBtn.click();
    });
    pop.document.getElementById('popDockCamBtn').addEventListener('click', () => closeDetachedCamPopup());
    pop.addEventListener('beforeunload', () => {
      detachedCamWin = null;
      detachedCamVideo = null;
      detachedCamOverlay = null;
      detachedCamOverlayCtx = null;
      if (dom.detachCamBtn) dom.detachCamBtn.textContent = 'Pop Out Cam Alone';
    });
    if (dom.detachCamBtn) dom.detachCamBtn.textContent = 'Close Cam Window';
    showBanner('Camera Feed opened in separate resizable window');
  };

  const openDetachedSlidersWindow = () => {
    if (detachedSlidersWin && !detachedSlidersWin.closed) {
      const w = detachedSlidersWin;
      dockDetachedSlidersBack();
      w.close();
      return;
    }
    if (floatingSlidersFallback) {
      dockFloatingSlidersFallback();
      return;
    }
    const pop = window.open('', 'crt_xy_sliders_alone', 'popup=yes,resizable=yes,width=780,height=500,left=520,top=80');
    if (!pop || pop.closed) {
      floatingSlidersFallback = document.createElement('div');
      floatingSlidersFallback.className = 'floating-detached-panel';
      floatingSlidersFallback.style.width = '760px';
      floatingSlidersFallback.style.height = '470px';
      floatingSlidersFallback.innerHTML =
        '<div class="floating-detached-head"><span>76 FACE &amp; BODY SLIDERS (DRAG / RESIZE)</span><div class="btn-row"><button type="button" data-act="collapse" class="btn btn-secondary btn-xs">−</button><button type="button" data-act="dock" class="btn btn-secondary btn-xs">Dock</button></div></div>';
      const body = document.createElement('div');
      body.className = 'floating-detached-body';
      body.appendChild(dom.faceChannelCard);
      floatingSlidersFallback.appendChild(body);
      floatingSlidersFallback.querySelector('[data-act="dock"]').addEventListener('click', dockFloatingSlidersFallback);
      floatingSlidersFallback.querySelector('[data-act="collapse"]').addEventListener('click', (ev) => {
        const c = floatingSlidersFallback.classList.toggle('collapsed');
        ev.currentTarget.textContent = c ? '+' : '−';
      });
      makeFloatingDraggable(floatingSlidersFallback, floatingSlidersFallback.querySelector('.floating-detached-head'));
      document.body.appendChild(floatingSlidersFallback);
      if (dom.detachSlidersBtn) dom.detachSlidersBtn.textContent = 'Dock Sliders';
      return;
    }

    detachedSlidersWin = pop;
    pop.document.open();
    pop.document.write(
      `<!DOCTYPE html><html><head><title>CRT-XY // 66 Face &amp; Body Sliders</title><link rel="stylesheet" href="/styles.css"></head><body class="detached-popup-body">` +
        `<div class="face-popout-head"><strong>CRT-XY · 66 Live Sliders (Right-Click to Link)</strong>` +
        `<button type="button" id="popDockSlidersBtn" class="btn btn-secondary btn-xs">Dock Back</button></div>` +
        `</body></html>`
    );
    pop.document.close();
    pop.document.adoptNode(dom.faceChannelCard);
    pop.document.body.appendChild(dom.faceChannelCard);
    pop.document.getElementById('popDockSlidersBtn').addEventListener('click', () => {
      dockDetachedSlidersBack();
      pop.close();
    });
    pop.document.addEventListener('pointerdown', (e) => {
      if (!dom.sliderContextMenu.classList.contains('hidden') && !dom.sliderContextMenu.contains(e.target)) {
        closeSliderContextMenu();
      }
    });
    attachShiftPrecisionSliders(pop.document);
    pop.addEventListener('beforeunload', () => dockDetachedSlidersBack());
    if (dom.detachSlidersBtn) dom.detachSlidersBtn.textContent = 'Dock Sliders Window';
    showBanner('66 Face & Body Sliders opened in separate resizable window');
  };

  const setFacePopoutOpen = (open) => {
    if (open) {
      dom.popoutCamSlot.appendChild(dom.faceCamBlock);
      dom.popoutChannelsSlot.appendChild(dom.faceChannelCard);
      dom.facePopoutModal.classList.remove('hidden');
      dom.expandFaceChannelsBtn.textContent = 'Window Open';
    } else {
      dom.faceTabCamHost.appendChild(dom.faceCamBlock);
      dom.faceTabChannelsHost.appendChild(dom.faceChannelCard);
      dom.facePopoutModal.classList.add('hidden');
      dom.expandFaceChannelsBtn.textContent = 'Both';
    }
  };

  dom.expandFaceChannelsBtn.addEventListener('click', () => {
    const isClosed = dom.facePopoutModal.classList.contains('hidden');
    setFacePopoutOpen(isClosed);
  });
  if (dom.detachCamBtn) {
    dom.detachCamBtn.addEventListener('click', openDetachedCamWindow);
  }
  if (dom.detachSlidersBtn) {
    dom.detachSlidersBtn.addEventListener('click', openDetachedSlidersWindow);
  }
  window.addEventListener('beforeunload', () => {
    if (detachedCamWin && !detachedCamWin.closed) detachedCamWin.close();
    if (detachedSlidersWin && !detachedSlidersWin.closed) detachedSlidersWin.close();
  });
  dom.closeFacePopoutBtn.addEventListener('click', () => setFacePopoutOpen(false));
  dom.facePopoutModal.addEventListener('click', (e) => {
    if (e.target === dom.facePopoutModal) setFacePopoutOpen(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dom.facePopoutModal.classList.contains('hidden')) {
      setFacePopoutOpen(false);
    }
  });
  dom.clearAllLinksBtn.addEventListener('click', () => {
    modulator.clearAll();
    refreshModulationBadges();
    recordUndoStep('Clear All Links');
    showBanner('Cleared all Face/Body parameter links');
  });

  if (dom.saveFaceRigBtn && dom.faceRigNameInput) {
    const saveCurrentFaceRig = async () => {
      const links = modulator.exportLinksMap();
      if (Object.keys(links).length === 0) {
        showBanner('Configure at least one Face/Body slider link before saving a rig.');
        return;
      }
      const name = dom.faceRigNameInput.value.trim();
      if (!name) return;
      const exists = faceRigStore.rigs.some((r) => r.name.toLowerCase() === name.toLowerCase());
      if (exists) {
        const ok = await requestPresetConfirm({
          title: 'Overwrite Motion Rig',
          message: `A motion link preset named "${name}" already exists. Overwrite it?`,
          okLabel: 'Overwrite',
          danger: false
        });
        if (!ok) return;
      }
      faceRigStore.saveRig(name, links);
      saveDesktopConfig();
      dom.faceRigNameInput.value = '';
      renderFaceRigList();
      showBanner(`Saved Motion Rig: ${name} (${Object.keys(links).length} link${Object.keys(links).length === 1 ? '' : 's'})`);
    };
    dom.saveFaceRigBtn.addEventListener('click', saveCurrentFaceRig);
    dom.faceRigNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveCurrentFaceRig();
      }
    });
  }

  const setCameraRecUi = (active) => {
    dom.faceTabRecDot?.classList.toggle('hidden', !active);
    dom.faceCamRecBtn?.classList.toggle('hidden', !active);
  };
  if (dom.faceCamRecBtn) {
    dom.faceCamRecBtn.addEventListener('click', () => {
      if (tracker.cameraRunning) dom.faceCamToggleBtn.click();
    });
  }

  const updateCalibrationButtons = () => {
    const calibrated = Boolean(tracker.calibration);
    if (dom.faceCalibrateZeroBtn) {
      dom.faceCalibrateZeroBtn.textContent = calibrated ? 'Zero Center ✓' : 'Set Zero Center';
      dom.faceCalibrateZeroBtn.classList.toggle('btn-accent', calibrated);
    }
    dom.faceClearZeroBtn?.classList.toggle('hidden', !calibrated);
  };
  if (dom.faceCalibrateZeroBtn) {
    dom.faceCalibrateZeroBtn.addEventListener('click', () => {
      const ok = tracker.calibrateZero();
      updateCalibrationButtons();
      if (ok) {
        for (const [chId, entry] of channelDomMap.entries()) {
          const val = tracker.signals[chId] ?? (entry.ch?.bipolar ? 0.5 : 0);
          entry.sliderEl.value = val.toFixed(2);
          entry.valEl.textContent = formatTrackingSignalValue(entry.ch, val);
        }
        showBanner('Zero Pose Calibrated — current facing orientation is now 0.00');
      } else {
        showBanner('Start Camera Tracking and face the camera first to calibrate Zero Center', 3600);
      }
    });
  }
  if (dom.faceClearZeroBtn) {
    dom.faceClearZeroBtn.addEventListener('click', () => {
      tracker.clearCalibration();
      updateCalibrationButtons();
      showBanner('Zero Pose Calibration Cleared (raw camera center)');
    });
  }

  dom.faceCamToggleBtn.addEventListener('click', async () => {
    if (tracker.cameraRunning) {
      tracker.stopCamera();
      setCameraRecUi(false);
      if (state.bgVideoEnabled) {
        state.bgVideoEnabled = false;
        updateBgVideoUi();
      }
      dom.faceCamToggleBtn.textContent = 'Start Camera Tracking';
      dom.faceCamStatus.textContent = 'CAM OFF · DRAG ANY SLIDER TO PREVIEW';
      if (detachedCamVideo) detachedCamVideo.srcObject = null;
      if (detachedCamWin && !detachedCamWin.closed) {
        const b = detachedCamWin.document.getElementById('popToggleCamBtn');
        if (b) b.textContent = 'Start Cam';
      }
      drawFaceCamPreviewOverlay();
      return;
    }
    dom.faceCamStatus.textContent = 'REQUESTING CAMERA & LOADING MODELS...';
    const ok = await tracker.startCamera(dom.faceCamVideo, dom.faceCamSelect.value);
    if (ok) {
      await populateFaceCameras();
      setCameraRecUi(true);
      dom.faceCamToggleBtn.textContent = 'Stop Camera Tracking';
      const camName = tracker.activeCameraLabel || 'Webcam';
      dom.faceCamStatus.textContent = `LIVE (${camName}) · TRACKING SIGNALS`;
      if (detachedCamVideo && dom.faceCamVideo.srcObject) {
        detachedCamVideo.srcObject = dom.faceCamVideo.srcObject;
        detachedCamVideo.play?.().catch(() => {});
      }
      if (detachedCamWin && !detachedCamWin.closed) {
        const b = detachedCamWin.document.getElementById('popToggleCamBtn');
        if (b) b.textContent = 'Stop Cam';
      }
      showBanner(`Tracking Active: ${camName}`);
    } else {
      setCameraRecUi(false);
      const reason = tracker.modelError || 'Camera could not be started (check permissions or device in use).';
      dom.faceCamStatus.textContent = `CAM BLOCKED: ${reason}`;
      logConsoleEntry('error', 'Camera', reason);
      showBanner(reason, 4800);
    }
  });
  dom.faceCamSelect.addEventListener('change', async () => {
    try { window.localStorage?.setItem(FACE_CAM_PREF_KEY, dom.faceCamSelect.value || ''); } catch {}
    if (!tracker.cameraRunning) return;
    dom.faceCamStatus.textContent = 'SWITCHING CAMERA...';
    const ok = await tracker.startCamera(dom.faceCamVideo, dom.faceCamSelect.value);
    if (ok) {
      setCameraRecUi(true);
      const camName = tracker.activeCameraLabel || 'Webcam';
      dom.faceCamStatus.textContent = `LIVE (${camName}) · TRACKING SIGNALS`;
      if (detachedCamVideo && dom.faceCamVideo.srcObject) {
        detachedCamVideo.srcObject = dom.faceCamVideo.srcObject;
        detachedCamVideo.play?.().catch(() => {});
      }
    } else {
      setCameraRecUi(false);
      const reason = tracker.modelError || 'Selected camera could not start.';
      dom.faceCamToggleBtn.textContent = 'Start Camera Tracking';
      dom.faceCamStatus.textContent = `CAM BLOCKED: ${reason}`;
      logConsoleEntry('error', 'Camera', reason);
      showBanner(reason, 4800);
    }
  });

  // Right-click menu controls
  dom.ctxCloseBtn.addEventListener('click', closeSliderContextMenu);
  dom.ctxSearchInput.addEventListener('input', populateContextTargetOptions);
  dom.ctxTargetSelect.addEventListener('change', updateContextJumpButton);
  if (dom.ctxJumpTabBtn) {
    dom.ctxJumpTabBtn.addEventListener('click', () => {
      if (!contextJumpTarget) return;
      const { tab, el } = contextJumpTarget;
      // Switch active rack tab cleanly and restore rack if collapsed
      if (dom.mainWorkspace?.classList.contains('rack-collapsed')) {
        dom.mainWorkspace.classList.remove('rack-collapsed');
        if (dom.toggleRackBtn) {
          dom.toggleRackBtn.textContent = 'Hide Rack';
          dom.toggleRackBtn.classList.remove('btn-accent');
        }
      }
      if (tab !== 'face' && !dom.facePopoutModal.classList.contains('hidden')) {
        setFacePopoutOpen(false);
      }
      const tabs = Array.from(document.querySelectorAll('.rack-tab'));
      const panes = Array.from(document.querySelectorAll('.tab-pane'));
      tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
      panes.forEach((p) => p.classList.toggle('active', p.dataset.pane === tab));
      closeSliderContextMenu();
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.remove('jump-flash');
        void el.offsetWidth;
        el.classList.add('jump-flash');
      }
      window.focus();
    });
  }
  dom.ctxDepthSlider.addEventListener('input', () => {
    const d = Number(dom.ctxDepthSlider.value);
    dom.ctxDepthVal.textContent = fmtSignedDec(d);
  });
  if (dom.ctxSensitivitySlider && dom.ctxSensitivityVal) {
    dom.ctxSensitivitySlider.addEventListener('input', () => {
      dom.ctxSensitivityVal.textContent = `${fmtDec(dom.ctxSensitivitySlider.value)}x`;
    });
    dom.ctxSensitivitySlider.addEventListener('dblclick', () => {
      dom.ctxSensitivitySlider.value = '1';
      dom.ctxSensitivityVal.textContent = '1.00x';
    });
  }
  if (dom.ctxSmoothSlider && dom.ctxSmoothVal) {
    dom.ctxSmoothSlider.addEventListener('input', () => {
      dom.ctxSmoothVal.textContent = fmtPctDec(dom.ctxSmoothSlider.value);
    });
    dom.ctxSmoothSlider.addEventListener('dblclick', () => {
      dom.ctxSmoothSlider.value = '0.25';
      dom.ctxSmoothVal.textContent = '25%';
    });
  }

  const applyContextAssignment = () => {
    if (!contextTarget) return;
    const chosenVal = dom.ctxTargetSelect.value;
    if (!chosenVal) return;
    const rawAmt = Number(dom.ctxDepthSlider.value);
    const amount = Number.isFinite(rawAmt) ? rawAmt : 0.75;
    const rawSens = dom.ctxSensitivitySlider ? Number(dom.ctxSensitivitySlider.value) : 1.0;
    const sensitivity = Number.isFinite(rawSens) && rawSens > 0 ? rawSens : 1.0;
    const smooth = dom.ctxSmoothSlider ? Number(dom.ctxSmoothSlider.value) : 0.25;
    const invert = dom.ctxInvertToggle.checked;

    if (contextTarget.mode === 'assign-channel-to-param') {
      modulator.assignLink(contextTarget.paramKey, chosenVal, { amount, sensitivity, smooth, invert });
      const ch = resolveTrackingChannel(chosenVal);
      const meta = sliderMetaMap.get(contextTarget.paramKey);
      showBanner(`Linked ${ch ? ch.label : chosenVal} → ${meta ? meta.label : contextTarget.paramKey} (${fmtDec(sensitivity)}x)`);
    } else {
      modulator.assignLink(chosenVal, contextTarget.channelId, { amount, sensitivity, smooth, invert });
      const ch = resolveTrackingChannel(contextTarget.channelId);
      const meta = sliderMetaMap.get(chosenVal);
      showBanner(`Linked ${ch ? ch.label : contextTarget.channelId} → ${meta ? meta.label : chosenVal} (${fmtDec(sensitivity)}x)`);
    }
    refreshModulationBadges();
    recordUndoStep('Assign Motion Link');
    closeSliderContextMenu();
  };

  dom.ctxAssignBtn.addEventListener('click', applyContextAssignment);
  dom.ctxTargetSelect.addEventListener('dblclick', applyContextAssignment);
  dom.ctxUnlinkBtn.addEventListener('click', () => {
    if (!contextTarget) return;
    if (contextTarget.mode === 'assign-channel-to-param') {
      modulator.clearLink(contextTarget.paramKey);
    } else {
      const targetParam = dom.ctxTargetSelect.value || modulator.getLinksForChannel(contextTarget.channelId)[0]?.paramKey;
      if (targetParam) modulator.clearLink(targetParam);
    }
    refreshModulationBadges();
    recordUndoStep('Remove Motion Link');
    closeSliderContextMenu();
    showBanner('Parameter link removed');
  });

  window.addEventListener('pointerdown', (e) => {
    if (!dom.sliderContextMenu.classList.contains('hidden') && !dom.sliderContextMenu.contains(e.target)) {
      closeSliderContextMenu();
    }
  });

  const screenWrap = dom.crtBezel.querySelector('.crt-screen-wrap');
  if (typeof ResizeObserver !== 'undefined' && screenWrap) {
    const ro = new ResizeObserver(() => syncCanvasSizes());
    ro.observe(screenWrap);
  }
  window.addEventListener('resize', () => {
    syncCanvasSizes();
    if (!dom.sliderContextMenu.classList.contains('hidden')) {
      const r = dom.sliderContextMenu.getBoundingClientRect();
      const w = dom.sliderContextMenu.ownerDocument.defaultView || window;
      clampPopupPosition(dom.sliderContextMenu, r.left, r.top, w);
    }
    if (floatingCamFallback) {
      const r = floatingCamFallback.getBoundingClientRect();
      clampPopupPosition(floatingCamFallback, r.left, r.top, window);
    }
    if (floatingSlidersFallback) {
      const r = floatingSlidersFallback.getBoundingClientRect();
      clampPopupPosition(floatingSlidersFallback, r.left, r.top, window);
    }
  });
  syncCanvasSizes();
  attachShiftPrecisionSliders(document);
  syncAllControlsFromState();
  renderUserPresetList();
  renderFaceRigList();
  rebuildTargetGeometry();

  // Restore last saved session if present; otherwise apply user's starred startup default preset
  const localSession = loadLocalLastSession();
  const hadLocalSession = Boolean(localSession);
  if (hadLocalSession) {
    applyLastSession(localSession);
  } else {
    const startupPreset = presetStore.resolveDefaultPreset();
    if (startupPreset) applyPreset(startupPreset, { silent: true });
  }
  resetUndoHistory();

  // Hydrate persistent desktop config from disk (survives port/cache changes across .bat launches)
  if (window.crtDesktop?.loadConfig) {
    window.crtDesktop.loadConfig().then((cfg) => {
      desktopHydrated = true;
      if (!cfg || typeof cfg !== 'object') {
        if (presetStore.userPresets.length > 0 || faceRigStore.rigs.length > 0 || presetStore.getDefaultPresetId() || hadLocalSession) {
          saveDesktopConfig();
        }
        return;
      }
      if (Array.isArray(cfg.userPresets) && cfg.userPresets.length > 0) {
        const existingNames = new Set(presetStore.userPresets.map((p) => p.name.toLowerCase()));
        let added = false;
        for (const p of cfg.userPresets) {
          if (p && p.name && !existingNames.has(p.name.toLowerCase())) {
            presetStore.userPresets.push(p);
            added = true;
          }
        }
        if (added) presetStore.persist();
      }
      if (Array.isArray(cfg.faceRigs) && cfg.faceRigs.length > 0) {
        const existingRigs = new Set(faceRigStore.rigs.map((r) => r.name.toLowerCase()));
        let addedRigs = false;
        for (const r of cfg.faceRigs) {
          if (r && r.name && !existingRigs.has(r.name.toLowerCase())) {
            faceRigStore.rigs.push(r);
            addedRigs = true;
          }
        }
        if (addedRigs) faceRigStore.persist();
      }
      if (cfg.midiMappings && typeof cfg.midiMappings === 'object' && Object.keys(midi.mappings).length === 0) {
        midi.mappings = cfg.midiMappings;
        midi.persist();
        refreshMidiUi(midi.getStatusSummary());
      }
      if (cfg.modLinks && typeof cfg.modLinks === 'object' && Object.keys(modulator.links).length === 0 && !cfg.lastSession) {
        modulator.setLinksMap(cfg.modLinks);
        refreshModulationBadges();
      }
      if (cfg.defaultPresetId && !presetStore.getDefaultPresetId()) {
        presetStore.setDefaultPresetId(cfg.defaultPresetId);
      }
      renderFactoryPresetList();
      renderUserPresetList();
      renderFaceRigList();

      const diskSession = cfg.lastSession && typeof cfg.lastSession === 'object' && cfg.lastSession.state ? cfg.lastSession : null;
      if (diskSession && (!localSession || (diskSession.savedAt || 0) >= (localSession.savedAt || 0))) {
        applyLastSession(diskSession);
        try { window.localStorage?.setItem(LAST_SESSION_KEY, JSON.stringify(diskSession)); } catch {}
      } else if (!localSession && !diskSession) {
        const diskStartup = presetStore.resolveDefaultPreset();
        if (diskStartup && state.activePresetId !== diskStartup.id) {
          applyPreset(diskStartup, { silent: true });
        }
      }
      if (undoStack.length === 0) resetUndoHistory();
    }).catch(() => {});
  }

  // Automatically restore user's previously saved audio file from IndexedDB paused (ready on Play click)
  loadPersistedAudioFile().then(async (saved) => {
    if (saved && saved.file) {
      audioEngine.setStoredFile(saved.file, saved.name);
      if (state.audioSource === 'file' || !hadLocalSession) {
        await switchAudioSource('file', { file: saved.file, autoplay: false });
        showBanner(`Track Ready (Paused): ${saved.name}`);
      } else if (dom.audioFileName) {
        dom.audioFileName.textContent = `${saved.name} (Paused · Click Play)`;
      }
    }
  });
  // Also pre-load last uploaded 3D .OBJ/.GLB or custom image asset if active when closed
  loadPersistedMedia('active_3d_file').then(async (saved3d) => {
    if (saved3d && saved3d.file && (state.targetId === '__uploaded_glb__' || state.targetId === '__uploaded_obj__')) {
      await handleObjFile(saved3d.file, { silent: true, skipPersist: true, skipLibrarySave: true });
    }
    await refresh3dLibraryUi();
  });
  loadPersistedMedia('active_image_file').then(async (savedImg) => {
    if (savedImg && savedImg.file && state.targetId === '__uploaded__' && !state.uploadedImage) {
      await handleImageFile(savedImg.file, { skipPersist: true, silent: true });
    }
  });
}

function computeZeroTickPct(el) {
  const min = Number(el.min === '' ? 0 : el.min);
  const max = Number(el.max === '' ? 100 : el.max);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
  if (min < 0 && max > 0) {
    return `${(((0 - min) / (max - min)) * 100).toFixed(2)}%`;
  }
  if (el.closest?.('.channel-row')?.classList?.contains('bipolar')) {
    return '50.00%';
  }
  return null;
}

function applyZeroTicks(doc) {
  if (!doc) return;
  const ranges = doc.querySelectorAll('input[type="range"]');
  for (const el of ranges) {
    const pct = computeZeroTickPct(el);
    el.classList.toggle('has-zero-tick', pct !== null);
    if (pct !== null) el.style.setProperty('--zero-pct', pct);
    else el.style.removeProperty('--zero-pct');
  }
}

function attachShiftPrecisionSliders(doc) {
  applyZeroTicks(doc);
  if (!doc || doc.__shiftPrecisionBound) return;
  doc.__shiftPrecisionBound = true;
  let activeDrag = null;
  const win = doc.defaultView || window;

  const restoreStep = (drag) => {
    if (!drag || !drag.el) return;
    if (drag.origStep === '') drag.el.removeAttribute('step');
    else drag.el.step = drag.origStep;
  };

  const cleanup = () => {
    if (!activeDrag) return;
    restoreStep(activeDrag);
    activeDrag = null;
  };

  doc.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || !e.target || e.target.tagName !== 'INPUT' || e.target.type !== 'range') return;
      const el = e.target;
      const min = Number(el.min || 0);
      const max = Number(el.max || 1);
      const rect = el.getBoundingClientRect();
      const origStep = el.getAttribute('step') ?? '';
      const rawStepNum = Number(origStep || 1);
      const isInt = origStep !== 'any' && rawStepNum >= 1 && Number.isInteger(rawStepNum) && Number.isInteger(min) && Number.isInteger(max);
      activeDrag = {
        el,
        min,
        max,
        width: Math.max(40, rect.width || 120),
        origStep,
        isInt,
        shiftMode: Boolean(e.shiftKey),
        lastX: e.clientX,
        preciseVal: Number(el.value)
      };
      if (e.shiftKey) {
        e.preventDefault();
        el.step = 'any';
        el.setPointerCapture?.(e.pointerId);
      }
    },
    true
  );

  win.addEventListener(
    'pointermove',
    (e) => {
      if (!activeDrag) return;
      const { el, min, max, width, isInt } = activeDrag;
      if (e.shiftKey && !activeDrag.shiftMode) {
        activeDrag.shiftMode = true;
        activeDrag.preciseVal = Number(el.value);
        activeDrag.lastX = e.clientX;
        el.step = 'any';
      } else if (!e.shiftKey && activeDrag.shiftMode) {
        activeDrag.shiftMode = false;
        restoreStep(activeDrag);
      }

      if (activeDrag.shiftMode) {
        e.preventDefault();
        const dx = e.clientX - activeDrag.lastX;
        activeDrag.lastX = e.clientX;
        const deltaVal = (dx / width) * (max - min) * 0.1; // 10x slower fine drag!
        activeDrag.preciseVal = Math.max(min, Math.min(max, activeDrag.preciseVal + deltaVal));
        const nextDisplay = isInt ? Math.round(activeDrag.preciseVal) : activeDrag.preciseVal;
        if (Number(el.value) !== nextDisplay) {
          el.value = String(nextDisplay);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      } else {
        activeDrag.lastX = e.clientX;
        activeDrag.preciseVal = Number(el.value);
      }
    },
    true
  );

  win.addEventListener('pointerup', cleanup, true);
  win.addEventListener('pointercancel', cleanup, true);
}

initUI();

let sweepCounter = 0;
let fpsLastTime = performance.now();
let prevFrameNow = performance.now();
let smoothFrameMs = 16.67;
let smoothCpuMs = 1.0;
let lastElectronMetricTime = 0;
let electronMetricsSupported = Boolean(window.crtDesktop?.getMetrics);
let cachedElectronMetrics = null;
let cachedCpuLabel = `${navigator.hardwareConcurrency || '?'}T`;
let cachedGpuName = renderer.getGpuInfo();
if (window.crtDesktop?.getInfo) {
  window.crtDesktop.getInfo().then((info) => {
    if (info?.cpuModel) cachedCpuLabel = info.cpuModel;
  }).catch(() => {});
}
let lastFaceDomSync = 0;
let lastHudDomSync = 0;
let lastVertexUi = -1;
const prevAudioLevels = { bass: 0, mid: 0, high: 0, volume: 0, kick: 0 };
let beamPhase = 0;
let glbAnimPhaseSec = 0;
let prevGridModHash = '';
let lastRenderSnapshot = null;
const outSpot = { active: false, x: 0, y: 0 };

function formatSweepRateLabel(rate) {
  return rate >= 1000 ? `${Math.round(rate / 1000)}kHz` : `${rate}Hz`;
}

function frame(nowMs) {
  requestAnimationFrame(frame);
  if (state.scopePaused) {
    prevFrameNow = nowMs;
    if (dom.cpuReadout) dom.cpuReadout.textContent = `CPU: IDLE (0ms)`;
    return;
  }
  const cpuStartMs = performance.now();

  const frameDeltaMs = Math.max(1.0, Math.min(200, nowMs - prevFrameNow));
  smoothFrameMs = smoothFrameMs * 0.88 + frameDeltaMs * 0.12;
  const rawDt = Math.max(0.001, Math.min(0.05, frameDeltaMs * 0.001));
  prevFrameNow = nowMs;
  const timeSec = nowMs * 0.001;
  const trackingSignals = tracker.update(nowMs);
  updateWaveAndAudioSignals(trackingSignals, nowMs, state, prevAudioLevels);
  if (tracker.cameraRunning || (detachedCamWin && !detachedCamWin.closed)) {
    drawFaceCamPreviewOverlay();
  }

  // Sync Face & Body visible sliders at ~30Hz only when Face & Body tab or Pop-out window is visible
  if (nowMs - lastFaceDomSync >= 33) {
    lastFaceDomSync = nowMs;
    const facePaneActive =
      !dom.facePopoutModal.classList.contains('hidden') ||
      Boolean(detachedSlidersWin && !detachedSlidersWin.closed) ||
      Boolean(floatingSlidersFallback) ||
      document.querySelector('.tab-pane[data-pane="face"]')?.classList.contains('active');
    if (facePaneActive) {
      for (const [chId, entry] of channelDomMap.entries()) {
        if (entry.rowEl.classList.contains('hidden')) continue;
        const val = trackingSignals[chId] ?? (entry.ch?.bipolar ? 0.5 : 0);
        if (Math.abs(Number(entry.sliderEl.value) - val) > 0.004) {
          entry.sliderEl.value = val.toFixed(2);
          entry.valEl.textContent = formatTrackingSignalValue(entry.ch, val);
        }
      }
    }
  }

  // Only allocate/evaluate modulated runtime state when enabled Face/Body parameter links exist
  let hasLinks = false;
  for (const k in modulator.links) {
    if (modulator.links[k]?.enabled !== false) {
      hasLinks = true;
      break;
    }
  }
  const runtimeState = hasLinks ? modulator.evaluateState(state, trackingSignals, sliderBounds, rawDt) : state;
  if (hasLinks) {
    syncAudioEngineFromState(runtimeState);
    for (const paramKey in modulator.links) {
      if (modulator.links[paramKey]?.enabled === false) continue;
      const meta = sliderMetaMap.get(paramKey);
      const outEl = meta ? document.getElementById(meta.outId) : null;
      if (meta && outEl) {
        const liveVal = runtimeState[paramKey];
        outEl.textContent = meta.fmt(liveVal);
        const bounds = sliderBounds[paramKey];
        if (meta.rowEl && bounds && bounds.max > bounds.min) {
          const span = bounds.max - bounds.min;
          const basePct = Math.max(0, Math.min(100, ((Number(state[paramKey]) - bounds.min) / span) * 100));
          const livePct = Math.max(0, Math.min(100, ((Number(liveVal) - bounds.min) / span) * 100));
          const loPct = Math.min(basePct, livePct);
          const hiPct = Math.max(basePct, livePct);
          meta.rowEl.style.setProperty('--mod-live', `${livePct.toFixed(1)}%`);
          meta.rowEl.style.setProperty('--mod-lo', `${loPct.toFixed(1)}%`);
          meta.rowEl.style.setProperty('--mod-hi', `${hiPct.toFixed(1)}%`);
        }
      }
    }
  }

  const gridHash = `${runtimeState.gridOpacity.toFixed(2)}:${runtimeState.gridDivisions}`;
  if ((modulator.getLink('gridOpacity') || modulator.getLink('gridDivisions')) && gridHash !== prevGridModHash) {
    prevGridModHash = gridHash;
    redrawGraticule(runtimeState);
  }

  // Real-time animated .GLB mesh update (transform hierarchy, skeletal skinning, morph targets)
  if (
    state.targetId === '__gnm_live_face__' &&
    gnmClient.connected &&
    tracker.cameraRunning
  ) {
    const bs = {};
    for (const ch of FACE_BODY_CHANNELS) {
      if (!ch.bipolar && (ch.category === 'mouth' || ch.category === 'eyes' || ch.category === 'face')) {
        const v = trackingSignals[ch.id];
        if (typeof v === 'number' && v > 0) bs[ch.id] = v;
      }
    }
    if (Array.isArray(tracker.latestFaceBlendshapes)) {
      for (const item of tracker.latestFaceBlendshapes) {
        if (item && item.categoryName) bs[item.categoryName] = item.score || 0;
      }
    }
    const pitch = -((trackingSignals.headPitchAxis ?? 0.5) - 0.5) * 1.4;
    const yaw = -((trackingSignals.headYawAxis ?? 0.5) - 0.5) * 1.5;
    const roll = ((trackingSignals.headRollAxis ?? 0.5) - 0.5) * 1.2;
    gnmClient.sendTrackingPose({
      blendshapes: bs,
      pose: { pitch, yaw, roll },
      exprGain: Number(runtimeState.gnmExprGain) || 1.65,
      mirrorLR: state.gnmMirrorLR !== false,
      nowMs
    });
    if (gnmClient.target && activeTarget !== gnmClient.target) {
      activeTarget = gnmClient.target;
    }
  } else if (
    state.uploadedGlb &&
    state.targetId === '__uploaded_glb__' &&
    state.uploadedGlb.scene.animations.length > 0 &&
    activeTarget?._sampleVA
  ) {
    if (state.glbAnimPlaying) {
      glbAnimPhaseSec += rawDt * (Number(runtimeState.glbSpeed) ?? 1.0);
    }
    updateGlbScopeTargetPositions(state.uploadedGlb.scene, activeTarget, state.glbClipIdx || 0, glbAnimPhaseSec);
  }

  // Continuous high-kHz Analog Sweep (500..100k) OR Sub-stepped phosphor sweep
  const targetRate = Number(runtimeState.targetFps) || 100000;
  const isContinuousAnalog = targetRate >= 500;
  const subSteps = isContinuousAnalog ? 1 : Math.max(1, Math.min(3, Math.round(rawDt * targetRate)));
  const subDt = rawDt / subSteps;

  let latestAudio = null;
  let lastVertexCount = 0;

  for (let step = 0; step < subSteps; step += 1) {
    const subTimeSec = timeSec - (subSteps - 1 - step) * subDt;
    const stepPhaseAdvance = Math.min(0.92, Math.max(0.001, subDt * (runtimeState.tracerSpeed ?? 12.0) * 0.28));
    beamPhase = (beamPhase + stepPhaseAdvance) % 1;
    const audioSample = audioEngine.sample(subTimeSec);
    latestAudio = audioSample;

    lastVertexCount = computeDistortedScopeBuffers({
      target: activeTarget,
      audio: audioSample,
      timeSec: subTimeSec,
      beamPhase,
      phaseStep: stepPhaseAdvance,
      params: runtimeState,
      outPosX,
      outPosY,
      outEnergy,
      outJump,
      outSpot
    });

    const renderPayload = {
      posX: outPosX,
      posY: outPosY,
      energy: outEnergy,
      jump: outJump,
      vertexCount: lastVertexCount,
      spot: outSpot,
      skipComposite: step < subSteps - 1,
      timeSec: subTimeSec,
      pulse: audioSample.transient || audioSample.bass * 0.5,
      params: runtimeState,
      bgVideoEl:
        runtimeState.bgVideoEnabled && dom.faceCamVideo && dom.faceCamVideo.readyState >= 2
          ? dom.faceCamVideo
          : null
    };
    renderer.render(renderPayload);
    if (step === subSteps - 1) lastRenderSnapshot = renderPayload;
    sweepCounter += 1;
  }

  if (latestAudio) {
    prevAudioLevels.bass = Math.max(0, Math.min(1, Number(latestAudio.bass) || 0));
    prevAudioLevels.mid = Math.max(0, Math.min(1, Number(latestAudio.mid) || 0));
    prevAudioLevels.high = Math.max(0, Math.min(1, Number(latestAudio.high) || 0));
    prevAudioLevels.volume = Math.max(
      0,
      Math.min(1, Number(latestAudio.energy ?? (Number(latestAudio.rms) || 0) * 1.45) || 0)
    );
    prevAudioLevels.kick = Math.max(
      0,
      Math.min(1, Number(latestAudio.transient || latestAudio.kick || latestAudio.bass * 0.85) || 0)
    );
  }

  // Throttle secondary DOM/2D-canvas HUD updates to ~20Hz so GPU compositor stays layout-free
  if (nowMs - lastHudDomSync >= 50) {
    lastHudDomSync = nowMs;
    const soundPaneActive = document.querySelector('.tab-pane[data-pane="sound"]')?.classList.contains('active');
    if (synthWaveCtx && soundPaneActive) {
      drawSynthWaveVisualizer(timeSec, runtimeState);
    }
    if (latestAudio) {
      dom.bassMeter.style.transform = `scaleX(${Math.max(0, Math.min(1, latestAudio.bass)).toFixed(3)})`;
      dom.midMeter.style.transform = `scaleX(${Math.max(0, Math.min(1, latestAudio.mid)).toFixed(3)})`;
      dom.highMeter.style.transform = `scaleX(${Math.max(0, Math.min(1, latestAudio.high)).toFixed(3)})`;
      drawMiniXyPreview(latestAudio);
      if (eqSpecCtx && soundPaneActive) {
        drawEqSpectrumVisualizer(latestAudio, runtimeState);
      }
    }
    const transport = audioEngine.getTransportState();
    if (transport && transport.duration > 0) {
      dom.audioScrubSlider.value = String(transport.currentTime / transport.duration);
    }
    if (dom.topAudioPlayBtn) {
      const isPlaying =
        state.audioSource === 'file'
          ? Boolean(transport?.playing)
          : state.audioSource === 'synth'
            ? Boolean(state.synthSpeakerOn)
            : true;
      const nextText = isPlaying ? '⏸ Audio' : '▶ Play';
      if (dom.topAudioPlayBtn.textContent !== nextText) {
        dom.topAudioPlayBtn.textContent = nextText;
        dom.topAudioPlayBtn.classList.toggle('btn-accent', isPlaying);
      }
    }
    if (lastVertexCount !== lastVertexUi) {
      lastVertexUi = lastVertexCount;
      dom.vertexReadout.textContent = `${lastVertexCount} PTS`;
    }
  }

  const cpuFrameMs = Math.max(0.05, performance.now() - cpuStartMs);
  smoothCpuMs = smoothCpuMs * 0.85 + cpuFrameMs * 0.15;

  if (nowMs - fpsLastTime >= 400) {
    const hz = Math.round(1000 / Math.max(1, smoothFrameMs));
    dom.fpsReadout.textContent = isContinuousAnalog ? `${formatSweepRateLabel(targetRate)} // ${hz} FPS` : `${hz} FPS`;

    if (electronMetricsSupported && window.crtDesktop?.getMetrics && nowMs - lastElectronMetricTime >= 800) {
      lastElectronMetricTime = nowMs;
      window.crtDesktop.getMetrics()
        .then((m) => { cachedElectronMetrics = m; })
        .catch(() => { electronMetricsSupported = false; });
    }

    if (dom.cpuReadout) {
      const budgetPct = Math.min(999, Math.round((smoothCpuMs / 16.67) * 100));
      dom.cpuReadout.textContent = cachedElectronMetrics
        ? `CPU: ${cachedElectronMetrics.appCpuPercent}% · ${smoothCpuMs.toFixed(1)}ms`
        : `CPU: ${smoothCpuMs.toFixed(1)}ms (${budgetPct}%)`;
      dom.cpuReadout.title = `CPU Node: ${cachedCpuLabel} · Frame DSP+JS ${smoothCpuMs.toFixed(2)}ms`;
    }
    if (dom.gpuReadout) {
      const gpuMsText = renderer.lastGpuMs != null ? ` · ${renderer.lastGpuMs.toFixed(1)}ms` : '';
      const gpuProcText = cachedElectronMetrics && cachedElectronMetrics.gpuProcPercent > 0 ? ` (${cachedElectronMetrics.gpuProcPercent}%)` : '';
      dom.gpuReadout.textContent = `GPU: ${cachedGpuName}${gpuMsText}${gpuProcText}`;
      dom.gpuReadout.title = `GPU Node: ${cachedGpuName}${gpuMsText}`;
    }

    sweepCounter = 0;
    fpsLastTime = nowMs;
  }
}

requestAnimationFrame(frame);
