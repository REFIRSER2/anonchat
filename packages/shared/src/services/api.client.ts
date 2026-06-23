import axios, { type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';

let _overrideBaseUrl: string | null = null;

/** Override the API base URL at runtime (used by mobile app). Also sets socket URL. */
export function configureApiUrl(url: string): void {
  _overrideBaseUrl = url;
  apiClient.defaults.baseURL = url;
}

/** Get the configured base URL (used by socket client) */
export function getConfiguredBaseUrl(): string {
  return _overrideBaseUrl || getBaseUrl();
}

// Vite replaces `process.env.VITE_API_URL` at build time with a string literal.
// Extract it at module level so the replacement works even when `process` is
// undefined in the browser (the typeof-process guard used to block this).
let _viteApiUrl = '';
try { _viteApiUrl = process.env.VITE_API_URL || ''; } catch { /* browser: process undefined */ }

function stripTrailingSlash(url: string): string {
  return url.endsWith('/') ? url.slice(0, -1) : url;
}

// Cache for dynamically resolved API URL (from Electron IPC)
let _resolvedApiUrl: string | null = null;
let _apiUrlPromise: Promise<string> | null = null;

function getBaseUrl(): string {
  let url: string;
  let source: string;

  // 1. Runtime injected URL (highest priority — Express server injects this)
  if (typeof window !== 'undefined' && (window as any).__ENV__?.API_URL) {
    url = stripTrailingSlash((window as any).__ENV__.API_URL);
    source = '__ENV__.API_URL';
  }
  // 2. Use current origin (browser & Electron dev: works with Vite proxy in dev + direct in production)
  //    Skip for non-HTTP origins (file://, app://) where origin can't serve API requests.
  else if (typeof window !== 'undefined' && window.location?.origin
      && window.location.origin.startsWith('http')) {
    url = window.location.origin;
    source = 'window.location.origin';
  }
  // 3. Dynamically resolved API URL (from Electron IPC for app:// local rendering)
  else if (_resolvedApiUrl) {
    url = _resolvedApiUrl;
    source = 'initApiUrl (IPC)';
  }
  // 4. Electron preload-provided URL (for app:// or file:// contexts — local rendering mode)
  else if (typeof window !== 'undefined' && (window as any).electronAPI?.apiUrl) {
    url = stripTrailingSlash((window as any).electronAPI.apiUrl);
    source = 'electronAPI.apiUrl (preload)';
  }
  // 5. Build-time env var (fallback for non-browser / Electron file:// contexts)
  else if (_viteApiUrl) {
    url = stripTrailingSlash(_viteApiUrl);
    source = 'VITE_API_URL';
  }
  else {
    url = 'http://localhost:3001';
    source = 'default fallback';
  }

  console.log(`[API] Base URL: ${url} (source: ${source})`);
  return url;
}

/**
 * Initialize the API URL for Electron local rendering mode (app:// protocol).
 * Calls electronAPI.getApiUrl() IPC to fetch the server URL from main process.
 * No-op when the page is served over HTTP(S) (web / Electron dev via Vite).
 */
export async function initApiUrl(): Promise<void> {
  if (_resolvedApiUrl || _overrideBaseUrl) return;
  if (typeof window === 'undefined') return;

  // On HTTP(S) origins, API calls already work via same-origin or Vite proxy.
  // Dynamic resolution is only needed for custom protocols (app://, file://).
  if (window.location?.origin?.startsWith('http')) return;

  const eApi = (window as any).electronAPI;
  if (!eApi?.getApiUrl) return;

  // Already have a static value? Use it.
  if (eApi.apiUrl) {
    _resolvedApiUrl = stripTrailingSlash(eApi.apiUrl);
    apiClient.defaults.baseURL = _resolvedApiUrl;
    return;
  }

  // Fetch dynamically from main process
  if (!_apiUrlPromise) {
    _apiUrlPromise = eApi.getApiUrl().then((url: string) => {
      if (url) {
        _resolvedApiUrl = stripTrailingSlash(url);
        apiClient.defaults.baseURL = _resolvedApiUrl;
        console.log('[API] Resolved API URL from Electron:', _resolvedApiUrl);
      }
      return _resolvedApiUrl || 'http://localhost:3001';
    });
  }
  await _apiUrlPromise;
}

const TOKEN_KEYS = {
  access: 'anonchat_access_token',
  refresh: 'anonchat_refresh_token',
} as const;

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

let accessToken: string | null = getStorage()?.getItem(TOKEN_KEYS.access) ?? null;
let refreshToken: string | null = getStorage()?.getItem(TOKEN_KEYS.refresh) ?? null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
  const storage = getStorage();
  if (storage) {
    if (token) {
      storage.setItem(TOKEN_KEYS.access, token);
    } else {
      storage.removeItem(TOKEN_KEYS.access);
    }
  }
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setRefreshToken(token: string | null): void {
  refreshToken = token;
  const storage = getStorage();
  if (storage) {
    if (token) {
      storage.setItem(TOKEN_KEYS.refresh, token);
    } else {
      storage.removeItem(TOKEN_KEYS.refresh);
    }
  }
}

export function getRefreshToken(): string | null {
  return refreshToken;
}

export function clearTokens(): void {
  setAccessToken(null);
  setRefreshToken(null);
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: getBaseUrl(),
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (
      error.response?.status === 401 &&
      error.response?.data?.error?.code === 'SESSION_EXPIRED' &&
      !originalRequest._retry
    ) {
      originalRequest._retry = true;

      try {
        const newToken = await refreshAccessToken();

        if (newToken) {
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          return apiClient(originalRequest);
        }
      } catch {
        // refreshAccessToken already handles clearTokens + event dispatch
      }
    }

    // Dispatch a global event when user is fully banned (403 USER_BANNED)
    if (
      error.response?.status === 403 &&
      error.response?.data?.error?.code === 'USER_BANNED'
    ) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('anonchat:full-ban', {
          detail: {
            message: error.response.data.error.message,
          },
        }));
      }
    }

    return Promise.reject(error);
  },
);

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = _doRefresh();
  const result = await refreshPromise;
  refreshPromise = null;
  return result;
}

async function _doRefresh(): Promise<string | null> {
  try {
    if (!refreshToken) return null;

    const response = await axios.post(`${getBaseUrl()}/api/auth/refresh`, {
      refreshToken,
    });

    if (response.data.success) {
      const newRefresh = response.data.data.tokens.refreshToken;
      const newAccess = response.data.data.tokens.accessToken;
      setRefreshToken(newRefresh);
      setAccessToken(newAccess);
      return newAccess;
    }
    return null;
  } catch {
    clearTokens();
    // Notify listeners that the session is permanently expired
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('anonchat:session-expired'));
    }
    return null;
  }
}
