const { app, BrowserWindow, shell, net, ipcMain, screen, Tray, Menu, nativeImage, globalShortcut, protocol, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { URL } = require('url');
const buildConfig = require('./app.config.js');

// uiohook-napi: low-level keyboard hook that does NOT block keys from other apps
let uIOhook, UiohookKey;
try {
  ({ uIOhook, UiohookKey } = require('uiohook-napi'));
} catch (err) {
  console.warn('[PTT] uiohook-napi not available:', err.message);
}

let autoUpdater = null;
try {
  autoUpdater = require('electron-updater').autoUpdater;
} catch (_) {
  // electron-updater not available (dev mode or not installed)
}

const isDev = !app.isPackaged;

// ─── App Config System ───────────────────────────────────────
// User-editable config at %APPDATA%/AnonChat/config.json
// See docs/desktop-config-guide.md for customization guide
const CONFIG_DIR = path.join(app.getPath('userData'));
const CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');

const DEFAULT_CONFIG = {
  server: {
    apiUrl: '',           // API server URL (e.g., 'http://192.168.0.10:3001'). Empty = use build-time default.
  },
  notification: {
    width: 360,
    height: 86,
    gap: 8,
    margin: 12,
    duration: 5000,
    maxCount: 1,
    backgroundColor: '#1a1a1e',
    borderRadius: 2,
  },
  overlay: {
    notifPosition: 'top-right',       // preset: top-right, top-left, bottom-right, bottom-left
    notifCustomX: null,               // custom pixel X offset (null = use preset)
    notifCustomY: null,               // custom pixel Y offset (null = use preset)
  },
  app: {
    trayIcon: null,       // custom tray icon path (null = default)
    windowIcon: null,     // custom window icon path (null = default)
    startMinimized: false, // start minimized to system tray
  },
  voice: {
    ptt: {
      enabled: false,
      mode: 'hold',             // 'hold' = unmute while pressed; 'toggle' = press to toggle
      keybind: 'F13',           // safe default that won't conflict with games
    },
    noiseGate: {
      enabled: false,
      threshold: 30,            // 0-100 scale
    },
  },
};

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
      const userConfig = JSON.parse(raw);
      return {
        ...DEFAULT_CONFIG,
        server: { ...DEFAULT_CONFIG.server, ...userConfig.server },
        notification: { ...DEFAULT_CONFIG.notification, ...userConfig.notification },
        overlay: { ...DEFAULT_CONFIG.overlay, ...userConfig.overlay },
        app: { ...DEFAULT_CONFIG.app, ...userConfig.app },
        voice: {
          ...DEFAULT_CONFIG.voice,
          ...userConfig.voice,
          ptt: { ...DEFAULT_CONFIG.voice.ptt, ...userConfig.voice?.ptt },
          noiseGate: { ...DEFAULT_CONFIG.voice.noiseGate, ...userConfig.voice?.noiseGate },
        },
      };
    }
  } catch (e) {
    console.warn('[Config] Failed to load config.json:', e.message);
  }
  return { ...DEFAULT_CONFIG };
}

function saveDefaultConfig() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
      fs.writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf-8');
      console.log('[Config] Default config.json created at', CONFIG_PATH);
    }
  } catch (e) {
    console.warn('[Config] Failed to save default config:', e.message);
  }
}

function saveConfig(config) {
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[Config] Failed to save config:', e.message);
  }
}

const appConfig = loadConfig();
// Propagate server API URL to renderer processes via process.env
// The preload script reads process.env.API_URL and exposes it as electronAPI.apiUrl
// In dev mode, we skip this so the renderer uses window.location.origin (localhost)
// which correctly goes through Vite proxy. Only set for packaged builds.
if (appConfig.server?.apiUrl) {
  process.env.API_URL = appConfig.server.apiUrl;
} else if (buildConfig.SERVER_URL && !isDev) {
  process.env.API_URL = buildConfig.SERVER_URL;
}
// Track whether this is the initial launch with startMinimized enabled
let startMinimizedOnBoot = appConfig.app.startMinimized === true;
// ─── End Config System ───────────────────────────────────────

// ─── Secure Context for Media APIs ──────────────────────────────
// navigator.mediaDevices (getUserMedia, enumerateDevices) requires Secure Context.
// localhost is always secure, but LAN IPs (192.168.x.x) over HTTP are NOT.
// Chromium origin = scheme + host + PORT, so we must include all common ports.
// Electron desktop app is trusted, so we treat local origins as secure.
{
  const os = require('os');
  const secureOrigins = new Set();
  // Common server ports used in this project
  const COMMON_PORTS = [3001, 5175, 5173, 5174, 3000, 3002, 8080];

  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        // Add each IP with every common port (origin = scheme://host:port)
        for (const port of COMMON_PORTS) {
          secureOrigins.add(`http://${iface.address}:${port}`);
        }
      }
    }
  }
  // Also include configured server URL if it's plain HTTP (already has port)
  const configuredUrl = appConfig.server?.apiUrl || buildConfig.SERVER_URL || '';
  if (configuredUrl.startsWith('http://')) {
    try {
      const u = new URL(configuredUrl);
      secureOrigins.add(u.origin); // e.g. http://192.168.0.10:3001
    } catch {}
  }
  const originsArray = Array.from(secureOrigins);
  if (originsArray.length > 0) {
    app.commandLine.appendSwitch(
      'unsafely-treat-insecure-origin-as-secure',
      originsArray.join(','),
    );
    console.log('[Electron] Secure context origins:', originsArray.join(', '));
  }
}
// ─── End Secure Context ─────────────────────────────────────────

// ─── Custom Protocol for Local Rendering ───────────────────────
// Register 'app' scheme as privileged BEFORE app.ready so that the
// renderer served from file-system gets the same privileges as https:
// (fetch, service-workers, secure context for media APIs, etc.)
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

// Resolve the web dist directory (bundled web assets).
// - Packaged: process.resourcesPath/web  (electron-builder extraResources)
// - Dev:      ../web/dist (adjacent workspace package)
function getWebDistPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'web');
  }
  return path.join(__dirname, '..', 'web', 'dist');
}
// Returns the base URL to load pages from:
// - Local rendering (packaged): 'app://.'
// - Remote rendering (dev): server URL from getServerUrl()
async function getAppBaseUrl() {
  const distPath = getWebDistPath();
  const hasLocalDist = fs.existsSync(path.join(distPath, 'index.html'));
  if (hasLocalDist && !isDev) {
    return 'app://.';
  }
  return getServerUrl();
}
// Pre-compute whether web dist exists (module level — accessible from createWindow)
const _webDistPath = getWebDistPath();
const webDistExists = fs.existsSync(path.join(_webDistPath, 'index.html'));

// ─── End Custom Protocol ────────────────────────────────────────

// ─── Window Size Persistence ─────────────────────────────────
// Saves/restores child window sizes per route type to a separate file
const WINDOW_SIZES_PATH = path.join(app.getPath('userData'), 'window-sizes.json');

// In-memory cache of saved window sizes: { [routeType]: { width, height } }
let windowSizesCache = null;

function loadWindowSizes() {
  if (windowSizesCache !== null) return windowSizesCache;
  try {
    if (fs.existsSync(WINDOW_SIZES_PATH)) {
      const raw = fs.readFileSync(WINDOW_SIZES_PATH, 'utf-8');
      windowSizesCache = JSON.parse(raw);
      return windowSizesCache;
    }
  } catch (e) {
    console.warn('[WindowSizes] Failed to load window-sizes.json:', e.message);
  }
  windowSizesCache = {};
  return windowSizesCache;
}

