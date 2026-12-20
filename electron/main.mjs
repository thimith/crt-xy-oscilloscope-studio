import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, desktopCapturer, ipcMain, Menu, screen, session } from 'electron';
import { startScopeServer } from '../server.mjs';
import { initDesktopUpdater } from './updater.mjs';
import { ensureGnmBridgeRunning, stopGnmBridge } from '../scripts/gnmLauncher.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PRELOAD_PATH = path.join(__dirname, 'preload.cjs');

// Pro VJ flags: never throttle WebGL/Audio/Camera loops across multi-monitor or unfocused decks
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow = null;
let projectorWindow = null;
let serverHandle = null;
let updaterApi = null;

function sendToMain(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function getSecondaryDisplay() {
  const displays = screen.getAllDisplays();
  if (displays.length <= 1) return null;
  const primaryId = screen.getPrimaryDisplay().id;
  return displays.find((d) => d.id !== primaryId) || displays[1];
}

function configurePermissions() {
  const ses = session.defaultSession;
  if (!ses) return;
  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed = ['media', 'midi', 'midiSysex', 'display-capture', 'fullscreen', 'window-management'];
    callback(allowed.includes(permission));
  });
  ses.setPermissionCheckHandler((_wc, permission) => {
    const allowed = ['media', 'midi', 'midiSysex', 'fullscreen'];
    return allowed.includes(permission);
  });
  if (typeof ses.setDisplayMediaRequestHandler === 'function') {
    ses.setDisplayMediaRequestHandler(
      async (_request, callback) => {
        try {
          const sources = await desktopCapturer.getSources({ types: ['screen'] });
          callback({
            video: sources[0],
            audio: process.platform === 'win32' ? 'loopback' : undefined
          });
        } catch {
          callback(process.platform === 'win32' ? { audio: 'loopback' } : null);
        }
      },
      process.platform === 'darwin' ? { useSystemPicker: true } : undefined
    );
  }
}

function attachWindowOpenPolicy(win) {
  win.webContents.setWindowOpenHandler(({ frameName }) => {
    const isProjector = frameName === 'crt_xy_projector_out';
    const isSliders = frameName === 'crt_xy_sliders_alone';
    const isCam = frameName === 'crt_xy_cam_alone';
    const extDisplay = isProjector ? getSecondaryDisplay() : null;

    const bounds = extDisplay
      ? {
          x: extDisplay.bounds.x,
          y: extDisplay.bounds.y,
          width: extDisplay.bounds.width,
          height: extDisplay.bounds.height
        }
      : isSliders
        ? { width: 780, height: 500 }
        : isCam
          ? { width: 520, height: 430 }
          : { width: 1080, height: 720 };

    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...bounds,
        backgroundColor: '#05080c',
        autoHideMenuBar: true,
        frame: isProjector && Boolean(extDisplay) ? false : true,
        fullscreen: isProjector && Boolean(extDisplay),
        webPreferences: {
          preload: PRELOAD_PATH,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false
        }
      }
    };
  });

  win.webContents.on('did-create-window', (childWin, details) => {
    childWin.setMenuBarVisibility(false);
    if (details.frameName === 'crt_xy_projector_out') {
      projectorWindow = childWin;
      childWin.on('closed', () => {
        if (projectorWindow === childWin) projectorWindow = null;
      });
    }
  });
}

async function createStudioWindow() {
  const isSmoke = process.argv.includes('--smoke-test');
  const portPref = isSmoke ? 0 : Number(process.env.ELECTRON_PORT || 4175);
  serverHandle = await startScopeServer({ port: portPref, host: '127.0.0.1' });

  configurePermissions();
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1520,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: 'CRT-XY // Oscilloscope Art Studio',
    backgroundColor: '#0b0e12',
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  attachWindowOpenPolicy(mainWindow);
  mainWindow.webContents.on('console-message', (event, legacyLevel, legacyMessage, legacyLine, legacySource) => {
    const level = event?.level !== undefined ? event.level : legacyLevel;
    const message = event?.message !== undefined ? event.message : legacyMessage;
    const line = event?.lineNumber !== undefined ? event.lineNumber : legacyLine;
    const sourceId = event?.sourceId !== undefined ? event.sourceId : legacySource;
    if (!message || /Electron Security Warning/i.test(message)) return;
    const numLevel = typeof level === 'string' ? ({ error: 3, warning: 2, warn: 2 }[level] ?? 1) : Number(level);
    const tag = numLevel >= 3 ? '[CRT-ERR]' : numLevel === 2 ? '[CRT-WARN]' : '[CRT-LOG]';
    if (numLevel >= 2 || String(message).startsWith('[CRT')) {
      const src = sourceId ? `${path.basename(sourceId)}:${line || 0}` : 'renderer';
      const fn = numLevel >= 3 ? console.error : numLevel === 2 ? console.warn : console.log;
      fn(`${tag} (${src}) ${message}`);
    }
  });
  mainWindow.webContents.on('before-input-event', (event, input) => {
    const isDevToolsShortcut =
      input.type === 'keyDown' &&
      (input.key === 'F12' || ((input.control || input.meta) && input.shift && input.key.toUpperCase() === 'I'));
    if (isDevToolsShortcut) {
      event.preventDefault();
      if (mainWindow.webContents.isDevToolsOpened()) mainWindow.webContents.closeDevTools();
      else mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
  });
  await mainWindow.loadURL(serverHandle.url);

  updaterApi = await initDesktopUpdater(
    app,
    (status) => {
      sendToMain('desktop:updateStatus', status);
    },
    {
      reloadMainWindow: () => {
        stopGnmBridge();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.reloadIgnoringCache();
        }
      }
    }
  );

  if (process.argv.includes('--smoke-test')) {
    const res = await mainWindow.webContents.executeJavaScript(`(async () => {
      const uiOk = Boolean(window.crtDesktop?.isElectron && document.getElementById("scopeCanvas") && document.getElementById("projectorOutBtn") && document.getElementById("midiLearnBtn"));
      const sysBtn = document.querySelector('[data-audio-source="system"]');
      sysBtn?.click();
      let sysText = "";
      let sysActive = false;
      for (let i = 0; i < 20; i += 1) {
        await new Promise((r) => setTimeout(r, 200));
        sysActive = Boolean(sysBtn?.classList.contains("active"));
        sysText = document.getElementById("systemAudioStatus")?.textContent || "";
        if (sysText.startsWith("LIVE:") || !sysActive) break;
      }
      const banner = document.getElementById("bannerMsg")?.textContent || "";
      document.querySelector('[data-audio-source="synth"]')?.click();
      return { uiOk, sysActive, sysText, banner };
    })()`);
    const ok = Boolean(res?.uiOk && res?.sysActive);
    console.log(`ELECTRON_SMOKE_OK=${ok} SYS_ACTIVE=${res?.sysActive} SYS_TEXT=${JSON.stringify(res?.sysText)} BANNER=${JSON.stringify(res?.banner)} URL=${serverHandle.url}`);
    if (serverHandle?.server) serverHandle.server.close();
    app.exit(ok ? 0 : 1);
    return;
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (projectorWindow && !projectorWindow.isDestroyed()) {
      projectorWindow.close();
    }
  });
}

