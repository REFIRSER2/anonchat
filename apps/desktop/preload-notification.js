const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('notificationAPI', {
  onData: (callback) => {
    ipcRenderer.on('notification-data', (_event, data) => callback(data));
  },
  onFadeOut: (callback) => {
    ipcRenderer.on('notification-fade-out', () => callback());
  },
  onThemeUpdate: (callback) => {
    ipcRenderer.on('theme-update', (_event, theme) => callback(theme));
  },
  click: () => ipcRenderer.send('notification-clicked'),
  close: () => ipcRenderer.send('notification-close'),
});