function saveWindowSizes() {
  try {
    fs.writeFileSync(WINDOW_SIZES_PATH, JSON.stringify(windowSizesCache, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[WindowSizes] Failed to save window-sizes.json:', e.message);
  }
}

// Debounced save: avoids excessive disk writes when dragging to resize
let _windowSizeSaveTimer = null;
function saveWindowSizesDebounced() {
  if (_windowSizeSaveTimer) clearTimeout(_windowSizeSaveTimer);
  _windowSizeSaveTimer = setTimeout(() => {
    _windowSizeSaveTimer = null;
    saveWindowSizes();
  }, 300);
}

/**
 * Normalize a route string to a route type key for size storage.
 * Examples:
 *   '/room/abc123?child=1' → 'room'
 *   '/dm/xyz'              → 'dm'
 *   '/panel/settings'      → 'panel'
 *   '/media-viewer?url=...'→ 'media-viewer'
 *   '/settings'            → 'settings'
 *   '/announcements'       → 'announcements'
 */
function getRouteType(route) {
  // Strip leading slash, then take the first path segment (before any '/' or '?')
  const cleaned = route.replace(/^\/+/, '');
  const match = cleaned.match(/^([^/?]+)/);
  return match ? match[1] : 'unknown';
}

/**
 * Extract room ID from a room route string.
 * Examples:
 *   '/room/abc123?child=1' → 'abc123'
 *   '/room/abc123'         → 'abc123'
 * Returns null if not a room route or no ID found.
 */
function extractRoomId(route) {
  const cleaned = route.replace(/^\/+/, '');
  const match = cleaned.match(/^room\/([^/?]+)/);
  return match ? match[1] : null;
}

/**
 * Get the size storage key for a route.
 * Room routes get a room-specific key: "room:{roomId}"
 * Other routes use the generic route type (e.g., "settings", "media-viewer").
 */
function getSizeKey(route) {
  const roomId = extractRoomId(route);
  if (roomId) return `room:${roomId}`;
  return getRouteType(route);
}

/**
 * Attach a resize listener to a window that persists size changes.
 * Does NOT save when the window is maximized (would store fullscreen dimensions).
 * @param {BrowserWindow} win - The window to track
 * @param {string|string[]} keys - One or more size storage keys to save to.
 *   For room windows, pass both the room-specific key and the generic "room" key
 *   so that new rooms inherit a reasonable default size.
 */
function trackWindowResize(win, keys) {
  const keyArray = Array.isArray(keys) ? keys : [keys];
  win.on('resize', () => {
    if (win.isDestroyed() || win.isMaximized()) return;
    const [width, height] = win.getSize();
    const sizes = loadWindowSizes();
    for (const key of keyArray) {
      sizes[key] = { width, height };
    }
    saveWindowSizesDebounced();
  });
}
// ─── End Window Size Persistence ─────────────────────────────

let mainWindow;
let tray = null;
let overlayWindow = null;
let overlayToastWindow = null;
let annotationOverlayWin = null;
// Overlay mode: 'hidden' | 'readonly' | 'input'
let overlayMode = 'hidden';
// Overlay opacity: false = semi-transparent (default), true = opaque
let overlayOpaque = false;
// Overlay notification position (loaded from config)
let overlayNotifPosition = appConfig.overlay?.notifPosition || 'top-right';
let overlayNotifCustomX = appConfig.overlay?.notifCustomX ?? null;
let overlayNotifCustomY = appConfig.overlay?.notifCustomY ?? null;
let isQuitting = false;
let currentTheme = null;
const childWindows = new Map();

// ─── Voice Panel Window (Magnetic Snap) ───
let voicePanelWindow = null;
let voicePanelAnchor = null;  // The window the voice panel snaps to (child or main)
let voicePanelCreating = false; // guard against concurrent creation
let isVoiceSnapped = true;
const SNAP_THRESHOLD = 30;
const VOICE_PANEL_WIDTH = 332;
const VOICE_CONTROL_WIDTH = 48;
let voiceControlWindow = null;
let isMovingSynced = false; // prevent recursive move events
let voicePanelCleanupListeners = null; // cleanup function for anchor listeners
let isProgrammaticResize = false; // flag to allow programmatic resize through will-resize
let panelDragEndTimer = null; // debounce for panel drag snap check
let controlDragEndTimer = null; // debounce for control drag snap check
let screenShareWindow = null; // screen share multi-window
const SCREEN_SHARE_DEFAULT_WIDTH = 640;
const SCREEN_SHARE_DEFAULT_HEIGHT = 360;

function getVoiceAnchor() {
  if (voicePanelAnchor && !voicePanelAnchor.isDestroyed()) return voicePanelAnchor;
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  return null;
}

function syncVoicePanelPosition() {
  if (!isVoiceSnapped || !voicePanelWindow || voicePanelWindow.isDestroyed()) return;
  const anchor = getVoiceAnchor();
  if (!anchor) return;
  if (isMovingSynced) return;
  isMovingSynced = true;
  try {
    const [ax, ay] = anchor.getPosition();
    const [aw] = anchor.getSize();
    // Chain ordering: [anchor] → [control 48px] → [panel 332px]
    voicePanelWindow.setPosition(ax + aw + VOICE_CONTROL_WIDTH, ay);
    syncVoiceControlPosition();
  } finally {
    isMovingSynced = false;
  }
}

function syncVoiceControlPosition() {
  if (!voiceControlWindow || voiceControlWindow.isDestroyed()) return;
  const anchor = getVoiceAnchor();
  if (!anchor || anchor.isDestroyed()) return;
  const [ax, ay] = anchor.getPosition();
  const [aw, ah] = anchor.getSize();
  // Control sits at anchor right edge, height matches anchor (not panel)
  voiceControlWindow.setPosition(ax + aw, ay);
  isProgrammaticResize = true;
  voiceControlWindow.setSize(VOICE_CONTROL_WIDTH, ah);
  isProgrammaticResize = false;
}

// Sync screen share window position to panel's right edge
function syncScreenSharePosition() {
  if (!screenShareWindow || screenShareWindow.isDestroyed()) return;
  if (!voicePanelWindow || voicePanelWindow.isDestroyed()) return;
  const [px, py] = voicePanelWindow.getPosition();
  const [pw] = voicePanelWindow.getSize();
  screenShareWindow.setPosition(px + pw, py);
}

function checkSnapState() {
  if (!voicePanelWindow || voicePanelWindow.isDestroyed()) return;
  const anchor = getVoiceAnchor();
  if (!anchor) return;
  if (isMovingSynced) return;
  const [ax] = anchor.getPosition();
  const [aw] = anchor.getSize();
  const [vx] = voicePanelWindow.getPosition();
  // Panel expected position: anchor_right + VOICE_CONTROL_WIDTH
  const expectedPanelX = ax + aw + VOICE_CONTROL_WIDTH;
  const distance = Math.abs(vx - expectedPanelX);
  if (distance <= SNAP_THRESHOLD) {
    isVoiceSnapped = true;
    isMovingSynced = true;
    try {
      const [, ay] = anchor.getPosition();
      voicePanelWindow.setPosition(expectedPanelX, ay);
      syncVoiceControlPosition();
    } finally {
      isMovingSynced = false;
    }
  } else {
    isVoiceSnapped = false;
    // When panel detached, control follows panel (sits to its left)
    if (voiceControlWindow && !voiceControlWindow.isDestroyed()) {
      const [, vy] = voicePanelWindow.getPosition();
      voiceControlWindow.setPosition(vx - VOICE_CONTROL_WIDTH, vy);
    }
  }
}

function animateVoicePanelSlide(show) {
  if (!voicePanelWindow || voicePanelWindow.isDestroyed()) return;
  const STEPS = 8;
  const INTERVAL = 16; // ~128ms total
  let step = 0;

  const [, currentH] = voicePanelWindow.getSize();
  const targetW = VOICE_PANEL_WIDTH;

  if (show) {
    // Start from width=1, animate to full width
    isProgrammaticResize = true;
    voicePanelWindow.setSize(1, currentH);
    isProgrammaticResize = false;
    voicePanelWindow.show();
  }

  const timer = setInterval(() => {
    step++;
    const t = step / STEPS;
    const ease = 1 - Math.pow(1 - t, 3); // easeOutCubic

    isProgrammaticResize = true;
    if (show) {
      const w = Math.max(1, Math.round(1 + (targetW - 1) * ease));
      voicePanelWindow.setSize(w, currentH);
    } else {
      const w = Math.max(1, Math.round(targetW * (1 - ease)));
      voicePanelWindow.setSize(w, currentH);
    }
    isProgrammaticResize = false;

    if (step >= STEPS) {
      clearInterval(timer);
      isProgrammaticResize = true;
      if (show) {
        voicePanelWindow.setSize(targetW, currentH);
      } else {
        voicePanelWindow.hide();
        voicePanelWindow.setSize(targetW, currentH); // restore for next show
      }
      isProgrammaticResize = false;
      // Also toggle screen share window
      if (screenShareWindow && !screenShareWindow.isDestroyed()) {
        if (show) {
          screenShareWindow.show();
          syncScreenSharePosition();
        } else {
          screenShareWindow.hide();
        }
      }
      // Notify voice control window about visibility change
      if (voiceControlWindow && !voiceControlWindow.isDestroyed()) {
        voiceControlWindow.webContents.send('voice-panel-visibility', show);
      }
    }
  }, INTERVAL);
}

function checkControlSnapState() {
  if (!voiceControlWindow || voiceControlWindow.isDestroyed()) return;
  const anchor = getVoiceAnchor();
  if (!anchor || anchor.isDestroyed()) return;
  if (isMovingSynced) return;

  const [ax, ay] = anchor.getPosition();
  const [aw] = anchor.getSize();
  const [cx] = voiceControlWindow.getPosition();
  const expectedX = ax + aw;
  const distance = Math.abs(cx - expectedX);

  if (distance <= SNAP_THRESHOLD) {
    // Snap back to anchor
    isVoiceSnapped = true;
    isMovingSynced = true;
    try {
      voiceControlWindow.setPosition(expectedX, ay);
      // Also sync panel position
      if (voicePanelWindow && !voicePanelWindow.isDestroyed() && voicePanelWindow.isVisible()) {
        voicePanelWindow.setPosition(expectedX + VOICE_CONTROL_WIDTH, ay);
      }
    } finally {
      isMovingSynced = false;
    }
  } else {
    // Detached from anchor
    isVoiceSnapped = false;
    // Panel follows control when detached
    if (voicePanelWindow && !voicePanelWindow.isDestroyed() && voicePanelWindow.isVisible()) {
      const [, cy] = voiceControlWindow.getPosition();
      voicePanelWindow.setPosition(cx + VOICE_CONTROL_WIDTH, cy);
    }
  }
}

function attachVoicePanelToAnchor(anchor) {
  // Remove listeners from previous anchor
  if (voicePanelCleanupListeners) {
    voicePanelCleanupListeners();
    voicePanelCleanupListeners = null;
  }
  voicePanelAnchor = anchor;
  if (!anchor || anchor.isDestroyed() || !voicePanelWindow || voicePanelWindow.isDestroyed()) return;

  const onMove = () => syncVoicePanelPosition();
  const onResize = () => syncVoicePanelPosition();
  const onMinimize = () => {
    if (voicePanelWindow && !voicePanelWindow.isDestroyed()) voicePanelWindow.minimize();
    if (voiceControlWindow && !voiceControlWindow.isDestroyed()) voiceControlWindow.minimize();
  };
  const onRestore = () => {
    if (voicePanelWindow && !voicePanelWindow.isDestroyed()) {
      voicePanelWindow.restore();
      syncVoicePanelPosition();
    }
    if (voiceControlWindow && !voiceControlWindow.isDestroyed()) {
      voiceControlWindow.restore();
      syncVoiceControlPosition();
    }
  };
  const onClose = () => {
    if (voicePanelWindow && !voicePanelWindow.isDestroyed()) voicePanelWindow.close();
    // voiceControlWindow is closed by voicePanelWindow's 'closed' handler
  };
  const onFocus = () => {
    if (voicePanelWindow && !voicePanelWindow.isDestroyed()) voicePanelWindow.moveTop();
    if (voiceControlWindow && !voiceControlWindow.isDestroyed()) voiceControlWindow.moveTop();
  };

  anchor.on('move', onMove);
  anchor.on('resize', onResize);
  anchor.on('minimize', onMinimize);
  anchor.on('restore', onRestore);
  anchor.on('close', onClose);
  anchor.on('focus', onFocus);

  voicePanelCleanupListeners = () => {
    if (anchor && !anchor.isDestroyed()) {
      anchor.off('move', onMove);
      anchor.off('resize', onResize);
      anchor.off('minimize', onMinimize);
      anchor.off('restore', onRestore);
      anchor.off('close', onClose);
      anchor.off('focus', onFocus);
    }
  };
}

async function createVoicePanelWindow(roomId, anchorWindow) {
  if (voicePanelWindow && !voicePanelWindow.isDestroyed()) {
    // If anchor changed, re-attach
    if (anchorWindow && anchorWindow !== voicePanelAnchor) {
      attachVoicePanelToAnchor(anchorWindow);
      syncVoicePanelPosition();
    }
    voicePanelWindow.focus();
    return;
  }
  // Prevent concurrent creation (both room-active and open-voice-panel can fire)
  if (voicePanelCreating) return;
  voicePanelCreating = true;
  console.log('[VoicePanel] Creating window for room:', roomId);

  // Use provided anchor window, or fallback to mainWindow
  const anchor = (anchorWindow && !anchorWindow.isDestroyed()) ? anchorWindow
    : (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : null;

  let x, y;
  if (anchor) {
    const [ax, ay] = anchor.getPosition();
    const [aw] = anchor.getSize();
    // Chain ordering: [anchor] → [control 48px] → [panel 332px]
    x = ax + aw + VOICE_CONTROL_WIDTH;
    y = ay;
    // Check screen bounds
    const display = screen.getDisplayNearestPoint({ x: ax, y: ay });
    const { width: screenW } = display.workAreaSize;
    const { x: screenX } = display.workArea;
    if (x + VOICE_PANEL_WIDTH > screenX + screenW) {
      x = Math.max(screenX + VOICE_CONTROL_WIDTH, ax - VOICE_PANEL_WIDTH);
    }
  }

  voicePanelWindow = new BrowserWindow({
    width: VOICE_PANEL_WIDTH,
    height: 100, // Start small — ResizeObserver in renderer will adjust based on content
    minWidth: 1, // Allow width animation to near-0 for fold/unfold
    minHeight: 60,
    x,
    y,
    title: '음성 채널',
    icon: path.join(__dirname, 'icons', 'icon.png'),
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      additionalArguments: ['--child-window', '--voice-panel'],
    },
    frame: false,
    transparent: false,
    roundedCorners: false,
    autoHideMenuBar: true,
    show: false,
    skipTaskbar: true,
    parent: null,
    resizable: true,
  });

  // Block ALL user resize (drag edges). Programmatic resize uses isProgrammaticResize flag.
  // Electron docs: will-resize only fires for user-initiated resize, NOT for setSize/setBounds.
  // But on some Windows configs it may also block programmatic calls, so we use the flag.
  voicePanelWindow.on('will-resize', (e) => {
    if (!isProgrammaticResize) e.preventDefault();
  });

  voicePanelWindow.webContents.once('did-finish-load', () => {
    if (voicePanelWindow && !voicePanelWindow.isDestroyed()) {
      console.log('[VoicePanel] Window ready, showing');
      voicePanelWindow.show();
    }
  });

  voicePanelWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error('[VoicePanel] did-fail-load:', errorCode, errorDescription, validatedURL);
  });

  voicePanelWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[VoicePanel] render-process-gone:', details.reason);
  });

  // Store roomId for voiceControlWindow reference
  voicePanelWindow.voiceRoomId = roomId;

  const baseUrl = await getAppBaseUrl();
  voicePanelWindow.loadURL(`${baseUrl}/voice-panel/${roomId}`);

  voicePanelWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Magnetic snap: debounce snap check to prevent snap-back during drag.
  // During drag, moves fire every pixel. Only check snap after drag ends (200ms idle).
  voicePanelWindow.on('move', () => {
    if (isMovingSynced) return;
    clearTimeout(panelDragEndTimer);
    panelDragEndTimer = setTimeout(() => {
      checkSnapState();
      syncVoiceControlPosition();
      syncScreenSharePosition();
    }, 200);
  });

  // Sync voice control and screen share when voice panel resizes
  voicePanelWindow.on('resize', () => {
    syncVoiceControlPosition();
    syncScreenSharePosition();
  });

  voicePanelWindow.on('closed', () => {
    if (voicePanelCleanupListeners) {
      voicePanelCleanupListeners();
      voicePanelCleanupListeners = null;
    }
    // Close voice control window when panel closes
    if (voiceControlWindow && !voiceControlWindow.isDestroyed()) {
      voiceControlWindow.close();
    }
    // Close screen share window when panel closes
    if (screenShareWindow && !screenShareWindow.isDestroyed()) {
      screenShareWindow.close();
    }
    voicePanelWindow = null;
    voicePanelAnchor = null;
    isVoiceSnapped = true;
    voicePanelCreating = false;
  });

  // Attach to anchor window
  attachVoicePanelToAnchor(anchor);
  isVoiceSnapped = true;
  voicePanelCreating = false;

  // Create voice control window (chain: anchor → control → panel)
  await createVoiceControlWindow();
}
async function createVoiceControlWindow() {
  if (voiceControlWindow && !voiceControlWindow.isDestroyed()) {
    voiceControlWindow.focus();
    return;
  }
  const anchor = getVoiceAnchor();
  if (!anchor || anchor.isDestroyed()) return;

  const [ax, ay] = anchor.getPosition();
  const [aw, ah] = anchor.getSize();

  voiceControlWindow = new BrowserWindow({
    width: VOICE_CONTROL_WIDTH,
    height: ah, // Match anchor (chat room) height
    minWidth: VOICE_CONTROL_WIDTH,
    maxWidth: VOICE_CONTROL_WIDTH,
    minHeight: 60,
    x: ax + aw, // Right edge of anchor
    y: ay,
    title: '음성 컨트롤',
    icon: path.join(__dirname, 'icons', 'icon.png'),
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      additionalArguments: ['--child-window', '--voice-control'],
    },
    frame: false,
    transparent: false,
    roundedCorners: false,
    autoHideMenuBar: true,
    show: false,
    skipTaskbar: true,
    parent: null,
    resizable: true,
  });

  // Block ALL user resize on control window. Programmatic resize via isProgrammaticResize.
  voiceControlWindow.on('will-resize', (e) => {
    if (!isProgrammaticResize) e.preventDefault();
  });

  voiceControlWindow.webContents.once('did-finish-load', () => {
    if (voiceControlWindow && !voiceControlWindow.isDestroyed()) {
      console.log('[VoiceControl] Window ready, showing');
      voiceControlWindow.show();
    }
  });

  const baseUrl = await getAppBaseUrl();
  const roomId = voicePanelWindow?.voiceRoomId || '';
  voiceControlWindow.loadURL(`${baseUrl}/voice-control/${roomId}`);

  voiceControlWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Track control window moves for detach/reattach (debounced to prevent snap-back)
  voiceControlWindow.on('move', () => {
    if (isMovingSynced) return;
    clearTimeout(controlDragEndTimer);
    controlDragEndTimer = setTimeout(() => {
      checkControlSnapState();
    }, 200);
  });

  voiceControlWindow.on('closed', () => {
    voiceControlWindow = null;
  });

  console.log('[VoiceControl] Created window for room:', roomId, `at (${ax + aw}, ${ay}) h=${ah}`);
}
// ─── End Voice Panel Window ──────────────────────────────────

