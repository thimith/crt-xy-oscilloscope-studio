const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('crtDesktop', {
  isElectron: true,
  getInfo: () => ipcRenderer.invoke('desktop:getInfo'),
  getMetrics: () => ipcRenderer.invoke('desktop:getMetrics'),
  loadConfig: () => ipcRenderer.invoke('desktop:loadConfig'),
  saveConfig: (cfg) => ipcRenderer.invoke('desktop:saveConfig', cfg),
  checkUpdates: () => ipcRenderer.invoke('desktop:checkUpdates'),
  installUpdate: () => ipcRenderer.invoke('desktop:installUpdate'),
  reloadApp: () => ipcRenderer.invoke('desktop:reloadApp'),
  moveProjectorToExternalDisplay: () => ipcRenderer.invoke('desktop:moveProjectorToExternalDisplay'),
  onUpdateStatus: (cb) => {
    const handler = (_ev, payload) => cb(payload);
    ipcRenderer.on('desktop:updateStatus', handler);
    return () => ipcRenderer.removeListener('desktop:updateStatus', handler);
  }
});
