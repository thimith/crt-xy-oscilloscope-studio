import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';

let bridgeProc = null;

function isPortOpen(port = 4176, host = '127.0.0.1', timeoutMs = 450) {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      try {
        sock.destroy();
      } catch {}
      resolve(ok);
    };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => finish(true));
    sock.once('timeout', () => finish(false));
    sock.once('error', () => finish(false));
    sock.connect(port, host);
  });
}

function resolveGnmPython(rootDir) {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(rootDir, '.venv-gnm', 'Scripts', 'python.exe'),
          path.join(rootDir, 'venv', 'Scripts', 'python.exe'),
          'python'
        ]
      : [path.join(rootDir, '.venv-gnm', 'bin', 'python3'), path.join(rootDir, '.venv-gnm', 'bin', 'python'), 'python3'];
  for (const c of candidates) {
    if (!c.includes(path.sep) || fs.existsSync(c)) return c;
  }
  return 'python';
}

export async function ensureGnmBridgeRunning({ rootDir, port = 4176, host = '127.0.0.1' } = {}) {
  if (await isPortOpen(port, host)) {
    return { ok: true, alreadyRunning: true, url: `ws://${host}:${port}` };
  }
  const scriptPath = path.join(rootDir, 'scripts', 'gnm_bridge.py');
  if (!fs.existsSync(scriptPath)) {
    return { ok: false, error: `Missing ${scriptPath}` };
  }
  const pythonBin = resolveGnmPython(rootDir);
  if (!bridgeProc || bridgeProc.killed || bridgeProc.exitCode !== null) {
    bridgeProc = spawn(pythonBin, ['-u', scriptPath, '--host', host, '--port', String(port)], {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    bridgeProc.stdout?.on('data', (chunk) => {
      const line = String(chunk).trim();
      if (line) console.log(line);
    });
    bridgeProc.stderr?.on('data', (chunk) => {
      const line = String(chunk).trim();
      if (line) console.error(`[GNM Bridge ERR] ${line}`);
    });
    bridgeProc.once('exit', () => {
      bridgeProc = null;
    });
  }

  for (let i = 0; i < 40; i += 1) {
    if (await isPortOpen(port, host, 250)) {
      return { ok: true, started: true, url: `ws://${host}:${port}` };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return { ok: false, error: 'Timed out waiting for GNM Python Bridge on port 4176.' };
}

export function stopGnmBridge() {
  if (bridgeProc && !bridgeProc.killed) {
    try {
      bridgeProc.kill();
    } catch {}
    bridgeProc = null;
  }
}