// ─── Active Rooms Tracking (Cross-Window Unread Badge Fix) ───
// Maps webContents ID → roomId for rooms actively being viewed in any window
const activeRoomsByWindow = new Map();

/**
 * Broadcast the full set of active room IDs to all windows.
 * Each window can check this set to decide whether to increment unread counts.
 */
function broadcastActiveRooms() {
  const activeRoomIds = [...new Set(activeRoomsByWindow.values())];
  const allWindows = BrowserWindow.getAllWindows();
  for (const win of allWindows) {
    if (!win.isDestroyed()) {
      win.webContents.send('active-rooms-update', activeRoomIds);
    }
  }
}
// ─── End Active Rooms Tracking ───────────────────────────────

// Custom notification toast management
const notificationWindows = [];
const notificationDataMap = new WeakMap();
const NOTIF_WIDTH = appConfig.notification.width;
const NOTIF_HEIGHT = appConfig.notification.height;
const NOTIF_GAP = appConfig.notification.gap;
const NOTIF_MARGIN = appConfig.notification.margin;
const NOTIF_DURATION = appConfig.notification.duration;
const MAX_NOTIFICATIONS = appConfig.notification.maxCount;

function getLocalIP() {
  const os = require('os');
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

// Check if a server is reachable with a short timeout.
// Uses session-aware net.request so that setCertificateVerifyProc applies.
function checkServerReachable(url, timeoutMs = 2000) {
  return new Promise((resolve) => {
    try {
      // Use session partition to respect setCertificateVerifyProc for HTTPS
      const reqOptions = { url, method: 'HEAD' };
      const req = net.request(reqOptions);
      const timer = setTimeout(() => {
        req.abort();
        resolve(false);
      }, timeoutMs);
      req.on('response', () => {
        clearTimeout(timer);
        resolve(true);
      });
      req.on('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
      req.end();
    } catch {
      resolve(false);
    }
  });
}

// Cache resolved server URL so subsequent window creates are instant
let _cachedServerUrl = null;

// Get the server URL to load web content from.
// Both dev and production try localhost first to avoid NAT hairpinning issues.
// The renderer then uses window.location.origin for API calls (no external IP mismatch).
async function getServerUrl() {
  if (_cachedServerUrl) return _cachedServerUrl;

  let result;

  // 1. Explicit env var (highest priority, dev convenience)
  if (process.env.VITE_DEV_URL) {
    result = process.env.VITE_DEV_URL;
  }

  // 2. User-configured override from runtime config.json
  if (!result && appConfig.server?.apiUrl) {
    console.log(`[Electron] Using config.json server URL: ${appConfig.server.apiUrl}`);
    result = appConfig.server.apiUrl;
  }

  // 3. Auto-detect local servers (both dev and packaged)
  //    In dev: try Vite ports first (hot reload), then Express
  //    In packaged: try Express ports on localhost (avoids NAT hairpinning)
  //    Also tries HTTPS for each candidate URL
  if (!result) {
    const ports = isDev
      ? [3000, 5175, 5173, 5174, 3002, 3001]   // Dev: Vite ports first (3000 is configured in vite.config)
      : [3001, 3000, 8080];                      // Packaged: Express ports
    const host = getLocalIP();
    const hosts = host !== 'localhost' ? ['localhost', host] : ['localhost'];

    for (const h of hosts) {
      for (const port of ports) {
        // Try HTTPS first, then HTTP
        for (const proto of ['https', 'http']) {
          const url = `${proto}://${h}:${port}/`;
          const ok = await checkServerReachable(url, isDev ? 2000 : 1500);
          if (ok) {
            console.log(`[Electron] Auto-detect: found server at ${proto}://${h}:${port}`);
            result = `${proto}://${h}:${port}`;
            break;
          }
        }
        if (result) break;
      }
      if (result) break;
    }
  }

  // 4. Build-time server URL from app.config.js (production fallback — remote server)
  if (!result && buildConfig.SERVER_URL) {
    const configUrl = buildConfig.SERVER_URL;
    // Verify the configured URL is actually reachable
    const configOk = await checkServerReachable(configUrl + '/', 3000);
    if (configOk) {
      console.log(`[Electron] Using build-time server URL (verified): ${configUrl}`);
      result = configUrl;
    } else {
      console.warn(`[Electron] Build-time URL not reachable: ${configUrl}`);
      // Fallback: try HTTP direct to Express port 3001 on same host
      try {
        const configHost = new URL(configUrl).hostname;
        const httpFallback = `http://${configHost}:3001`;
        const httpOk = await checkServerReachable(httpFallback + '/', 2000);
        if (httpOk) {
          console.log(`[Electron] Using HTTP fallback: ${httpFallback}`);
          result = httpFallback;
        } else {
          // Use configured URL anyway (cert might work in renderer via setCertificateVerifyProc)
          console.log(`[Electron] Using build-time URL (unverified): ${configUrl}`);
          result = configUrl;
        }
      } catch {
        result = configUrl;
      }
    }
  }

  if (!result) result = 'http://localhost:3001';

  _cachedServerUrl = result;
  return result;
}

function createWindow() {
  // Restore saved main window size if available
  const savedSizes = loadWindowSizes();
  const savedMain = savedSizes['main'];

  mainWindow = new BrowserWindow({
    width: savedMain?.width || 720,
    height: savedMain?.height || 640,
    minWidth: 500,
    minHeight: 600,
    title: 'AnonChat',
    icon: path.join(__dirname, 'icons', 'icon.png'),
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
    frame: false,
    transparent: false,
    autoHideMenuBar: true,
    // Show immediately so the local splash animation is visible during load
    show: !startMinimizedOnBoot,
  });

  // Track main window resize to persist size
  trackWindowResize(mainWindow, 'main');

  // If started minimized, clear the flag (tray-only on first boot)
  if (startMinimizedOnBoot) {
    startMinimizedOnBoot = false;
  }

  // ─── Splash-first loading strategy ─────────────────────────────
  // 1. Load local splash.html instantly (cyberpunk grid intro)
  // 2. Detect API server URL in parallel (for API/Socket.IO calls only)
  // 3. After splash: load app from local dist (app:// protocol) or dev server
  const splashPath = path.join(__dirname, 'splash.html');
  mainWindow.loadFile(splashPath);
  console.log('[Electron] Loaded local splash screen');

  const splashStartTime = Date.now();
  const MIN_SPLASH_MS = 5000; // Minimum 5 seconds of intro screen

  // Determine rendering mode:
  // - If web dist exists AND not in dev mode → local rendering via app:// protocol
  // - Otherwise → remote rendering from Vite dev server (hot reload)
  const useLocalRendering = webDistExists && !isDev;

  if (useLocalRendering) {
    // LOCAL RENDERING: app loads from bundled web assets, only API calls go to server.
    // CRITICAL: process.env.API_URL MUST be set BEFORE loadURL so that preload.js
    // picks up the correct value (preload captures it once at page-load time).
    const serverUrlPromise = getServerUrl().then((serverUrl) => {
      console.log(`[Electron] API server URL resolved: ${serverUrl}`);
      process.env.API_URL = serverUrl;
      return serverUrl;
    }).catch(() => {
      console.warn('[Electron] Failed to resolve API server URL, using build-time default');
      const fallback = buildConfig.SERVER_URL || 'http://localhost:3001';
      process.env.API_URL = fallback;
      return fallback;
    });

    const elapsed = Date.now() - splashStartTime;
    const remaining = Math.max(0, MIN_SPLASH_MS - elapsed);
    const splashPromise = new Promise(resolve => setTimeout(resolve, remaining));

    // Wait for BOTH splash timer AND server URL resolution before loading the page
    Promise.all([serverUrlPromise, splashPromise]).then(([serverUrl]) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        console.log(`[Electron] Loading app from local dist (app:// protocol), API → ${serverUrl}`);
        // Load root URL (not /index.html) so window.location.pathname = '/'
        // which matches React Router's index route. Loading /index.html would
        // set pathname to '/index.html' which doesn't match any defined route.
        mainWindow.loadURL('app://.');
      }
    });
  } else {
    // REMOTE RENDERING: load from Vite dev server (dev mode / no dist available)
    getServerUrl().then((serverUrl) => {
      console.log(`[Electron] Server URL resolved: ${serverUrl}`);
      // Also set process.env.API_URL so IPC get-api-url has a value in dev mode
      if (!process.env.API_URL) process.env.API_URL = serverUrl;
      const elapsed = Date.now() - splashStartTime;
      const remaining = Math.max(0, MIN_SPLASH_MS - elapsed);

      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          console.log(`[Electron] Navigating to dev server: ${serverUrl}`);
          mainWindow.loadURL(serverUrl);
        }
      }, remaining);
    }).catch((err) => {
      console.error('[Electron] Failed to resolve server URL:', err);
      // Fallback: try build-time URL
      const fallback = buildConfig.SERVER_URL || 'http://localhost:3001';
      const elapsed = Date.now() - splashStartTime;
      const remaining = Math.max(0, MIN_SPLASH_MS - elapsed);
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          console.log(`[Electron] Navigating to fallback: ${fallback}`);
          mainWindow.loadURL(fallback);
        }
      }, remaining);
    });
  }
  // --- did-fail-load / did-finish-load handlers ---
  let loadRetryCount = 0;
  const MAX_LOAD_RETRIES = 3;

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    console.error(`[Electron] Page load failed: code=${errorCode}, desc="${errorDescription}", url="${validatedURL}"`);
    if (loadRetryCount < MAX_LOAD_RETRIES && mainWindow && !mainWindow.isDestroyed()) {
      loadRetryCount++;
      console.log(`[Electron] Retrying page load (${loadRetryCount}/${MAX_LOAD_RETRIES}) in 2s...`);
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.reload();
        }
      }, 2000);
    } else {
      console.error(`[Electron] Max retries (${MAX_LOAD_RETRIES}) reached. Giving up.`);
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    const url = mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents.getURL() : '(destroyed)';
    console.log('[Electron] Page loaded successfully. URL:', url);
    loadRetryCount = 0; // Reset retry counter on success
  });


  // Auto-open voice panel when navigating to a chat room (main process detection)
  // Listen for both full navigation and in-page (pushState) navigation
  const handleNavigation = (_event, url) => {
    try {
      const urlObj = new URL(url);
      const chatMatch = urlObj.pathname.match(/^\/room\/([^/]+)/);
      if (chatMatch) {
        const roomId = chatMatch[1];
        console.log('[Electron] Detected room navigation:', roomId);
        if (voicePanelWindow && !voicePanelWindow.isDestroyed()) {
          voicePanelWindow.webContents.send('voice-panel-room-change', roomId);
        } else {
          createVoicePanelWindow(roomId, mainWindow).catch(err => {
            console.error('[Electron] Failed to auto-open voice panel:', err);
          });
        }
      }
    } catch (e) {
      // Ignore URL parse errors
    }
  };
  mainWindow.webContents.on('did-navigate-in-page', (event, url, _isMainFrame) => {
    handleNavigation(event, url);
  });
  mainWindow.webContents.on('did-navigate', (event, url) => {
    handleNavigation(event, url);
  });

  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  // Forward renderer error messages to terminal
  mainWindow.webContents.on('console-message', (_event, level, message, _line, sourceId) => {
    if (sourceId && sourceId.startsWith('devtools://')) return;
    // Only forward errors and [VoicePanel] messages
    if (level >= 2 || message.includes('[VoicePanel]')) {
      const levelStr = ['VERBOSE', 'INFO', 'WARN', 'ERROR'][level] || 'LOG';
      console.log(`[Renderer/${levelStr}] ${message}`);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Hide to tray instead of closing if child windows exist
  mainWindow.on('close', (e) => {
    if (!isQuitting && childWindows.size > 0) {
      e.preventDefault();
      mainWindow.hide();
      return;
    }
  });

  // Capture webContents ID before window is destroyed
  const mainWcId = mainWindow.webContents.id;

  mainWindow.on('closed', () => {
    // Clean up active room tracking for main window
    if (activeRoomsByWindow.has(mainWcId)) {
      activeRoomsByWindow.delete(mainWcId);
    }
    mainWindow = null;
    // Close all child windows when main window is actually destroyed
    for (const [id, win] of childWindows) {
      if (!win.isDestroyed()) win.close();
    }
    childWindows.clear();
    activeRoomsByWindow.clear();
  });
}

// Create a child window for a specific route (chat room, settings, announcements, etc.)
async function createChildWindow(route, options = {}, _callerEvent = null) {
  // Restore saved window size: room-specific key first, then generic route type fallback
  const routeType = getRouteType(route);
  const sizeKey = getSizeKey(route);
  const savedSizes = loadWindowSizes();
  const saved = savedSizes[sizeKey] || savedSizes[routeType];

  // Route-specific default sizes (chat rooms need more width)
  const defaultSizes = { room: { width: 640, height: 700 } };
  const defaultSize = defaultSizes[routeType] || { width: 440, height: 600 };

  const {
    width = saved?.width || defaultSize.width,
    height = saved?.height || defaultSize.height,
    minWidth = 360,
    minHeight = 400,
    title = 'AnonChat',
  } = options;

  // Check if a window for this route already exists
  if (childWindows.has(route)) {
    const existing = childWindows.get(route);
    if (!existing.isDestroyed()) {
      existing.focus();
      return route;
    }
    childWindows.delete(route);
  }

  // Position new window to the right of the parent/calling window
  let x, y;
  const callerWin = _callerEvent ? BrowserWindow.fromWebContents(_callerEvent.sender) : null;
  const parentWin = callerWin || mainWindow;
  if (parentWin && !parentWin.isDestroyed()) {
    const [px, py] = parentWin.getPosition();
    const [pw] = parentWin.getSize();
    const display = screen.getPrimaryDisplay();
    const { width: screenW } = display.workAreaSize;
    // Place to the right of parent window with a small gap
    const gap = 8;
    const proposedX = px + pw + gap;
    // If it would go off-screen, place it to the left of parent instead
    if (proposedX + width > screenW) {
      x = Math.max(0, px - width - gap);
    } else {
      x = proposedX;
    }
    y = py;
  }

  const childWin = new BrowserWindow({
    width,
    height,
    minWidth,
    minHeight,
    x,
    y,
    title,
    icon: path.join(__dirname, 'icons', 'icon.png'),
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      additionalArguments: ['--child-window'],
    },
    frame: false,
    transparent: false,
    autoHideMenuBar: true,
    show: false,
    parent: null,
  });

  // Use did-finish-load instead of ready-to-show to prevent flickering
  // (ready-to-show fires before React hydration, causing black flash)
  childWin.webContents.once('did-finish-load', () => {
    childWin.show();
  });

  const baseUrl = await getAppBaseUrl();
  childWin.loadURL(`${baseUrl}${route}`);

  childWin.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Capture webContents ID before window is destroyed — accessing
  // childWin.webContents after 'closed' event throws "Object has been destroyed"
  const childWcId = childWin.webContents.id;

  childWin.on('closed', () => {
    childWindows.delete(route);
    // Clean up active room tracking for this window
    if (activeRoomsByWindow.has(childWcId)) {
      activeRoomsByWindow.delete(childWcId);
      broadcastActiveRooms();
    }
  });

  // Track resize to persist window size.
  // For room windows, save both the room-specific key and the generic "room" key
  // so new rooms inherit a reasonable default size.
  const resizeKeys = (sizeKey !== routeType) ? [sizeKey, routeType] : [routeType];
  trackWindowResize(childWin, resizeKeys);

  // Forward important renderer logs (errors, voice panel, ChatPage) to terminal
  childWin.webContents.on('console-message', (_event, level, message, _line, sourceId) => {
    if (sourceId && sourceId.startsWith('devtools://')) return;
    if (level >= 2 || message.includes('[VoicePanel]') || message.includes('[ChatPage]')) {
      const levelStr = ['VERBOSE', 'INFO', 'WARN', 'ERROR'][level] || 'LOG';
      console.log(`[Child/${levelStr}] ${message}`);
    }
  });

  childWindows.set(route, childWin);
  return route;
}

// Create a media viewer window with optimized settings for viewing images/videos
async function createMediaViewerWindow(mediaUrl, mediaType, options = {}) {
  // Restore saved window size for media-viewer route type if available
  const routeType = 'media-viewer';
  const savedSizes = loadWindowSizes();
  const saved = savedSizes[routeType];

  const {
    width = saved?.width || 800,
    height = saved?.height || 600,
  } = options;

  // Build the route with query params
  const encodedUrl = encodeURIComponent(mediaUrl);
  const route = `/media-viewer?url=${encodedUrl}&type=${mediaType}`;

  // Check if a window for this exact media already exists
  if (childWindows.has(route)) {
    const existing = childWindows.get(route);
    if (!existing.isDestroyed()) {
      existing.focus();
      return route;
    }
    childWindows.delete(route);
  }

  // Get the screen size for sensible defaults
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenW, height: screenH } = primaryDisplay.workAreaSize;
  const winW = Math.min(width, Math.round(screenW * 0.8));
  const winH = Math.min(height, Math.round(screenH * 0.8));

  // Center the window on screen
  const x = Math.round((screenW - winW) / 2);
  const y = Math.round((screenH - winH) / 2);

  const mediaWin = new BrowserWindow({
    width: winW,
    height: winH,
    minWidth: 400,
    minHeight: 300,
    x,
    y,
    title: mediaType === 'video' ? '동영상' : '사진',
    icon: path.join(__dirname, 'icons', 'icon.png'),
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      additionalArguments: ['--child-window'],
    },
    frame: false,
    transparent: false,
    autoHideMenuBar: true,
    show: false,
  });

  mediaWin.once('ready-to-show', () => {
    mediaWin.show();
  });

  const baseUrl = await getAppBaseUrl();
  mediaWin.loadURL(`${baseUrl}${route}`);

  mediaWin.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mediaWin.on('closed', () => {
    childWindows.delete(route);
  });

  // Track resize to persist window size for media-viewer
  trackWindowResize(mediaWin, routeType);

  childWindows.set(route, mediaWin);
  return route;
}

