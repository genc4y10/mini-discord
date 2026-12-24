const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPicker', {
  getSources: () => ipcRenderer.invoke('picker:get-sources'),
  select: (payload) => ipcRenderer.send('picker:select', payload),
  cancel: () => ipcRenderer.send('picker:cancel'),
});