ipcMain.handle('desktop:getInfo', () => {
  const displays = screen.getAllDisplays().map((d, idx) => ({
    index: idx + 1,
    id: d.id,
    primary: d.id === screen.getPrimaryDisplay().id,
    width: d.bounds.width,
    height: d.bounds.height
  }));
  const cpus = os.cpus();
  return {
    isElectron: true,
    isPackaged: app.isPackaged,
    version: app.getVersion(),
    platform: process.platform,
    cpuModel: cpus?.[0]?.model?.replace(/\(R\)|\(TM\)|CPU|@.*$/gi, '').trim() || `${process.arch} CPU`,
    cpuCores: cpus?.length || 1,
    displays
  };
});

ipcMain.handle('desktop:getMetrics', () => {
  const metrics = app.getAppMetrics();
  let appCpu = 0;
  let gpuCpu = 0;
  for (const m of metrics) {
    const pct = m?.cpu?.percentCPUUsage || 0;
    appCpu += pct;
    if (m.type === 'GPU') gpuCpu += pct;
  }
  return {
    appCpuPercent: Math.round(appCpu * 10) / 10,
    gpuProcPercent: Math.round(gpuCpu * 10) / 10
  };
});

ipcMain.handle('desktop:loadConfig', async () => {
  const cfgPath = path.join(app.getPath('userData'), 'vj-studio-config.json');
  try {
    const raw = await fs.readFile(cfgPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
});

function writeDesktopConfigSync(cfg) {
  const userDir = app.getPath('userData');
  const cfgPath = path.join(userDir, 'vj-studio-config.json');
  try {
    fsSync.mkdirSync(userDir, { recursive: true });
    fsSync.writeFileSync(cfgPath, JSON.stringify(cfg || {}, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

ipcMain.handle('desktop:saveConfig', async (_ev, cfg) => {
  const userDir = app.getPath('userData');
  const cfgPath = path.join(userDir, 'vj-studio-config.json');
  try {
    await fs.mkdir(userDir, { recursive: true });
    await fs.writeFile(cfgPath, JSON.stringify(cfg || {}, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
});

ipcMain.on('desktop:saveConfigSync', (ev, cfg) => {
  ev.returnValue = writeDesktopConfigSync(cfg);
});

ipcMain.handle('desktop:checkUpdates', async () => {
  if (!updaterApi) return { state: 'error', message: 'Updater uninitialized' };
  return updaterApi.checkForUpdates();
});

ipcMain.handle('desktop:installUpdate', async () => {
  if (!updaterApi) return false;
  return updaterApi.installUpdate();
});

ipcMain.handle('desktop:reloadApp', () => {
  stopGnmBridge();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.reloadIgnoringCache();
    return true;
  }
  return false;
});

ipcMain.handle('desktop:moveProjectorToExternalDisplay', () => {
  if (!projectorWindow || projectorWindow.isDestroyed()) return false;
  const ext = getSecondaryDisplay();
  if (!ext) {
    projectorWindow.setFullScreen(!projectorWindow.isFullScreen());
    return true;
  }
  projectorWindow.setBounds(ext.bounds);
  projectorWindow.setFullScreen(true);
  return true;
});

ipcMain.handle('desktop:startGnmBridge', () => {
  return ensureGnmBridgeRunning({ rootDir: path.resolve(__dirname, '..') });
});

app.on('will-quit', () => {
  stopGnmBridge();
});

app.whenReady().then(createStudioWindow);

app.on('window-all-closed', () => {
  if (serverHandle?.server) {
    try { serverHandle.server.close(); } catch {}
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