// Custom notification toast window (KakaoTalk/Discord style)
let _lastNotificationTime = 0;
const NOTIF_THROTTLE_MS = 500;

function showCustomNotification(data) {
  console.log('[Notification] showCustomNotification called:', JSON.stringify(data).slice(0, 200));

  // Throttle: skip if a notification was shown less than 500ms ago to prevent rapid spam
  const now = Date.now();
  if (now - _lastNotificationTime < NOTIF_THROTTLE_MS) {
    console.log('[Notification] Throttled (too soon after last notification)');
    return;
  }
  _lastNotificationTime = now;

  // Skip notification if the room is already open and focused in a child window
  if (data.roomId) {
    const roomRoute = `/room/${data.roomId}`;
    for (const [route, childWin] of childWindows) {
      if (route.startsWith(roomRoute) && !childWin.isDestroyed() && childWin.isFocused()) {
        console.log(`[Notification] Room ${data.roomId} is focused in child window, skipping`);
        return;
      }
    }
  }

  // Close all existing notifications (KakaoTalk style: only show the latest one)
  // NOTE: We copy the array and clear it BEFORE closing windows.
  // The old while-loop called existing.close() which triggers the 'closed' event
  // asynchronously, so the window stayed in the array causing an infinite loop freeze.
  const toClose = [...notificationWindows];
  notificationWindows.length = 0;
  for (const existing of toClose) {
    if (existing && !existing.isDestroyed()) {
      try { existing.close(); } catch (_e) { /* already closing */ }
    }
  }

  const display = screen.getPrimaryDisplay();
  const { width: screenW, height: screenH } = display.workAreaSize;

  const stackIndex = notificationWindows.length;
  const x = Math.max(0, screenW - NOTIF_WIDTH - NOTIF_MARGIN);
  const y = Math.max(0, screenH - (NOTIF_HEIGHT + NOTIF_GAP) * (stackIndex + 1) - NOTIF_MARGIN);

  console.log(`[Notification] Position: x=${x}, y=${y}, screen=${screenW}x${screenH}`);

  const notifHtmlPath = path.join(__dirname, 'notification.html');

  let win;
  try {
    win = new BrowserWindow({
      width: NOTIF_WIDTH,
      height: NOTIF_HEIGHT,
      x, y,
      frame: false,
      transparent: false,
      backgroundColor: appConfig.notification.backgroundColor,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      focusable: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload-notification.js'),
        nodeIntegration: false,
        contextIsolation: true,
      },
    });
  } catch (err) {
    console.error('[Notification] Failed to create notification window:', err);
    return;
  }

  notificationDataMap.set(win, data);

  win.loadFile(notifHtmlPath).catch((err) => {
    console.error('[Notification] Failed to load notification.html:', err);
    if (win && !win.isDestroyed()) {
      try { win.close(); } catch (_e) { /* ignore */ }
    }
  });

  win.webContents.on('did-fail-load', (_e, code, desc) => {
    console.error(`[Notification] did-fail-load: code=${code}, desc=${desc}`);
  });

  win.webContents.on('did-finish-load', () => {
    if (win.isDestroyed()) return;
    console.log('[Notification] did-finish-load, sending data and showing window');
    // Inject current theme colors if available
    const enrichedData = { ...data };
    if (currentTheme && !enrichedData.themeColors) {
      enrichedData.themeColors = currentTheme;
    }
    win.webContents.send('notification-data', enrichedData);
    win.showInactive();
  });

  const timer = setTimeout(() => {
    fadeOutAndClose(win);
  }, NOTIF_DURATION);

  win.on('closed', () => {
    clearTimeout(timer);
    const idx = notificationWindows.indexOf(win);
    if (idx !== -1) notificationWindows.splice(idx, 1);
    notificationDataMap.delete(win);
    repositionNotifications();
  });

  notificationWindows.push(win);

  // Flash taskbar like Discord/KakaoTalk
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isFocused()) {
    mainWindow.flashFrame(true);
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.flashFrame(false);
    }, 3000);
  }
}

// Fade out notification smoothly before closing
function fadeOutAndClose(win) {
  if (!win || win.isDestroyed()) return;
  try {
    win.webContents.send('notification-fade-out');
    // Wait for fade-out animation (250ms) then close
    setTimeout(() => {
      if (win && !win.isDestroyed()) {
        try { win.close(); } catch (_e) { /* already destroyed */ }
      }
    }, 280);
  } catch (_e) {
    try {
      if (win && !win.isDestroyed()) win.close();
    } catch (_e2) { /* already destroyed */ }
  }
}

function repositionNotifications() {
  const display = screen.getPrimaryDisplay();
  const { width: screenW, height: screenH } = display.workAreaSize;
  notificationWindows.forEach((win, i) => {
    if (!win.isDestroyed()) {
      const x = screenW - NOTIF_WIDTH - NOTIF_MARGIN;
      const y = screenH - (NOTIF_HEIGHT + NOTIF_GAP) * (i + 1) - NOTIF_MARGIN;
      win.setPosition(x, y, true);
    }
  });
}

// IPC handlers for multi-window
ipcMain.handle('open-window', async (event, route, options) => {
  return createChildWindow(route, options, event);
});

ipcMain.handle('open-media-viewer', async (_event, mediaUrl, mediaType, options) => {
  return createMediaViewerWindow(mediaUrl, mediaType || 'image', options);
});

ipcMain.handle('close-window', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) {
    win.close();
  }
});

ipcMain.handle('close-windows-by-prefix', (_event, prefix) => {
  for (const [route, win] of childWindows) {
    if (route.startsWith(prefix) && !win.isDestroyed()) {
      win.close();
    }
  }
});

// Voice panel window IPC handlers
ipcMain.handle('open-voice-panel', async (event, roomId) => {
  console.log('[Electron] open-voice-panel IPC received, roomId:', roomId);
  try {
    const senderWin = BrowserWindow.fromWebContents(event.sender);
    await createVoicePanelWindow(roomId, senderWin);
    console.log('[Electron] Voice panel window created successfully');
  } catch (err) {
    console.error('[Electron] Failed to create voice panel window:', err);
  }
});

ipcMain.handle('close-voice-panel', () => {
  if (voicePanelWindow && !voicePanelWindow.isDestroyed()) {
    voicePanelWindow.close();
  }
});

ipcMain.handle('update-voice-panel-room', (_event, roomId) => {
  if (voicePanelWindow && !voicePanelWindow.isDestroyed()) {
    voicePanelWindow.webContents.send('voice-panel-room-change', roomId);
  }
});

ipcMain.handle('is-voice-panel-open', () => {
  return !!(voicePanelWindow && !voicePanelWindow.isDestroyed());
});

// Toggle voice panel visibility with slide animation
ipcMain.handle('toggle-voice-panel', () => {
  if (!voicePanelWindow || voicePanelWindow.isDestroyed()) return false;
  const isVisible = voicePanelWindow.isVisible();
  animateVoicePanelSlide(!isVisible);
  return !isVisible;
});

