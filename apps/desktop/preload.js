const { contextBridge, ipcRenderer } = require('electron');

// API URL for production Electron builds (when loading from app:// or file://)
// Set API_URL env var to point to the server's address.
// Also exposed dynamically via IPC for cases where env is resolved after preload.
const apiUrl = process.env.API_URL || null;

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  isElectron: true,
  isChildWindow: process.argv.includes('--child-window'),
  apiUrl,
  getApiUrl: () => ipcRenderer.invoke('get-api-url'),
  openWindow: (route, options) => ipcRenderer.invoke('open-window', route, options),
  openMediaViewer: (mediaUrl, mediaType, options) => ipcRenderer.invoke('open-media-viewer', mediaUrl, mediaType, options),
  closeWindow: () => ipcRenderer.invoke('close-window'),
  closeWindowsByPrefix: (prefix) => ipcRenderer.invoke('close-windows-by-prefix', prefix),
  showNotification: (data) => ipcRenderer.send('show-notification', data),
  // Theme sync across windows
  broadcastTheme: (theme) => ipcRenderer.send('theme-changed', theme),
  onThemeUpdate: (callback) => {
    ipcRenderer.on('theme-update', (_event, theme) => callback(theme));
  },
  // Listen for navigation events from main process (e.g., notification click)
  onNavigateToRoom: (callback) => {
    ipcRenderer.on('navigate-to-room', (_event, data) => callback(data));
  },
  // Navigate to home when main window is shown from tray (fresh start)
  onNavigateHome: (callback) => {
    ipcRenderer.on('navigate-home', () => callback());
  },
  // Data sync across windows (announcements, sessions, etc.)
  broadcastDataUpdate: (payload) => ipcRenderer.send('broadcast-data-update', payload),
  onDataUpdate: (callback) => {
    ipcRenderer.on('data-update', (_event, payload) => callback(payload));
  },
  // Frameless window controls
  windowMinimize: () => ipcRenderer.invoke('window-minimize'),
  windowMaximize: () => ipcRenderer.invoke('window-maximize'),
  windowClose: () => ipcRenderer.invoke('window-close'),
  isMaximized: () => ipcRenderer.invoke('window-is-maximized'),
  setWindowSize: (width, height, animate) => ipcRenderer.invoke('window-set-size', width, height, animate),
  setWindowSizeSync: (width, height) => ipcRenderer.sendSync('window-set-size-sync', width, height),
  setMinSize: (width, height) => ipcRenderer.invoke('window-set-min-size', width, height),
  getWindowSize: () => ipcRenderer.invoke('window-get-size'),
  // Overlay
  isOverlayWindow: process.argv.includes('--overlay-window'),
  overlayToggleInput: () => ipcRenderer.invoke('overlay-toggle-input'),
  overlayExitInput: () => ipcRenderer.invoke('overlay-exit-input'),
  overlayEnterInput: () => ipcRenderer.invoke('overlay-enter-input'),
  overlayClose: () => ipcRenderer.invoke('overlay-close'),
  overlayGetMode: () => ipcRenderer.invoke('overlay-get-mode'),
  onOverlayModeChanged: (callback) => {
    ipcRenderer.on('overlay-mode-changed', (_event, mode) => callback(mode));
  },
  // Overlay opacity (transparency toggle)
  overlayToggleOpacity: () => ipcRenderer.invoke('overlay-toggle-opacity'),
  overlayGetOpacity: () => ipcRenderer.invoke('overlay-get-opacity'),
  onOverlayOpacityChanged: (callback) => {
    ipcRenderer.on('overlay-opacity-changed', (_event, isOpaque) => callback(isOpaque));
  },
  // Overlay toast notifications
  overlayShowToast: (data) => ipcRenderer.send('overlay-show-toast', data),
  overlaySetNotifPosition: (pos) => ipcRenderer.invoke('overlay-set-notif-position', pos),
  overlayGetNotifPosition: () => ipcRenderer.invoke('overlay-get-notif-position'),
  overlaySetNotifCustomPosition: (x, y) => ipcRenderer.invoke('overlay-set-notif-custom-position', x, y),
  overlayClearNotifCustomPosition: () => ipcRenderer.invoke('overlay-clear-notif-custom-position'),
  // Desktop settings (startup behavior)
  getLoginItemSettings: () => ipcRenderer.invoke('get-login-item-settings'),
  setLoginItemSettings: (openAtLogin) => ipcRenderer.invoke('set-login-item-settings', openAtLogin),
  getStartMinimized: () => ipcRenderer.invoke('get-start-minimized'),
  setStartMinimized: (enabled) => ipcRenderer.invoke('set-start-minimized', enabled),
  // Active room tracking (cross-window unread badge fix)
  setActiveRoom: (roomId) => ipcRenderer.send('room-active', roomId),
  clearActiveRoom: (roomId) => ipcRenderer.send('room-inactive', roomId),
  getActiveRooms: () => ipcRenderer.invoke('get-active-rooms'),
  onActiveRoomsUpdate: (callback) => {
    const handler = (_event, roomIds) => callback(roomIds);
    ipcRenderer.on('active-rooms-update', handler);
    return () => ipcRenderer.removeListener('active-rooms-update', handler);
  },
  // Server URL configuration
  getServerUrl: () => ipcRenderer.invoke('get-server-url'),
  setServerUrl: (url) => ipcRenderer.invoke('set-server-url', url),
  // Audio device detection (native Electron fallback for non-secure contexts)
  getAudioDevices: () => ipcRenderer.invoke('get-audio-devices'),
  requestMicPermission: () => ipcRenderer.invoke('request-mic-permission'),
  // Push-to-Talk
  pttGetConfig: () => ipcRenderer.invoke('ptt-get-config'),
  pttSetConfig: (config) => ipcRenderer.invoke('ptt-set-config', config),
  onPttKeyDown: (callback) => {
    ipcRenderer.on('ptt-key-down', () => callback());
  },
  onPttKeyUp: (callback) => {
    ipcRenderer.on('ptt-key-up', () => callback());
  },
  // Voice status for tray
  voiceStatusUpdate: (status) => ipcRenderer.send('voice-status-update', status),
  // Voice commands from tray
  onVoiceToggleMute: (callback) => {
    ipcRenderer.on('voice-toggle-mute', () => callback());
  },
  onVoiceToggleDeafen: (callback) => {
    ipcRenderer.on('voice-toggle-deafen', () => callback());
  },
  onVoiceDisconnect: (callback) => {
    ipcRenderer.on('voice-disconnect', () => callback());
  },
  // Annotation overlay (TeamViewer-style desktop annotation)
  annotationOverlay: {
    open: (channelId) => ipcRenderer.invoke('annotation-overlay:open', channelId),
    close: () => ipcRenderer.invoke('annotation-overlay:close'),
    isActive: () => ipcRenderer.invoke('annotation-overlay:is-active'),
  },
  // Screen share source picker
  getScreenSources: () => ipcRenderer.invoke('get-screen-sources'),
  selectScreenSource: (sourceId) => ipcRenderer.invoke('select-screen-source', sourceId),
  cancelScreenSource: () => ipcRenderer.invoke('cancel-screen-source'),
  onScreenSourcesRequest: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('screen-sources-request', handler);
    return () => ipcRenderer.removeListener('screen-sources-request', handler);
  },
  // Voice panel window management (magnetic snap)
  isVoicePanelWindow: process.argv.includes('--voice-panel'),
  isVoiceControlWindow: process.argv.includes('--voice-control'),
  openVoicePanel: (roomId) => ipcRenderer.invoke('open-voice-panel', roomId),
  closeVoicePanel: () => ipcRenderer.invoke('close-voice-panel'),
  updateVoicePanelRoom: (roomId) => ipcRenderer.invoke('update-voice-panel-room', roomId),
  isVoicePanelOpen: () => ipcRenderer.invoke('is-voice-panel-open'),
  onVoicePanelRoomChange: (callback) => {
    ipcRenderer.on('voice-panel-room-change', (_event, roomId) => callback(roomId));
  },
  voicePanelResize: (height) => ipcRenderer.invoke('voice-panel-resize', height),
  toggleVoicePanel: () => ipcRenderer.invoke('toggle-voice-panel'),
  // Screen share multi-window
  isScreenShareViewer: process.argv.includes('--screen-share-viewer'),
  openScreenShareWindow: () => ipcRenderer.invoke('open-screen-share-window'),
  closeScreenShareWindow: () => ipcRenderer.invoke('close-screen-share-window'),
  onVoicePanelVisibility: (callback) => {
    const handler = (_event, visible) => callback(visible);
    ipcRenderer.on('voice-panel-visibility', handler);
    return () => ipcRenderer.removeListener('voice-panel-visibility', handler);
  },
  // Auto-update
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  onUpdateAvailable: (callback) => {
    ipcRenderer.on('update-available', (_event, info) => callback(info));
  },
  onDownloadProgress: (callback) => {
    ipcRenderer.on('download-progress', (_event, progress) => callback(progress));
  },
  onUpdateDownloaded: (callback) => {
    ipcRenderer.on('update-downloaded', (_event, info) => callback(info));
  },
  installUpdate: () => ipcRenderer.invoke('install-update'),
});
