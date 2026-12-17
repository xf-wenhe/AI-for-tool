const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('rimrun', {
  host: config => ipcRenderer.invoke('arena:host', config),
  stop: () => ipcRenderer.invoke('arena:stop'),
});