ipcMain.handle('voice-panel-resize', (_event, contentHeight) => {
  if (!voicePanelWindow || voicePanelWindow.isDestroyed()) return;
  const anchor = getVoiceAnchor();
  const maxH = anchor && !anchor.isDestroyed() ? anchor.getSize()[1] : 700;
  const minH = 60;
  const newH = Math.max(minH, Math.min(Math.ceil(contentHeight), maxH));
  const [curW, curH] = voicePanelWindow.getSize();
  if (Math.abs(curH - newH) < 2) return; // No significant change
  console.log(`[VoicePanel] resize: content=${contentHeight} → ${newH} (cur=${curW}x${curH})`);
  // Use isProgrammaticResize flag to allow resize through will-resize handler
  isProgrammaticResize = true;
  voicePanelWindow.setSize(curW, newH); // Use curW, not constant (may be mid-animation)
  isProgrammaticResize = false;
  // Verify resize applied
  const [, actualH] = voicePanelWindow.getSize();
  if (Math.abs(actualH - newH) > 2) {
    console.warn(`[VoicePanel] resize NOT applied: actual=${actualH} expected=${newH}, retrying with setBounds`);
    isProgrammaticResize = true;
    const [px, py] = voicePanelWindow.getPosition();
    voicePanelWindow.setBounds({ x: px, y: py, width: curW, height: newH });
    isProgrammaticResize = false;
  }
  // Re-sync position if snapped
  if (isVoiceSnapped && anchor && !anchor.isDestroyed()) {
    const [ax, ay] = anchor.getPosition();
    const [aw] = anchor.getSize();
    voicePanelWindow.setPosition(ax + aw + VOICE_CONTROL_WIDTH, ay);
  }
  syncScreenSharePosition();
});

// ─── Screen Share Multi-Window ──────────────────────────────
async function createScreenShareWindow() {
  if (screenShareWindow && !screenShareWindow.isDestroyed()) {
    screenShareWindow.focus();
    return;
  }

  // Position to the right of voice panel
  let x, y, h;
  if (voicePanelWindow && !voicePanelWindow.isDestroyed()) {
    const [px, py] = voicePanelWindow.getPosition();
    const [pw, ph] = voicePanelWindow.getSize();
    x = px + pw;
    y = py;
    h = ph;
  } else {
    h = SCREEN_SHARE_DEFAULT_HEIGHT;
  }

  // Check screen bounds
  if (x !== undefined) {
    const display = screen.getDisplayNearestPoint({ x, y });
    const rightEdge = display.workArea.x + display.workArea.width;
    if (x + SCREEN_SHARE_DEFAULT_WIDTH > rightEdge) {
      x = rightEdge - SCREEN_SHARE_DEFAULT_WIDTH;
    }
  }

  screenShareWindow = new BrowserWindow({
    width: SCREEN_SHARE_DEFAULT_WIDTH,
    height: h || SCREEN_SHARE_DEFAULT_HEIGHT,
    minWidth: 320,
    minHeight: 180,
    x,
    y,
    title: '화면 공유',
    icon: path.join(__dirname, 'icons', 'icon.png'),
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      additionalArguments: ['--child-window', '--screen-share-viewer'],
    },
    frame: false,
    transparent: false,
    roundedCorners: false,
    autoHideMenuBar: true,
    show: false,
    skipTaskbar: true,
    parent: null,
    resizable: true,
  });

  screenShareWindow.webContents.once('did-finish-load', () => {
    if (screenShareWindow && !screenShareWindow.isDestroyed()) {
      console.log('[ScreenShare] Window ready, showing');
      screenShareWindow.show();
    }
  });

  const baseUrl = await getAppBaseUrl();
  screenShareWindow.loadURL(`${baseUrl}/screen-share-viewer`);

  screenShareWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url);
    return { action: 'deny' };
  });

  screenShareWindow.on('closed', () => {
    screenShareWindow = null;
  });

  console.log('[ScreenShare] Created window');
}

function closeScreenShareWindow() {
  if (screenShareWindow && !screenShareWindow.isDestroyed()) {
    screenShareWindow.close();
  }
  screenShareWindow = null;
}

ipcMain.handle('open-screen-share-window', () => createScreenShareWindow());
ipcMain.handle('close-screen-share-window', () => closeScreenShareWindow());
// ─── End Screen Share Multi-Window ──────────────────────────

// Window control IPC handlers (frameless window)
ipcMain.handle('window-minimize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) win.minimize();
});

ipcMain.handle('window-maximize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) {
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  }
});

ipcMain.handle('window-close', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) win.close();
});

ipcMain.handle('window-is-maximized', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  return (win && !win.isDestroyed()) ? win.isMaximized() : false;
});

ipcMain.handle('window-set-size', (event, width, height, animate) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) {
    win.setSize(width, height, !!animate);
  }
});

// Synchronous version — blocks renderer until resize is applied.
// Used by useLayoutEffect to guarantee the window is wider before React paints.
ipcMain.on('window-set-size-sync', (event, width, height) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) {
    win.setSize(width, height, false);
  }
  event.returnValue = true;
});

ipcMain.handle('window-set-min-size', (event, width, height) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) {
    win.setMinimumSize(width, height);
  }
});

ipcMain.handle('window-get-size', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) {
    return win.getSize();
  }
  return [400, 640];
});

// ─── API URL IPC (dynamic resolution for local rendering) ────
ipcMain.handle('get-api-url', async () => {
  // If already resolved via process.env, return it
  if (process.env.API_URL) return process.env.API_URL;
  // Otherwise resolve now
  try {
    const url = await getServerUrl();
    process.env.API_URL = url;
    return url;
  } catch {
    return buildConfig.SERVER_URL || 'http://localhost:3001';
  }
});

// ─── Active Rooms IPC handlers (cross-window unread badge) ──
ipcMain.on('room-active', (event, roomId) => {
  const wcId = event.sender.id;
  if (roomId) {
    activeRoomsByWindow.set(wcId, roomId);
    // Auto-open voice panel — snap to the window that entered the room
    const senderWin = BrowserWindow.fromWebContents(event.sender);
    if (senderWin && !senderWin.isDestroyed()) {
      if (voicePanelWindow && !voicePanelWindow.isDestroyed()) {
        voicePanelWindow.webContents.send('voice-panel-room-change', roomId);
        // Re-anchor to sender window if different
        if (senderWin !== voicePanelAnchor) {
          attachVoicePanelToAnchor(senderWin);
          syncVoicePanelPosition();
        }
      } else {
        createVoicePanelWindow(roomId, senderWin).catch(err => {
          console.error('[Electron] Failed to create voice panel:', err);
        });
      }
    }
  }
  broadcastActiveRooms();
});

ipcMain.on('room-inactive', (event, roomId) => {
  const wcId = event.sender.id;
  // Only remove if the stored roomId matches (prevents stale removals)
  if (activeRoomsByWindow.get(wcId) === roomId) {
    activeRoomsByWindow.delete(wcId);
  }
  broadcastActiveRooms();
});

ipcMain.handle('get-active-rooms', () => {
  return [...new Set(activeRoomsByWindow.values())];
});

// ─── Desktop Settings IPC handlers ──────────────────────────
ipcMain.handle('get-login-item-settings', () => {
  return app.getLoginItemSettings();
});

ipcMain.handle('set-login-item-settings', (_event, openAtLogin) => {
  app.setLoginItemSettings({ openAtLogin });
  return app.getLoginItemSettings();
});

ipcMain.handle('get-start-minimized', () => {
  return appConfig.app.startMinimized === true;
});

ipcMain.handle('set-start-minimized', (_event, enabled) => {
  appConfig.app.startMinimized = !!enabled;
  saveConfig(appConfig);
  return appConfig.app.startMinimized;
});

ipcMain.handle('get-server-url', () => {
  return appConfig.server?.apiUrl || '';
});

ipcMain.handle('set-server-url', (_event, url) => {
  if (!appConfig.server) appConfig.server = {};
  appConfig.server.apiUrl = url || '';
  process.env.API_URL = url || '';
  saveConfig(appConfig);
  return appConfig.server.apiUrl;
});

ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

ipcMain.handle('check-for-updates', async () => {
  if (!autoUpdater) return { available: false, error: 'Auto-updater not available (electron-updater not loaded)' };
  try {
    console.log('[AutoUpdater] Manual update check triggered from renderer');
    const result = await autoUpdater.checkForUpdates();
    const available = !!result?.updateInfo;
    const version = result?.updateInfo?.version;
    console.log(`[AutoUpdater] Manual check result: available=${available}, version=${version}`);
    return { available, version, currentVersion: app.getVersion() };
  } catch (err) {
    console.error('[AutoUpdater] Manual check error:', err.message);
    return { available: false, error: err.message, currentVersion: app.getVersion() };
  }
});

// System tray (KakaoTalk-style keep-alive)
function createTray() {
  // Use dedicated tray icon (small, optimized for system tray)
  const trayIcoPath = path.join(__dirname, 'icons', 'tray.ico');
  const trayPngPath = path.join(__dirname, 'icons', 'tray.png');

  let icon = nativeImage.createFromPath(trayIcoPath);
  if (icon.isEmpty()) {
    console.log('[Tray] tray.ico empty, trying tray.png');
    icon = nativeImage.createFromPath(trayPngPath);
  }
  // Final fallback: use main app icon
  if (icon.isEmpty()) {
    console.log('[Tray] tray icons failed, falling back to icon.ico');
    icon = nativeImage.createFromPath(path.join(__dirname, 'icons', 'icon.ico'));
  }

  if (icon.isEmpty()) {
    console.error('[Tray] All icon files failed to load. Tray may not show.');
  } else {
    // Resize to 16x16 for system tray (Windows standard)
    icon = icon.resize({ width: 16, height: 16 });
    console.log(`[Tray] Icon loaded, size: ${icon.getSize().width}x${icon.getSize().height}`);
  }

  tray = new Tray(icon);
  tray.setToolTip('AnonChat');

  // Native context menu (reliable on all Windows versions)
  const contextMenu = Menu.buildFromTemplate([
    {
      label: '열기',
      click: () => showOrCreateMainWindow(),
    },
    {
      label: '게임 오버레이 (Ctrl+Shift+O)',
      click: () => toggleOverlay(),
    },
    { type: 'separator' },
    {
      label: '종료',
      click: () => { isQuitting = true; app.quit(); },
    },
  ]);
  tray.setContextMenu(contextMenu);

  tray.on('double-click', () => {
    showOrCreateMainWindow();
  });

  tray.on('click', () => {
    showOrCreateMainWindow();
  });
}

// ─── Voice Status for Tray ───────────────────────────────────
let voiceStatus = { connected: false, channelName: null, muted: false, deafened: false };
let _trayUpdateTimer = null;

ipcMain.on('voice-status-update', (_event, status) => {
  voiceStatus = status;
  // Debounce tray update (voice state changes can be rapid)
  if (_trayUpdateTimer) clearTimeout(_trayUpdateTimer);
  _trayUpdateTimer = setTimeout(updateTrayForVoice, 100);
});

function updateTrayForVoice() {
  if (!tray || tray.isDestroyed()) return;

  // Update tooltip
  let tooltip = 'AnonChat';
  if (voiceStatus.connected) {
    tooltip += ` - 음성: ${voiceStatus.channelName || '연결됨'}`;
    if (voiceStatus.muted) tooltip += ' (음소거)';
    if (voiceStatus.deafened) tooltip += ' (헤드셋 끔)';
  }
  tray.setToolTip(tooltip);

  // Rebuild context menu with voice controls
  const menuTemplate = [
    { label: '열기', click: () => showOrCreateMainWindow() },
    { label: '게임 오버레이 (Ctrl+Shift+O)', click: () => toggleOverlay() },
    { type: 'separator' },
  ];

  if (voiceStatus.connected) {
    menuTemplate.push(
      {
        label: voiceStatus.muted ? '🔇 마이크 켜기' : '🎤 마이크 끄기',
        click: () => {
          const allWindows = BrowserWindow.getAllWindows();
          for (const win of allWindows) {
            if (!win.isDestroyed()) win.webContents.send('voice-toggle-mute');
          }
        },
      },
      {
        label: voiceStatus.deafened ? '🔇 헤드셋 켜기' : '🎧 헤드셋 끄기',
        click: () => {
          const allWindows = BrowserWindow.getAllWindows();
          for (const win of allWindows) {
            if (!win.isDestroyed()) win.webContents.send('voice-toggle-deafen');
          }
        },
      },
      {
        label: '📞 음성 연결 끊기',
        click: () => {
          const allWindows = BrowserWindow.getAllWindows();
          for (const win of allWindows) {
            if (!win.isDestroyed()) win.webContents.send('voice-disconnect');
          }
        },
      },
      { type: 'separator' },
    );
  }

  menuTemplate.push({
    label: '종료',
    click: () => { isQuitting = true; app.quit(); },
  });

  tray.setContextMenu(Menu.buildFromTemplate(menuTemplate));
}

function showOrCreateMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    // Navigate to home route to prevent showing stale chat room
    mainWindow.webContents.send('navigate-home');
  } else {
    createWindow();
  }
}

// ─── Game Overlay Chat ───────────────────────────────────────

