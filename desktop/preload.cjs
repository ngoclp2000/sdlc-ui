const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('orbitSource', {
  chooseFolder: () => ipcRenderer.invoke('orbit-source:choose'),
  apply: (folder) => ipcRenderer.invoke('orbit-source:apply', folder),
  reset: () => ipcRenderer.invoke('orbit-source:reset'),
});

contextBridge.exposeInMainWorld('orbitCatalog', {
  save: (folder, change) => ipcRenderer.invoke('orbit-catalog:save', { folder, change }),
});

contextBridge.exposeInMainWorld('orbitSdlc', (action, payload) => ipcRenderer.invoke('orbit-sdlc', { action, payload }));

contextBridge.exposeInMainWorld('orbitClaude', {
  setup: () => ipcRenderer.invoke('orbit-claude:setup'),
  configure: (folder, enabled) => ipcRenderer.invoke('orbit-claude:configure', { folder, enabled }),
  respond: (id, action) => ipcRenderer.invoke('orbit-claude:respond', { id, action }),
});

contextBridge.exposeInMainWorld('orbitNotifications', {
  configure: (settings) => ipcRenderer.invoke('orbit-notifications:configure', settings),
});

contextBridge.exposeInMainWorld('orbitInbox', {
  list: () => ipcRenderer.invoke('orbit-inbox:list'),
  markRead: (id) => ipcRenderer.invoke('orbit-inbox:read', id),
  mute: (id, muted) => ipcRenderer.invoke('orbit-inbox:mute', { id, muted }),
});

contextBridge.exposeInMainWorld('orbitUpdates', {
  state: () => ipcRenderer.invoke('orbit-updates:state'),
  check: () => ipcRenderer.invoke('orbit-updates:check'),
  download: () => ipcRenderer.invoke('orbit-updates:download'),
  install: () => ipcRenderer.invoke('orbit-updates:install'),
});

contextBridge.exposeInMainWorld('orbitOverlay', {
  show: () => ipcRenderer.invoke('orbit-overlay:show'),
  hide: () => ipcRenderer.invoke('orbit-overlay:hide'),
  resize: (compact) => ipcRenderer.invoke('orbit-overlay:resize', compact),
  open: (target) => ipcRenderer.invoke('orbit-overlay:open', target),
  state: () => ipcRenderer.invoke('orbit-overlay:state'),
  pin: (target) => ipcRenderer.invoke('orbit-overlay:pin', target),
  toggleClickThrough: () => ipcRenderer.invoke('orbit-overlay:click-through'),
  subscribe: (receive) => {
    const listener = (_event, state) => receive(state);
    ipcRenderer.on('orbit-overlay:state-change', listener);
    return () => ipcRenderer.removeListener('orbit-overlay:state-change', listener);
  },
});
