/**
 * Environment-aware API configuration for Web, Tauri (Desktop), and Capacitor (Mobile).
 */

export const isTauri = typeof window !== 'undefined' && Boolean(
  window.__TAURI_INTERNALS__ || 
  window.__TAURI__ || 
  window.__TAURI_METADATA__ ||
  window.location?.hostname === 'tauri.localhost' ||
  window.location?.protocol === 'tauri:'
);

export const isCapacitor = typeof window !== 'undefined' && Boolean(
  (window.Capacitor?.isNativePlatform && window.Capacitor.isNativePlatform()) ||
  (window.Capacitor?.getPlatform && window.Capacitor.getPlatform() !== 'web') ||
  window.AndroidBridge ||
  window.location?.protocol === 'capacitor:' ||
  window.location?.hostname === 'capacitor.localhost'
);

export const isAndroidApp = typeof window !== 'undefined' && Boolean(
  window.AndroidBridge ||
  (window.Capacitor?.getPlatform && window.Capacitor.getPlatform() === 'android') ||
  (isCapacitor && !isTauri) ||
  window.location?.protocol === 'capacitor:' ||
  window.location?.hostname === 'capacitor.localhost' ||
  (window.location?.hostname === 'localhost' && window.location?.protocol === 'https:' && !isTauri && /Android/i.test(navigator?.userAgent || ''))
);

export const isNative = isTauri || isCapacitor;

// Shell marker for admin-authored magic snippets (promoMagic detectPlatform)
// and any other code that must know the shell without re-sniffing bridges.
// Set once at bundle evaluation so it is available before any modal logic.
if (typeof window !== 'undefined') {
  try {
    if (isTauri) window.__materioShell = 'windows';
    else if (isCapacitor) window.__materioShell = 'android';
  } catch {}
}

// In native desktop/mobile apps, requests cannot hit local origin (tauri:// or capacitor://).
// They must point to the remote production backend API on Cloudflare.
const DEFAULT_REMOTE_API = 'https://getmaterio.app';

export const API_BASE_URL = (() => {
  if (typeof window === 'undefined') return DEFAULT_REMOTE_API;
  
  if (
    isNative || 
    window.location?.protocol === 'tauri:' || 
    window.location?.protocol === 'capacitor:' || 
    window.location?.hostname === 'tauri.localhost' ||
    window.location?.hostname === 'capacitor.localhost' ||
    (window.location?.hostname === 'localhost' && window.location?.protocol === 'https:') ||
    (window.location?.hostname === 'localhost' && !window.location?.port)
  ) {
    return import.meta.env?.VITE_MATERIO_API_URL || DEFAULT_REMOTE_API;
  }
  
  // On web, relative path uses the current domain/proxy unless explicitly overridden
  return import.meta.env?.VITE_MATERIO_API_URL || '';
})();

/**
 * Helper to build full endpoint URL depending on platform.
 * Example: toApiUrl('/api/v2/search') -> 'https://getmaterio.app/api/v2/search' in native apps
 */
export function toApiUrl(path) {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = API_BASE_URL || DEFAULT_REMOTE_API;
  return `${base}${cleanPath}`;
}

/**
 * Universal fetch wrapper that automatically routes relative API paths in native apps.
 */
export async function apiFetch(path, options = {}) {
  const url = toApiUrl(path);
  return fetch(url, options);
}

import { recordNetworkEntry } from '$lib/utils/desktopLogger.js';

/**
 * Automatically intercepts window.fetch in native environments (Tauri and Capacitor)
 * so that any relative API call (/api/..., /llm, /room, etc.) resolves to the full
 * Cloudflare backend URL with proper headers and authentication.
 */
