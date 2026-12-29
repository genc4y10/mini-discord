const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopApp', {
  isElectron: true,
  notifyIncomingCall: (payload) => ipcRenderer.send('call:notify', payload),
  notifyMessage: (payload) => ipcRenderer.send('message:notify', payload),
  onMessageFocus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('message:focus', handler);
    return () => ipcRenderer.removeListener('message:focus', handler);
  },
  focusWindow: () => ipcRenderer.send('app:focus'),
  reloadApp: () => ipcRenderer.send('app:reload'),
  getVersion: () => ipcRenderer.invoke('update:get-version'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadAndInstallUpdate: (resumeState) => ipcRenderer.invoke('update:install', resumeState),
  loadSettings: () => ipcRenderer.invoke('state:load-settings'),
  saveSettings: (partial) => ipcRenderer.invoke('state:save-settings', partial),
  appendLog: (entry) => ipcRenderer.invoke('state:append-log', entry),
  getLogSummary: () => ipcRenderer.invoke('state:get-log-summary'),
  onUpdateProgress: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('update:progress', handler);
    return () => ipcRenderer.removeListener('update:progress', handler);
  },
});
