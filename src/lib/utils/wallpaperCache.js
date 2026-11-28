import { browser } from '$app/environment';
import { isTauri, isNative, toApiUrl } from '$lib/config/api.js';

const WALLPAPER_CACHE_NAME = 'materio-wallpapers-v1';
const CATALOGUE_CHECK_INTERVAL_MS = 15 * 60 * 1000;
const memoryObjectUrls = new Map();

function hashKey(url) {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i++) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `wp_${(hash >>> 0).toString(36)}_${url.length}`;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function guessMimeType(url) {
  const clean = String(url).split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.avif')) return 'image/avif';
  return 'image/webp';
}

function localOrApiUrl(path) {
  return isNative ? toApiUrl(path) : path;
}

function base64ToBlobUrl(base64, mime) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mime || 'image/webp' }));
}

/**
 * Resolves a wallpaper image URL to a locally cached URL (Tauri app_data_dir/wallpapers
 * on desktop, Cache API on web/mobile), downloading it in the background on cache miss.
 */
export async function resolveCachedWallpaperUrl(imageUrl) {
  if (!browser || !imageUrl) return imageUrl || '';
  if (imageUrl.startsWith('data:') || imageUrl.startsWith('blob:')) return imageUrl;
  if (memoryObjectUrls.has(imageUrl)) return memoryObjectUrls.get(imageUrl);

  const key = hashKey(imageUrl);
  const mime = guessMimeType(imageUrl);

  if (isTauri && window.__TAURI__?.core?.invoke) {
    try {
      const cachedB64 = await window.__TAURI__.core.invoke('read_cached_wallpaper', { key });
      if (cachedB64) {
        const blobUrl = base64ToBlobUrl(cachedB64, mime);
        memoryObjectUrls.set(imageUrl, blobUrl);
        return blobUrl;
      }
    } catch {}

    try {
      const res = await fetch(imageUrl);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        const b64 = arrayBufferToBase64(buf);
        window.__TAURI__.core.invoke('save_cached_wallpaper', { key, dataBase64: b64 }).catch(() => {});
        const blobUrl = URL.createObjectURL(new Blob([buf], { type: mime }));
        memoryObjectUrls.set(imageUrl, blobUrl);
        return blobUrl;
      }
    } catch {}
    return imageUrl;
  }

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(WALLPAPER_CACHE_NAME);
      const cachedRes = await cache.match(imageUrl);
      if (cachedRes) {
        const blob = await cachedRes.blob();
        const objUrl = URL.createObjectURL(blob);
        memoryObjectUrls.set(imageUrl, objUrl);
        return objUrl;
      }
      const netRes = await fetch(imageUrl, { mode: 'cors' });
      if (netRes.ok) {
        await cache.put(imageUrl, netRes.clone());
        const blob = await netRes.blob();
        const objUrl = URL.createObjectURL(blob);
        memoryObjectUrls.set(imageUrl, objUrl);
        return objUrl;
      }
    } catch {}
  }

  return imageUrl;
}

/**
 * Periodically checks the server's lightweight Redis-backed wallpaper meta endpoint
 * and only downloads the full catalogue + images when the version changes.
 */
export async function syncWallpaperCatalogue({ force = false } = {}) {
  if (!browser) return null;

  const lastCheck = parseInt(localStorage.getItem('materio_wallpapers_last_check') || '0', 10);
  const existingRaw = localStorage.getItem('materio_collection_wallpapers');
  const currentVersion = localStorage.getItem('materio_wallpapers_version') || '';

  if (!force && existingRaw && lastCheck && Date.now() - lastCheck < CATALOGUE_CHECK_INTERVAL_MS) {
    try {
      return JSON.parse(existingRaw);
    } catch {}
  }

  try {
    if (!force && existingRaw && currentVersion) {
      const metaRes = await fetch(localOrApiUrl('/api/v2/wallpapers?meta=1'));
      if (metaRes.ok) {
        const meta = await metaRes.json();
        localStorage.setItem('materio_wallpapers_last_check', String(Date.now()));
        if (meta?.version && meta.version === currentVersion) {
          return JSON.parse(existingRaw);
        }
      }
    }

    const url = currentVersion
      ? `/api/v2/wallpapers?version=${encodeURIComponent(currentVersion)}`
      : '/api/v2/wallpapers';
    const res = await fetch(localOrApiUrl(url));
    if (!res.ok) return existingRaw ? JSON.parse(existingRaw) : null;

    const data = await res.json();
    localStorage.setItem('materio_wallpapers_last_check', String(Date.now()));

    if (data?.unchanged && existingRaw) {
      return JSON.parse(existingRaw);
    }

    if (data?.success && Array.isArray(data.wallpapers)) {
      localStorage.setItem('materio_collection_wallpapers', JSON.stringify(data.wallpapers));
      if (data.version) {
        localStorage.setItem('materio_wallpapers_version', data.version);
      }
      // In native apps, eagerly download wallpaper assets to the local appdata folder
      if (isNative) {
        prewarmWallpapers(data.wallpapers);
      }
      window.dispatchEvent(new CustomEvent('materioCollectionWallpapersUpdated', { detail: data.wallpapers }));
      return data.wallpapers;
    }
  } catch {}

  try {
    return existingRaw ? JSON.parse(existingRaw) : null;
  } catch {
    return null;
  }
}

async function prewarmWallpapers(wallpapers) {
  if (!browser || !Array.isArray(wallpapers)) return;
  const urls = new Set();
  for (const w of wallpapers) {
    if (!w) continue;
    if (w.desktopImage) urls.add(w.desktopImage);
    if (w.mobileImage) urls.add(w.mobileImage);
    if (Array.isArray(w.slots)) {
      for (const s of w.slots) {
        if (s?.image) urls.add(s.image);
      }
    }
  }
  for (const u of urls) {
    try {
      await resolveCachedWallpaperUrl(u);
    } catch {}
  }
}
