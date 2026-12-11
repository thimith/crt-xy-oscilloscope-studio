/**
 * GitHub Releases auto-updater bridge for packaged Electron builds.
 * Falls back cleanly in unpacked local git-pull dev sessions.
 */
export async function initDesktopUpdater(app, sendStatus) {
  if (!app.isPackaged) {
    return {
      isPackaged: false,
      async checkForUpdates() {
        const msg = { state: 'dev-mode', message: 'Running live from local repo (use git pull + Reload).' };
        sendStatus(msg);
        return msg;
      },
      async installUpdate() {
        return false;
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
