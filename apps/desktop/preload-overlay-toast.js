const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayToastAPI', {
  onToast: (callback) => {
    ipcRenderer.on('overlay-toast', (_event, data) => callback(data));
  },
  onSetPosition: (callback) => {
    ipcRenderer.on('overlay-toast-set-position', (_event, position) => callback(position));
  },
  onThemeUpdate: (callback) => {
    ipcRenderer.on('theme-update', (_event, theme) => callback(theme));
  },
});
