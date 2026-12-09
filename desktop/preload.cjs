const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('orbitSource', {
  chooseFolder: () => ipcRenderer.invoke('orbit-source:choose'),
  apply: (folder) => ipcRenderer.invoke('orbit-source:apply', folder),
  reset: () => ipcRenderer.invoke('orbit-source:reset'),
});

contextBridge.exposeInMainWorld('orbitCatalog', {
  save: (folder, change) => ipcRenderer.invoke('orbit-catalog:save', { folder, change }),
});

contextBridge.exposeInMainWorld('orbitNotifications', {
  configure: (settings) => ipcRenderer.invoke('orbit-notifications:configure', settings),
});