export function installApiInterceptor() {
  if (typeof window === 'undefined') return;
  if (window.__materio_api_interceptor_installed__) return;
  window.__materio_api_interceptor_installed__ = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async function(input, init) {
    const isAppNative = isNative || Boolean(
      window.__TAURI_INTERNALS__ ||
      window.__TAURI__ ||
      window.location?.protocol === 'tauri:' ||
      window.location?.protocol === 'capacitor:' ||
      window.location?.hostname === 'tauri.localhost' ||
      window.location?.hostname === 'capacitor.localhost' ||
      (window.location?.hostname === 'localhost' && window.location?.protocol === 'https:') ||
      (window.location?.hostname === 'localhost' && !window.location?.port) ||
      window.Capacitor
    );

    if (isAppNative) {
      let rawUrl = '';
      if (typeof input === 'string') {
        rawUrl = input;
      } else if (input instanceof URL) {
        rawUrl = input.toString();
      } else if (input && typeof input === 'object' && 'url' in input) {
        rawUrl = input.url || '';
      }

      let isTargetEndpoint = false;
      let pathnameAndSearch = '';

      if (
        rawUrl.startsWith('/api/') || 
        rawUrl.startsWith('api/') ||
        rawUrl.startsWith('/llm') || 
        rawUrl.startsWith('llm') ||
        rawUrl.startsWith('/room') || 
        rawUrl.startsWith('room') ||
        rawUrl.startsWith('/share/llm') ||
        rawUrl.startsWith('share/llm')
      ) {
        isTargetEndpoint = true;
        pathnameAndSearch = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
      } else if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://') || rawUrl.startsWith('tauri:') || rawUrl.startsWith('capacitor:')) {
        try {
          const parsed = new URL(rawUrl, window.location.href);
          const host = parsed.hostname;
          if (host === 'localhost' || host === 'tauri.localhost' || host === 'capacitor.localhost' || host === '127.0.0.1') {
            const p = parsed.pathname;
            if (
              p.startsWith('/api/') ||
              p.startsWith('/llm') ||
              p.startsWith('/room') ||
              p.startsWith('/share/llm')
            ) {
              isTargetEndpoint = true;
              pathnameAndSearch = p + parsed.search;
            }
          }
        } catch {}
      }

      if (isTargetEndpoint) {
        const targetBase = API_BASE_URL || DEFAULT_REMOTE_API;
        const targetUrl = `${targetBase}${pathnameAndSearch}`;

        const newInit = { ...init };

        // In native apps, don't force 'include' credentials on cross-origin remote backend
        // to prevent CORS credential restrictions. Bearer token in header handles auth.
        if (newInit.credentials === 'include') {
          newInit.credentials = 'same-origin';
        }

        try {
          const token = localStorage.getItem('token') || localStorage.getItem('materio_auth_token');
          if (token) {
            newInit.headers = new Headers(newInit.headers || {});
            if (!newInit.headers.has('Authorization')) {
              newInit.headers.set('Authorization', `Bearer ${token}`);
            }
          }
        } catch {}

        if (typeof input === 'string' || input instanceof URL) {
          return trackedFetch(targetUrl, newInit);
        } else if (input instanceof Request) {
          return trackedFetch(new Request(targetUrl, { ...input, ...newInit }));
        }
      }
    }

    return trackedFetch(input, init);

    async function trackedFetch(fetchInput, fetchInit) {
      if (!isTauri && !window.__materioDesktopLoggerInstalled) {
        return originalFetch(fetchInput, fetchInit);
      }
      const startedAt = performance.now();
      const startedDateTime = new Date().toISOString();
      const reqUrl = typeof fetchInput === 'string' ? fetchInput : (fetchInput?.url || String(fetchInput));
      const reqMethod = fetchInit?.method || (fetchInput instanceof Request ? fetchInput.method : 'GET');
      const reqHeaders = fetchInit?.headers || (fetchInput instanceof Request ? fetchInput.headers : undefined);
      const reqBody = typeof fetchInit?.body === 'string' ? fetchInit.body : undefined;
      try {
        const res = await originalFetch(fetchInput, fetchInit);
        const durationMs = performance.now() - startedAt;
        let previewText = '';
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('json') || ct.includes('text') || !res.ok) {
          try {
            previewText = await res.clone().text();
          } catch {}
        }
        recordNetworkEntry({
          startedDateTime,
          durationMs,
          method: reqMethod,
          url: reqUrl,
          requestHeaders: reqHeaders,
          requestBody: reqBody,
          status: res.status,
          statusText: res.statusText,
          responseHeaders: res.headers,
          responseText: previewText,
          mimeType: ct
        });
        return res;
      } catch (err) {
        recordNetworkEntry({
          startedDateTime,
          durationMs: performance.now() - startedAt,
          method: reqMethod,
          url: reqUrl,
          requestHeaders: reqHeaders,
          requestBody: reqBody,
          status: 0,
          error: err?.message || String(err)
        });
        throw err;
      }
    }
  };
}

// Auto-install interceptor immediately in browser context
if (typeof window !== 'undefined') {
  installApiInterceptor();
}

export default {
  isTauri,
  isCapacitor,
  isNative,
  API_BASE_URL,
  toApiUrl,
  apiFetch,
  installApiInterceptor
};
