import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureGnmBridgeRunning, stopGnmBridge } from './scripts/gnmLauncher.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const LOCAL_MODELS_DIR = path.join(PUBLIC_DIR, 'models');
const POSTURE_PUBLIC_MODELS = path.resolve(__dirname, '..', 'posture-skeleton', 'public', 'models');
const LOCAL_MEDIAPIPE_DIR = path.join(__dirname, 'node_modules', '@mediapipe', 'tasks-vision');
const POSTURE_MEDIAPIPE_DIR = path.resolve(__dirname, '..', 'posture-skeleton', 'node_modules', '@mediapipe', 'tasks-vision');
const PORT = Number(process.env.PORT || 4174);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg'
};

function resolveRequestPath(urlPathname) {
  const cleanPath = decodeURIComponent((urlPathname || '/').split('?')[0]);

  if (cleanPath.startsWith('/vendor/mediapipe/')) {
    const relative = cleanPath.slice('/vendor/mediapipe/'.length);
    for (const rootDir of [LOCAL_MEDIAPIPE_DIR, POSTURE_MEDIAPIPE_DIR]) {
      const candidate = path.resolve(rootDir, relative);
      if ((candidate === rootDir || candidate.startsWith(rootDir + path.sep)) && fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  if (cleanPath.startsWith('/models/')) {
    const relative = cleanPath.slice('/models/'.length);
    for (const rootDir of [LOCAL_MODELS_DIR, POSTURE_PUBLIC_MODELS]) {
      const candidate = path.resolve(rootDir, relative);
      if ((candidate === rootDir || candidate.startsWith(rootDir + path.sep)) && fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  const relative = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
  const candidate = path.resolve(PUBLIC_DIR, relative);
  if (candidate === PUBLIC_DIR || candidate.startsWith(PUBLIC_DIR + path.sep)) {
    return candidate;
  }
  return null;
}

export function createScopeServer() {
  return http.createServer(async (req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    if (req.method === 'POST' && cleanUrl === '/api/gnm/start') {
      try {
        const result = await ensureGnmBridgeRunning({ rootDir: __dirname });
        res.writeHead(result.ok ? 200 : 500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err?.message || 'GNM Bridge start failed' }));
      }
      return;
    }

    const filePath = resolveRequestPath(req.url || '/');
    if (!filePath) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.stat(filePath, (statErr, stats) => {
      if (statErr || !stats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache'
      });
      fs.createReadStream(filePath).pipe(res);
    });
  });
}

export function startScopeServer({ port = PORT, host = '127.0.0.1' } = {}) {
  return new Promise((resolve, reject) => {
    const server = createScopeServer();
    server.once('error', (err) => {
      // If 4174 is already held by another local instance when Electron starts, fallback cleanly to random ephemeral port
      if (err && err.code === 'EADDRINUSE' && port !== 0) {
        const retry = createScopeServer();
        retry.once('error', reject);
        retry.listen(0, host, () => {
          const addr = retry.address();
          resolve({ server: retry, port: typeof addr === 'object' && addr ? addr.port : port, url: `http://${host}:${addr.port}` });
        });
        return;
      }
      reject(err);
    });
    server.listen(port, host, () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({ server, port: boundPort, url: `http://${host}:${boundPort}` });
    });
  });
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  startScopeServer({ port: PORT, host: '127.0.0.1' }).then(({ url }) => {
    console.log(`Oscilloscope Art Studio running at ${url}`);
  });
}
