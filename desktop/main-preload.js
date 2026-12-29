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
  downloadAndInstallUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateProgress: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('update:progress', handler);
    return () => ipcRenderer.removeListener('update:progress', handler);
  },
});
