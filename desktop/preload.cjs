const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('orbitSource', {
  chooseFolder: () => ipcRenderer.invoke('orbit-source:choose'),
  apply: (folder) => ipcRenderer.invoke('orbit-source:apply', folder),
  reset: () => ipcRenderer.invoke('orbit-source:reset'),
});
