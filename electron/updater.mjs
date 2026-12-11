import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = path.resolve(__dirname, '..');

function runCmd(cmd, args, cwd = REPO_DIR) {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      {
        cwd,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        windowsHide: true,
        timeout: 60000
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error((stderr || stdout || err.message || 'Command failed').trim()));
          return;
        }
        resolve({ stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() });
      }
    );
  });
}

/**
 * GitHub auto-updater bridge:
 * - In local git-repo desktop runs (!app.isPackaged): fetches, fast-forward pulls from GitHub,
 *   auto-reloads renderer for public/ updates, or offers 1-click Restart for main/package updates.
 * - In packaged NSIS .exe installers (app.isPackaged): uses electron-updater against GitHub Releases.
 */
export async function initDesktopUpdater(app, sendStatus, { reloadMainWindow = null } = {}) {
  if (!app.isPackaged) {
    return {
      isPackaged: false,
      async checkForUpdates() {
        try {
          sendStatus({ state: 'checking', message: 'Fetching updates from GitHub (origin/main)...' });
          await runCmd('git', ['fetch', 'origin']);

          let upstream = '@{u}';
          try {
            await runCmd('git', ['rev-parse', '--abbrev-ref', upstream]);
          } catch {
            upstream = 'origin/main';
          }

          const { stdout: countStr } = await runCmd('git', ['rev-list', '--count', `HEAD..${upstream}`]);
          const behind = Number(countStr) || 0;
          const { stdout: shortSha } = await runCmd('git', ['rev-parse', '--short', 'HEAD']);

          if (behind <= 0) {
            const msg = { state: 'up-to-date', message: `Up to date with GitHub (${shortSha})` };
            sendStatus(msg);
            return msg;
          }

          const { stdout: changedFilesRaw } = await runCmd('git', ['diff', '--name-only', `HEAD..${upstream}`]);
          const changedFiles = changedFilesRaw.split(/\r?\n/).filter(Boolean);
          const needsNpmInstall = changedFiles.some((f) => f === 'package.json' || f === 'package-lock.json');
          const needsRestart =
            needsNpmInstall || changedFiles.some((f) => f.startsWith('electron/') || f === 'server.mjs');

          sendStatus({ state: 'downloading', message: `Pulling ${behind} commit(s) from GitHub...` });
          await runCmd('git', ['pull', '--ff-only']);

          if (needsNpmInstall) {
            sendStatus({ state: 'downloading', message: 'Installing updated npm packages...' });
            const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
            await runCmd(npmCmd, ['install']);
          }

          if (needsRestart) {
            const msg = {
              state: 'ready',
              message: `Pulled ${behind} commit(s) — click Restart & Update to apply`
            };
            sendStatus(msg);
            return msg;
          }

          const msg = {
            state: 'reloaded',
            message: `Pulled ${behind} commit(s) from GitHub — refreshing UI...`
          };
          sendStatus(msg);
          setTimeout(() => reloadMainWindow?.(), 350);
          return msg;
        } catch (err) {
          const msg = { state: 'error', message: `Git update failed: ${err?.message || 'Unknown git error'}` };
          sendStatus(msg);
          return msg;
        }
      },
      async installUpdate() {
        app.relaunch();
        app.exit(0);
        return true;
      }
    };
  }

  try {
    const mod = await import('electron-updater');
    const autoUpdater = mod.autoUpdater || mod.default?.autoUpdater;
    if (!autoUpdater) {
      throw new Error('electron-updater module unavailable');
    }

    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      sendStatus({ state: 'checking', message: 'Checking GitHub Releases for updates...' });
    });
    autoUpdater.on('update-available', (info) => {
      sendStatus({ state: 'downloading', message: `Downloading v${info?.version || 'latest'}...`, version: info?.version });
    });
    autoUpdater.on('update-not-available', (info) => {
      sendStatus({ state: 'up-to-date', message: `Up to date (v${info?.version || app.getVersion()})` });
    });
    autoUpdater.on('update-downloaded', (info) => {
      sendStatus({
        state: 'ready',
        message: `v${info?.version || 'Update'} downloaded — click Restart to install`,
        version: info?.version
      });
    });
    autoUpdater.on('error', (err) => {
      sendStatus({ state: 'error', message: `Update check failed: ${err?.message || 'network/repo error'}` });
    });

    return {
      isPackaged: true,
      async checkForUpdates() {
        try {
          await autoUpdater.checkForUpdates();
          return { ok: true };
        } catch (err) {
          const msg = { state: 'error', message: err?.message || 'Update check failed' };
          sendStatus(msg);
          return msg;
        }
      },
      async installUpdate() {
        autoUpdater.quitAndInstall(false, true);
        return true;
      }
    };
  } catch (err) {
    return {
      isPackaged: true,
      async checkForUpdates() {
        const msg = { state: 'error', message: err?.message || 'Updater not configured' };
        sendStatus(msg);
        return msg;
      },
      async installUpdate() {
        return false;
      }
    };
  }
}