async function createOverlayWindow() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    setOverlayMode('readonly');
    return;
  }

  const display = screen.getPrimaryDisplay();
  const { width: sw, height: sh } = display.workAreaSize;

  overlayWindow = new BrowserWindow({
    width: 380,
    height: 500,
    x: sw - 400,
    y: sh - 540,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      additionalArguments: ['--overlay-window'],
    },
    show: false,
  });

  // Use 'screen-saver' level for highest z-order (above borderless-windowed games)
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');

  // Start hidden — fully click-through, invisible
  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayMode = 'hidden';

  const route = '/overlay';
  const baseUrl = await getAppBaseUrl();
  overlayWindow.loadURL(`${baseUrl}${route}`);

  overlayWindow.once('ready-to-show', () => {
    // Show window but start in read-only mode (visible, passthrough)
    overlayWindow.showInactive();
    setOverlayMode('readonly');
    // Also create the toast notification window
    createOverlayToastWindow();
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
    overlayMode = 'hidden';
    // Also close toast window
    if (overlayToastWindow && !overlayToastWindow.isDestroyed()) {
      overlayToastWindow.close();
    }
    overlayToastWindow = null;
  });
}

/**
 * Set overlay mode: 'hidden' | 'readonly' | 'input'
 *
 * hidden:   Window hidden or fully transparent, no input capture
 * readonly: Compact message feed visible, click-through (no input capture)
 * input:    Full UI, keyboard focus captured, interactive
 */
function setOverlayMode(mode) {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;

  overlayMode = mode;

  switch (mode) {
    case 'hidden':
      // Reset to passthrough before hiding
      overlayWindow.setIgnoreMouseEvents(true, { forward: true });
      overlayWindow.setFocusable(false);
      overlayWindow.hide();
      break;

    case 'readonly':
      // Visible but click-through — game keeps focus
      if (!overlayWindow.isVisible()) overlayWindow.showInactive();
      overlayWindow.setIgnoreMouseEvents(true, { forward: true });
      overlayWindow.blur();
      overlayWindow.setFocusable(false);
      break;

    case 'input':
      // Interactive — capture mouse/keyboard
      if (!overlayWindow.isVisible()) overlayWindow.showInactive();
      overlayWindow.setFocusable(true);
      overlayWindow.setIgnoreMouseEvents(false);
      overlayWindow.focus();
      break;
  }

  // Notify renderer of mode change
  if (!overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('overlay-mode-changed', overlayMode);
  }
}

function toggleOverlay() {
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    createOverlayWindow();
    return;
  }
  if (overlayMode === 'hidden') {
    setOverlayMode('readonly');
  } else {
    // Any visible state → hide
    setOverlayMode('hidden');
  }
}

function toggleOverlayInput() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  if (overlayMode === 'readonly') {
    setOverlayMode('input');
  } else if (overlayMode === 'input') {
    setOverlayMode('readonly');
  }
  // If hidden, do nothing (use Ctrl+Shift+O first)
}

// Register global shortcuts for overlay
function registerOverlayShortcuts() {
  // Ctrl+Shift+O: Toggle overlay visibility
  globalShortcut.register('Ctrl+Shift+O', () => {
    toggleOverlay();
  });
  // Ctrl+Shift+Enter: Toggle input mode (interact vs passthrough)
  globalShortcut.register('Ctrl+Shift+Enter', () => {
    toggleOverlayInput();
  });
  // Ctrl+Shift+T: Toggle overlay transparency
  globalShortcut.register('Ctrl+Shift+T', () => {
    toggleOverlayOpacity();
  });
}

// ─── Annotation Overlay (TeamViewer-style) ───────────────────
// Full-screen transparent overlay for rendering remote whiteboard annotations
// on the screen sharer's actual desktop (not inside the web view).

async function createAnnotationOverlay(channelId) {
  if (annotationOverlayWin && !annotationOverlayWin.isDestroyed()) {
    annotationOverlayWin.close();
  }

  const display = screen.getPrimaryDisplay();
  const { width, height } = display.workAreaSize;

  annotationOverlayWin = new BrowserWindow({
    width,
    height,
    x: 0,
    y: 0,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  annotationOverlayWin.setAlwaysOnTop(true, 'screen-saver');
  annotationOverlayWin.setIgnoreMouseEvents(true, { forward: true });

  const baseUrl = await getAppBaseUrl();
  annotationOverlayWin.loadURL(`${baseUrl}/annotation-overlay?channelId=${channelId}`);

  annotationOverlayWin.once('ready-to-show', () => {
    if (annotationOverlayWin && !annotationOverlayWin.isDestroyed()) {
      annotationOverlayWin.showInactive();
    }
  });

  annotationOverlayWin.on('closed', () => {
    annotationOverlayWin = null;
  });
}

// ─── Push-to-Talk (PTT) System ───────────────────────────────
// Convert browser KeyboardEvent.code to Electron accelerator format
// Handles legacy config values saved in browser format (e.g., "KeyV" → "V")
function normalizeKeybind(keybind) {
  if (!keybind) return keybind;
  // Split modifiers and key
  const parts = keybind.split('+');
  let key = parts.pop();
  if (key.startsWith('Key')) key = key.slice(3);           // KeyV → V
  else if (key.startsWith('Digit')) key = key.slice(5);    // Digit1 → 1
  else if (key === 'Backquote') key = '`';
  else if (key === 'Minus') key = '-';
  else if (key === 'Equal') key = '=';
  else if (key === 'BracketLeft') key = '[';
  else if (key === 'BracketRight') key = ']';
  else if (key === 'Backslash') key = '\\';
  else if (key === 'Semicolon') key = ';';
  else if (key === 'Quote') key = "'";
  else if (key === 'Comma') key = ',';
  else if (key === 'Period') key = '.';
  else if (key === 'Slash') key = '/';
  parts.push(key);
  return parts.join('+');
}

let pttRegistered = false;
let pttKeybind = normalizeKeybind(appConfig.voice?.ptt?.keybind || DEFAULT_CONFIG.voice.ptt.keybind);
let pttEnabled = appConfig.voice?.ptt?.enabled || false;
let pttKeycode = null;
let pttRequiredModifiers = []; // [ [leftKeycode, rightKeycode], ... ]
let pttMainKey = '';            // main key name from accelerator (e.g., 'F13', 'V')
let pttNeedsCtrl = false;
let pttNeedsShift = false;
let pttNeedsAlt = false;
let pttKeyHeld = false;         // dedup: true while PTT key is held down (prevents key-repeat)
let uiohookStarted = false;
let uiohookAvailable = false;   // tracks whether uiohook actually started successfully
const pressedKeys = new Set();

// Map Electron accelerator key names to uiohook keycodes
const ACCELERATOR_TO_UIOHOOK = UiohookKey ? {
  // Letters
  'A': UiohookKey.A, 'B': UiohookKey.B, 'C': UiohookKey.C, 'D': UiohookKey.D,
  'E': UiohookKey.E, 'F': UiohookKey.F, 'G': UiohookKey.G, 'H': UiohookKey.H,
  'I': UiohookKey.I, 'J': UiohookKey.J, 'K': UiohookKey.K, 'L': UiohookKey.L,
  'M': UiohookKey.M, 'N': UiohookKey.N, 'O': UiohookKey.O, 'P': UiohookKey.P,
  'Q': UiohookKey.Q, 'R': UiohookKey.R, 'S': UiohookKey.S, 'T': UiohookKey.T,
  'U': UiohookKey.U, 'V': UiohookKey.V, 'W': UiohookKey.W, 'X': UiohookKey.X,
  'Y': UiohookKey.Y, 'Z': UiohookKey.Z,
  // Numbers
  '0': UiohookKey['0'], '1': UiohookKey['1'], '2': UiohookKey['2'], '3': UiohookKey['3'],
  '4': UiohookKey['4'], '5': UiohookKey['5'], '6': UiohookKey['6'], '7': UiohookKey['7'],
  '8': UiohookKey['8'], '9': UiohookKey['9'],
  // Function keys
  'F1': UiohookKey.F1, 'F2': UiohookKey.F2, 'F3': UiohookKey.F3, 'F4': UiohookKey.F4,
  'F5': UiohookKey.F5, 'F6': UiohookKey.F6, 'F7': UiohookKey.F7, 'F8': UiohookKey.F8,
  'F9': UiohookKey.F9, 'F10': UiohookKey.F10, 'F11': UiohookKey.F11, 'F12': UiohookKey.F12,
  'F13': UiohookKey.F13, 'F14': UiohookKey.F14, 'F15': UiohookKey.F15, 'F16': UiohookKey.F16,
  'F17': UiohookKey.F17, 'F18': UiohookKey.F18, 'F19': UiohookKey.F19, 'F20': UiohookKey.F20,
  'F21': UiohookKey.F21, 'F22': UiohookKey.F22, 'F23': UiohookKey.F23, 'F24': UiohookKey.F24,
  // Special keys
  'Space': UiohookKey.Space, 'Tab': UiohookKey.Tab, 'Enter': UiohookKey.Enter,
  'Backspace': UiohookKey.Backspace, 'Delete': UiohookKey.Delete, 'Escape': UiohookKey.Escape,
  'CapsLock': UiohookKey.CapsLock, 'Insert': UiohookKey.Insert,
  'Home': UiohookKey.Home, 'End': UiohookKey.End,
  'PageUp': UiohookKey.PageUp, 'PageDown': UiohookKey.PageDown,
  // Arrow keys (Electron accelerator format)
  'Up': UiohookKey.ArrowUp, 'Down': UiohookKey.ArrowDown,
  'Left': UiohookKey.ArrowLeft, 'Right': UiohookKey.ArrowRight,
  // Symbols (after normalizeKeybind converts browser codes to characters)
  '`': UiohookKey.Backquote, '-': UiohookKey.Minus, '=': UiohookKey.Equal,
  '[': UiohookKey.BracketLeft, ']': UiohookKey.BracketRight, '\\': UiohookKey.Backslash,
  ';': UiohookKey.Semicolon, "'": UiohookKey.Quote, ',': UiohookKey.Comma,
  '.': UiohookKey.Period, '/': UiohookKey.Slash,
} : {};

// Modifier keycodes for matching Ctrl/Shift/Alt in accelerators
const MODIFIER_TO_UIOHOOK = UiohookKey ? {
  'Ctrl': [UiohookKey.Ctrl, UiohookKey.CtrlRight],
  'Shift': [UiohookKey.Shift, UiohookKey.ShiftRight],
  'Alt': [UiohookKey.Alt, UiohookKey.AltRight],
  'Meta': [UiohookKey.Meta, UiohookKey.MetaRight],
} : {};

function parsePttKeybind(keybind) {
  if (!keybind) return { keycode: null, modifiers: [] };
  const parts = keybind.split('+');
  const mainKey = parts[parts.length - 1];
  const modParts = parts.slice(0, -1);
  const keycode = ACCELERATOR_TO_UIOHOOK[mainKey] || null;
  const modifiers = modParts.map(m => MODIFIER_TO_UIOHOOK[m]).filter(Boolean);
  return { keycode, modifiers };
}

function checkPttModifiers() {
  for (const [left, right] of pttRequiredModifiers) {
    if (!pressedKeys.has(left) && !pressedKeys.has(right)) return false;
  }
  return true;
}

function broadcastPttEvent(channel) {
  // Dedup: prevent key-repeat and dual-source (uiohook + before-input-event) double-fire
  if (channel === 'ptt-key-down') {
    if (pttKeyHeld) return; // already held, skip repeat
    pttKeyHeld = true;
  } else {
    if (!pttKeyHeld) return; // no matching keydown, skip
    pttKeyHeld = false;
  }

  const allWindows = BrowserWindow.getAllWindows();
  for (const win of allWindows) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel);
    }
  }
}

function startUiohook() {
  if (uiohookStarted || !uIOhook) return;

  try {
    uIOhook.on('keydown', (e) => {
      pressedKeys.add(e.keycode);
      if (!pttRegistered || pttKeycode == null) return;
      if (e.keycode !== pttKeycode) return;
      if (!checkPttModifiers()) return;
      broadcastPttEvent('ptt-key-down');
    });

    uIOhook.on('keyup', (e) => {
      pressedKeys.delete(e.keycode);
      if (!pttRegistered || pttKeycode == null) return;
      if (e.keycode !== pttKeycode) return;
      broadcastPttEvent('ptt-key-up');
    });

    uIOhook.start();
    uiohookStarted = true;
    uiohookAvailable = true;
    console.log('[PTT] uiohook started (non-blocking global keyboard hook)');
  } catch (err) {
    console.warn('[PTT] uiohook failed to start:', err.message);
    console.log('[PTT] Falling back to in-app keyboard detection only');
    uiohookAvailable = false;
  }
}

function stopUiohook() {
  if (!uiohookStarted || !uIOhook) return;
  try {
    uIOhook.stop();
    uiohookStarted = false;
    console.log('[PTT] uiohook stopped');
  } catch {}
}

function registerPttShortcut() {
  unregisterPttShortcut();
  if (!pttEnabled || !pttKeybind) return;

  // Parse accelerator for in-app detection (before-input-event)
  const parts = pttKeybind.split('+');
  pttMainKey = parts[parts.length - 1];
  const modParts = parts.slice(0, -1);
  pttNeedsCtrl = modParts.includes('Ctrl');
  pttNeedsShift = modParts.includes('Shift');
  pttNeedsAlt = modParts.includes('Alt');

  // Parse accelerator for uiohook (global out-of-app detection)
  const parsed = parsePttKeybind(pttKeybind);
  pttKeycode = parsed.keycode;
  pttRequiredModifiers = parsed.modifiers;
  pttRegistered = true;

  // Start uiohook for global (out-of-app) detection — may fail for native module reasons
  if (uIOhook) {
    startUiohook();
  }

  console.log(`[PTT] Registered keybind: ${pttKeybind} (uiohook: ${uiohookAvailable ? 'active' : 'in-app only'})`);
}

function unregisterPttShortcut() {
  pttRegistered = false;
  pttKeycode = null;
  pttRequiredModifiers = [];
  pttMainKey = '';
  pttNeedsCtrl = false;
  pttNeedsShift = false;
  pttNeedsAlt = false;
  pttKeyHeld = false;
}

// ─── In-App PTT Detection (before-input-event) ───────────────
// Matches Electron accelerator key name against before-input-event input.key
function matchesPttInput(input) {
  if (!pttRegistered || !pttMainKey) return false;

  // Check modifiers match
  if (pttNeedsCtrl !== !!input.control) return false;
  if (pttNeedsShift !== !!input.shift) return false;
  if (pttNeedsAlt !== !!input.alt) return false;

  // Match main key: input.key is case-sensitive (e.g., 'F13', 'v', ' ')
  const inputKey = input.key;

  // Direct match (F-keys, special keys like Space, Tab, etc.)
  if (inputKey === pttMainKey) return true;

  // Case-insensitive match for single letter keys (accelerator: 'V', input.key: 'v')
  if (pttMainKey.length === 1 && inputKey.length === 1) {
    return inputKey.toUpperCase() === pttMainKey.toUpperCase();
  }

  // Space key: input.key is ' ', accelerator is 'Space'
  if (pttMainKey === 'Space' && inputKey === ' ') return true;

  return false;
}

// Attach in-app PTT detection to a BrowserWindow
function attachPttToWindow(win) {
  win.webContents.on('before-input-event', (_event, input) => {
    if (!pttRegistered) return;
    if (!matchesPttInput(input)) return;

    if (input.type === 'keyDown') {
      broadcastPttEvent('ptt-key-down');
    } else if (input.type === 'keyUp') {
      broadcastPttEvent('ptt-key-up');
    }
  });
}

// PTT IPC handlers
ipcMain.handle('ptt-get-config', () => {
  return appConfig.voice?.ptt || DEFAULT_CONFIG.voice.ptt;
});

ipcMain.handle('ptt-set-config', (_event, config) => {
  if (!appConfig.voice) appConfig.voice = { ...DEFAULT_CONFIG.voice };
  if (!appConfig.voice.ptt) appConfig.voice.ptt = { ...DEFAULT_CONFIG.voice.ptt };

  if (config.enabled !== undefined) {
    appConfig.voice.ptt.enabled = config.enabled;
    pttEnabled = config.enabled;
  }
  if (config.keybind) {
    const normalized = normalizeKeybind(config.keybind);
    appConfig.voice.ptt.keybind = normalized;
    pttKeybind = normalized;
  }
  if (config.mode) {
    appConfig.voice.ptt.mode = config.mode;
  }

  saveConfig(appConfig);

  // Re-register shortcut with new settings
  registerPttShortcut();

  return appConfig.voice.ptt;
});

// Overlay IPC handlers
ipcMain.handle('overlay-toggle-input', () => {
  toggleOverlayInput();
  return overlayMode;
});

ipcMain.handle('overlay-close', () => {
  setOverlayMode('hidden');
});

ipcMain.handle('overlay-get-mode', () => {
  return overlayMode;
});

ipcMain.handle('overlay-exit-input', () => {
  // Exit input mode → back to read-only (not hidden)
  if (overlayMode === 'input') {
    setOverlayMode('readonly');
  }
  return overlayMode;
});

ipcMain.handle('overlay-enter-input', () => {
  if (overlayMode === 'readonly') {
    setOverlayMode('input');
  }
  return overlayMode;
});

// ─── Overlay Toast Notification Window ──────────────────────────

function getToastWindowPosition() {
  const display = screen.getPrimaryDisplay();
  const { width: sw, height: sh } = display.workAreaSize;
  const winW = 300;
  const winH = 200;
  const margin = 12;

  // Custom pixel position takes priority over preset
  if (overlayNotifCustomX != null && overlayNotifCustomY != null) {
    return {
      x: Math.max(0, Math.min(sw - winW, overlayNotifCustomX)),
      y: Math.max(0, Math.min(sh - winH, overlayNotifCustomY)),
    };
  }

  switch (overlayNotifPosition) {
    case 'top-left':     return { x: margin, y: margin };
    case 'top-right':    return { x: sw - winW - margin, y: margin };
    case 'bottom-left':  return { x: margin, y: sh - winH - margin };
    case 'bottom-right': return { x: sw - winW - margin, y: sh - winH - margin };
    default:             return { x: sw - winW - margin, y: margin };
  }
}

function createOverlayToastWindow() {
  if (overlayToastWindow && !overlayToastWindow.isDestroyed()) return;

  const pos = getToastWindowPosition();

  overlayToastWindow = new BrowserWindow({
    width: 300,
    height: 200,
    x: pos.x,
    y: pos.y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload-overlay-toast.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
    show: false,
  });

  overlayToastWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayToastWindow.setIgnoreMouseEvents(true, { forward: true });

  overlayToastWindow.loadFile(path.join(__dirname, 'overlay-toast.html'));

  overlayToastWindow.once('ready-to-show', () => {
    overlayToastWindow.showInactive();
    if (!overlayToastWindow.isDestroyed()) {
      // Send initial position
      overlayToastWindow.webContents.send('overlay-toast-set-position', overlayNotifPosition);
      // Send initial theme if available
      if (currentTheme) {
        overlayToastWindow.webContents.send('theme-update', currentTheme);
      }
    }
  });

  overlayToastWindow.on('closed', () => {
    overlayToastWindow = null;
  });
}

function repositionToastWindow() {
  if (!overlayToastWindow || overlayToastWindow.isDestroyed()) return;
  const pos = getToastWindowPosition();
  overlayToastWindow.setPosition(pos.x, pos.y);
  overlayToastWindow.webContents.send('overlay-toast-set-position', overlayNotifPosition);
}

// ─── Overlay Opacity Toggle ─────────────────────────────────────

function toggleOverlayOpacity() {
  overlayOpaque = !overlayOpaque;
  // Notify overlay renderer
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('overlay-opacity-changed', overlayOpaque);
  }
}

ipcMain.handle('overlay-toggle-opacity', () => {
  toggleOverlayOpacity();
  return overlayOpaque;
});

ipcMain.handle('overlay-get-opacity', () => {
  return overlayOpaque;
});

// ─── Overlay Toast IPC ──────────────────────────────────────────

ipcMain.on('overlay-show-toast', (_event, data) => {
  if (overlayToastWindow && !overlayToastWindow.isDestroyed()) {
    overlayToastWindow.webContents.send('overlay-toast', data);
  }
});

ipcMain.handle('overlay-set-notif-position', (_event, position) => {
  overlayNotifPosition = position || 'top-right';
  // Clear custom position when selecting a preset
  overlayNotifCustomX = null;
  overlayNotifCustomY = null;
  // Save to config
  appConfig.overlay.notifPosition = overlayNotifPosition;
  appConfig.overlay.notifCustomX = null;
  appConfig.overlay.notifCustomY = null;
  saveConfig(appConfig);
  repositionToastWindow();
  return overlayNotifPosition;
});

ipcMain.handle('overlay-get-notif-position', () => {
  return {
    position: overlayNotifPosition,
    customX: overlayNotifCustomX,
    customY: overlayNotifCustomY,
  };
});

ipcMain.handle('overlay-set-notif-custom-position', (_event, x, y) => {
  overlayNotifCustomX = typeof x === 'number' ? x : null;
  overlayNotifCustomY = typeof y === 'number' ? y : null;
  // Save to config
  appConfig.overlay.notifCustomX = overlayNotifCustomX;
  appConfig.overlay.notifCustomY = overlayNotifCustomY;
  saveConfig(appConfig);
  repositionToastWindow();
  return { customX: overlayNotifCustomX, customY: overlayNotifCustomY };
});

ipcMain.handle('overlay-clear-notif-custom-position', () => {
  overlayNotifCustomX = null;
  overlayNotifCustomY = null;
  appConfig.overlay.notifCustomX = null;
  appConfig.overlay.notifCustomY = null;
  saveConfig(appConfig);
  repositionToastWindow();
  return { customX: null, customY: null };
});

// ─── Annotation Overlay IPC Handlers ─────────────────────────
ipcMain.handle('annotation-overlay:open', (_event, channelId) => {
  createAnnotationOverlay(channelId);
});
ipcMain.handle('annotation-overlay:close', () => {
  if (annotationOverlayWin && !annotationOverlayWin.isDestroyed()) {
    annotationOverlayWin.close();
  }
});
ipcMain.handle('annotation-overlay:is-active', () => {
  return !!(annotationOverlayWin && !annotationOverlayWin.isDestroyed());
});

// Set app user model ID for Windows notifications
app.setAppUserModelId('com.anonchat.desktop');

// ─── Auto-Update IPC handler ─────────────────────────────────
ipcMain.handle('install-update', () => {
  if (autoUpdater) {
    // Set isQuitting to prevent close-to-tray behavior
    isQuitting = true;
    // Close all windows first to ensure clean exit
    for (const [, win] of childWindows) {
      if (!win.isDestroyed()) win.close();
    }
    childWindows.clear();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.close();
    }
    // quitAndInstall: isSilent=true (no NSIS UI), isForceRunAfter=true (restart after install)
    autoUpdater.quitAndInstall(true, true);
  }
});

// ─── Single Instance Lock ────────────────────────────────────
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  // ─── HTTPS Certificate Error Handler ────────────────────────
  // Must be registered BEFORE any window is created (before app.whenReady).
  // Allows self-signed certificates for known/configured hosts.
  app.on('certificate-error', (event, webContents, url, error, certificate, callback) => {
    const knownHosts = ['localhost', '127.0.0.1', '192.168.'];
    try {
      const urlObj = new URL(url);
      const configUrl = buildConfig.SERVER_URL || '';
      if (configUrl && url.startsWith(configUrl.replace(/\/$/, ''))) {
        event.preventDefault();
        callback(true);
        return;
      }
      if (knownHosts.some(h => urlObj.hostname === h || urlObj.hostname.startsWith(h))) {
        event.preventDefault();
        callback(true);
        return;
      }
    } catch (e) { /* ignore parse errors */ }
    callback(false);
  });

  app.whenReady().then(async () => {
    // Create default config file if it doesn't exist
    saveDefaultConfig();

    // ─── Accept self-signed certificates for known servers ──────
    // setCertificateVerifyProc is more reliable than certificate-error
    // because it applies to ALL network requests (WebSocket, fetch, etc.)
    // in both main process and renderer webContents.
    const configHost = (() => {
      try { return new URL(buildConfig.SERVER_URL || '').hostname; } catch { return null; }
    })();
    const trustedHosts = new Set(['localhost', '127.0.0.1', ...(configHost ? [configHost] : [])]);

    session.defaultSession.setCertificateVerifyProc((request, callback) => {
      const { hostname } = request;
      if (trustedHosts.has(hostname) || hostname.startsWith('192.168.')) {
        callback(0); // Accept (no error)
      } else {
        callback(-3); // Use default verification
      }
    });
    console.log('[Electron] setCertificateVerifyProc configured for trusted hosts:', [...trustedHosts]);

    // ─── Register 'app://' protocol handler ──────────────────
    // Serves web dist files locally so the renderer does NOT depend on a web server.
    // SPA fallback: any non-file path returns index.html (history-mode routing).
    if (webDistExists) {
      console.log('[Electron] Web dist found at:', _webDistPath);
    } else {
      console.warn('[Electron] Web dist NOT found at:', _webDistPath, '— will fall back to remote server');
    }

    protocol.handle('app', (request) => {
      const requestUrl = new URL(request.url);
      let filePath = decodeURIComponent(requestUrl.pathname);

      // Remove leading slash on Windows (app:///C:/... → C:/...)
      if (filePath.startsWith('/')) filePath = filePath.slice(1);

      // Default to index.html for root or empty path
      if (!filePath || filePath === '.' || filePath === './') {
        filePath = 'index.html';
      }

      const absolutePath = path.join(_webDistPath, filePath);

      // If the file exists, serve it
      if (fs.existsSync(absolutePath) && fs.statSync(absolutePath).isFile()) {
        return net.fetch(`file://${absolutePath}`);
      }

      // SPA fallback: return index.html for any route that doesn't match a file
      const indexPath = path.join(_webDistPath, 'index.html');
      return net.fetch(`file://${indexPath}`);
    });
    // ─── End Protocol Handler ────────────────────────────────

    // ─── Process crash handlers ────────────────────────────────
    process.on('uncaughtException', (error) => {
      console.error('[Main] Uncaught Exception:', error);
    });

    process.on('unhandledRejection', (reason) => {
      console.error('[Main] Unhandled Rejection:', reason);
    });

    // ─── Auto-Updater Setup ─────────────────────────────────────
    if (autoUpdater) {
      // Force auto-updater to work in dev mode (when app.isPackaged is false)
      // This allows testing updates from the home server without building a full package
      if (isDev) {
        autoUpdater.forceDevUpdateConfig = true;
        console.log('[AutoUpdater] Dev mode detected — forceDevUpdateConfig enabled');
      }

      autoUpdater.autoDownload = true;
      autoUpdater.autoInstallOnAppQuit = true;

      // Programmatically set the feed URL to ensure it works in dev mode
      // (package.json publish config may not be picked up when running unpackaged)
      autoUpdater.setFeedURL({
        provider: 'generic',
        url: 'http://YOUR_PUBLIC_IP:3009/anonChat/',
      });

      // Debug logging: show auto-updater configuration at startup
      console.log('[AutoUpdater] Configuration:');
      console.log('[AutoUpdater]   Current app version:', app.getVersion());
      console.log('[AutoUpdater]   isDev:', isDev);
      console.log('[AutoUpdater]   forceDevUpdateConfig:', autoUpdater.forceDevUpdateConfig);
      console.log('[AutoUpdater]   autoDownload:', autoUpdater.autoDownload);
      console.log('[AutoUpdater]   autoInstallOnAppQuit:', autoUpdater.autoInstallOnAppQuit);
      console.log('[AutoUpdater]   Feed URL: http://YOUR_PUBLIC_IP:3009/anonChat/');

      autoUpdater.on('checking-for-update', () => {
        console.log('[AutoUpdater] Checking for update...');
      });

      autoUpdater.on('update-available', (info) => {
        console.log('[AutoUpdater] Update available:', info.version);
        const allWindows = BrowserWindow.getAllWindows();
        for (const win of allWindows) {
          if (!win.isDestroyed()) {
            win.webContents.send('update-available', {
              version: info.version,
              releaseDate: info.releaseDate,
            });
          }
        }
      });

      autoUpdater.on('update-not-available', (info) => {
        console.log('[AutoUpdater] No update available. Latest version:', info.version);
      });

      autoUpdater.on('download-progress', (progress) => {
        console.log(`[AutoUpdater] Download progress: ${progress.percent.toFixed(1)}% (${progress.transferred}/${progress.total})`);
        const allWindows = BrowserWindow.getAllWindows();
        for (const win of allWindows) {
          if (!win.isDestroyed()) {
            win.webContents.send('download-progress', {
              percent: progress.percent,
              bytesPerSecond: progress.bytesPerSecond,
              transferred: progress.transferred,
              total: progress.total,
            });
          }
        }
      });

      autoUpdater.on('update-downloaded', (info) => {
        console.log('[AutoUpdater] Update downloaded:', info.version);
        const allWindows = BrowserWindow.getAllWindows();
        for (const win of allWindows) {
          if (!win.isDestroyed()) {
            win.webContents.send('update-downloaded', {
              version: info.version,
              releaseDate: info.releaseDate,
            });
          }
        }
      });

      autoUpdater.on('error', (err) => {
        // Connection refused is expected when update server is not running (dev)
        if (err.message && err.message.includes('ERR_CONNECTION_REFUSED')) {
          console.warn('[AutoUpdater] Update server unreachable — skipping update check');
        } else {
          console.error('[AutoUpdater] Error:', err.message);
        }
      });

      // Check for updates after a short delay to avoid slowing down startup
      setTimeout(() => {
        console.log('[AutoUpdater] Initiating update check...');
        autoUpdater.checkForUpdates().catch((err) => {
          console.warn('[AutoUpdater] Check failed:', err.message);
        });
      }, 3000);
    } else {
      console.warn('[AutoUpdater] electron-updater not available — auto-updates disabled');
    }

    // Allow all permission requests (media, geolocation, notifications, etc.)
    // NOTE: `session` is already imported at the top of this file (line 1).

    // Permission check handler: called to check if a permission is already granted
    session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
      // Allow all permissions: media (microphone/camera), geolocation, notifications, etc.
      return true;
    });

    // Permission request handler: called when a permission is actually requested
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
      // Allow all permissions including media (audio/video), geolocation, etc.
      callback(true);
    });

    // ─── Screen Share Source Picker ─────────────────────────────
    // When getDisplayMedia() is called, we show a custom picker in the renderer
    // instead of auto-selecting the first source.
    const { desktopCapturer } = require('electron');

    // Pending screen source selection — resolved by renderer via IPC
    let pendingScreenCallback = null;
    let pendingScreenSources = null;

    // IPC: Get available screen/window sources (with thumbnails)
    ipcMain.handle('get-screen-sources', async () => {
      try {
        const sources = await desktopCapturer.getSources({
          types: ['screen', 'window'],
          thumbnailSize: { width: 320, height: 180 },
        });
        pendingScreenSources = sources;
        return sources.map((s) => ({
          id: s.id,
          name: s.name,
          thumbnailDataUrl: s.thumbnail.toDataURL(),
          appIconDataUrl: s.appIcon ? s.appIcon.toDataURL() : null,
          isScreen: s.id.startsWith('screen:'),
        }));
      } catch (err) {
        console.error('[ScreenShare] Failed to get sources:', err);
        return [];
      }
    });

    // IPC: Renderer selected a source
    ipcMain.handle('select-screen-source', (_event, sourceId) => {
      if (pendingScreenCallback && pendingScreenSources) {
        const source = pendingScreenSources.find((s) => s.id === sourceId);
        if (source) {
          pendingScreenCallback({ video: source, audio: 'loopback' });
        } else {
          pendingScreenCallback({});
        }
        pendingScreenCallback = null;
        pendingScreenSources = null;
        return true;
      }
      return false;
    });

    // IPC: Renderer cancelled source selection
    ipcMain.handle('cancel-screen-source', () => {
      if (pendingScreenCallback) {
        pendingScreenCallback({});
        pendingScreenCallback = null;
        pendingScreenSources = null;
      }
    });

    // Display media handler: wait for renderer to pick a source
    session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
      try {
        // Store callback — renderer will resolve it via select-screen-source
        pendingScreenCallback = callback;
        // Try to find requesting window; fromWebContents can throw for child windows
        let win = null;
        try {
          win = BrowserWindow.fromWebContents(request.webContents);
        } catch (e) {
          console.warn('[ScreenShare] fromWebContents failed, using mainWindow fallback');
        }
        // Always send to mainWindow where ScreenSourcePicker lives
        const targetWin = (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : win;
        if (targetWin && !targetWin.isDestroyed()) {
          targetWin.webContents.send('screen-sources-request');
        }
      } catch (err) {
        console.error('[ScreenShare] Failed in display media handler:', err);
        callback({});
      }
    });

    // ─── Audio Device Enumeration IPC ─────────────────────────────
    // Fallback for when the renderer can't access navigator.mediaDevices
    // (e.g., non-secure HTTP origin). Uses a hidden file:// window which
    // is always a Secure Context, guaranteeing mediaDevices availability.
    let audioDeviceWindow = null;
    const audioHelperPath = path.join(__dirname, 'audio-helper.html');

    async function getOrCreateAudioWindow() {
      if (audioDeviceWindow && !audioDeviceWindow.isDestroyed()) {
        return audioDeviceWindow;
      }
      audioDeviceWindow = new BrowserWindow({
        show: false,
        width: 1,
        height: 1,
        webPreferences: { nodeIntegration: false, contextIsolation: true },
      });
      // file:// URL is always Secure Context → navigator.mediaDevices is available
      await audioDeviceWindow.loadFile(audioHelperPath);
      return audioDeviceWindow;
    }

    const ENUMERATE_JS = `
      (async () => {
        if (!navigator.mediaDevices) return { error: 'mediaDevices unavailable' };
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach(t => t.stop());
        } catch (e) {
          // Permission denied or no mic - still try to enumerate
        }
        const devices = await navigator.mediaDevices.enumerateDevices();
        return devices
          .filter(d => (d.kind === 'audioinput' || d.kind === 'audiooutput') && d.deviceId !== '')
          .map(d => ({ deviceId: d.deviceId, kind: d.kind, label: d.label, groupId: d.groupId }));
      })()
    `;

    ipcMain.handle('get-audio-devices', async () => {
      try {
        // First try from the main window (works when Chromium flag is applied correctly)
        if (mainWindow && !mainWindow.isDestroyed()) {
          const result = await mainWindow.webContents.executeJavaScript(`
            (async () => {
              if (!navigator.mediaDevices) return null;
              try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                stream.getTracks().forEach(t => t.stop());
              } catch {}
              const devices = await navigator.mediaDevices.enumerateDevices();
              return devices
                .filter(d => (d.kind === 'audioinput' || d.kind === 'audiooutput') && d.deviceId !== '')
                .map(d => ({ deviceId: d.deviceId, kind: d.kind, label: d.label, groupId: d.groupId }));
            })()
          `);
          if (result && result.length > 0) {
            console.log('[AudioDevices] Enumerated from main window:', result.length, 'devices');
            return { success: true, devices: result };
          }
        }

        // Fallback: use hidden file:// window (always Secure Context)
        console.log('[AudioDevices] Main window mediaDevices unavailable, using file:// fallback');
        const win = await getOrCreateAudioWindow();
        const devices = await win.webContents.executeJavaScript(ENUMERATE_JS);
        if (devices && !devices.error) {
          console.log('[AudioDevices] Enumerated from file:// window:', devices.length, 'devices');
          return { success: true, devices };
        }

        console.warn('[AudioDevices] Both main window and file:// fallback failed');
        return { success: false, devices: [], error: devices?.error || 'Failed to enumerate' };
      } catch (err) {
        console.error('[AudioDevices] IPC error:', err.message);
        return { success: false, devices: [], error: err.message };
      }
    });

    ipcMain.handle('request-mic-permission', async () => {
      try {
        // Try main window first
        if (mainWindow && !mainWindow.isDestroyed()) {
          const result = await mainWindow.webContents.executeJavaScript(`
            (async () => {
              if (!navigator.mediaDevices) return null;
              try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                stream.getTracks().forEach(t => t.stop());
                return { granted: true };
              } catch (e) {
                return { granted: false, reason: e.message };
              }
            })()
          `);
          if (result) return result;
        }
        // Fallback: hidden file:// window
        const win = await getOrCreateAudioWindow();
        const result = await win.webContents.executeJavaScript(`
          (async () => {
            if (!navigator.mediaDevices) return { granted: false, reason: 'mediaDevices unavailable' };
            try {
              const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
              stream.getTracks().forEach(t => t.stop());
              return { granted: true };
            } catch (e) {
              return { granted: false, reason: e.message };
            }
          })()
        `);
        return result;
      } catch (err) {
        return { granted: false, reason: err.message };
      }
    });
    // ─── End Audio Device IPC ─────────────────────────────────────

    // Attach in-app PTT detection to every BrowserWindow (before-input-event)
    app.on('browser-window-created', (_event, win) => {
      attachPttToWindow(win);
    });

    createWindow();
    createTray();
    registerOverlayShortcuts();
    registerPttShortcut();
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    stopUiohook();
  });

  // Theme sync: broadcast theme changes to all windows (including overlay toast)
  ipcMain.on('theme-changed', (_event, theme) => {
    currentTheme = theme;
    const allWindows = BrowserWindow.getAllWindows();
    for (const win of allWindows) {
      if (!win.isDestroyed()) {
        win.webContents.send('theme-update', theme);
      }
    }
  });

  // Data sync: broadcast data changes to all windows
  ipcMain.on('broadcast-data-update', (_event, payload) => {
    const allWindows = BrowserWindow.getAllWindows();
    for (const win of allWindows) {
      if (!win.isDestroyed()) {
        win.webContents.send('data-update', payload);
      }
    }
  });

  ipcMain.on('show-notification', (_event, data) => {
    showCustomNotification(data);
  });

  ipcMain.on('notification-clicked', (event) => {
    let win = null;
    try {
      win = BrowserWindow.fromWebContents(event.sender);
    } catch (_e) {
      // event.sender may already be destroyed
      return;
    }
    if (!win) return;

    const data = notificationDataMap.get(win);
    if (data?.roomId) {
      const roomRoute = `/room/${data.roomId}`;

      // Check if room is already open in a child window
      let existingChild = null;
      for (const [route, childWin] of childWindows) {
        if (route.startsWith(roomRoute) && !childWin.isDestroyed()) {
          existingChild = childWin;
          break;
        }
      }

      if (existingChild && !existingChild.isDestroyed()) {
        // Focus existing child window
        existingChild.show();
        existingChild.focus();
      } else {
        // Open new child window for the room
        createChildWindow(`${roomRoute}?child=1`, {
          width: 440,
          height: 600,
          minWidth: 360,
          minHeight: 400,
          title: data.roomTitle || 'Chat',
        });
      }

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.flashFrame(false);
      }
    }
    if (!win.isDestroyed()) {
      try { win.close(); } catch (_e) { /* already closing */ }
    }
  });

  ipcMain.on('notification-close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) fadeOutAndClose(win);
  });

  app.on('window-all-closed', () => {
    // Don't quit - keep running in system tray (KakaoTalk behavior)
    // App only quits via tray context menu "종료" or isQuitting flag
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('activate', () => {
    showOrCreateMainWindow();
  });
}
