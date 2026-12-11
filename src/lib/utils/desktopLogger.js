import { isTauri } from '$lib/config/api.js';

const MAX_CONSOLE_LOGS = 500;
const MAX_NETWORK_ENTRIES = 300;
const consoleLogs = [];
const networkEntries = [];

let pendingConsoleLines = [];
let consoleFlushTimer = null;
let harFlushTimer = null;
let harSessionDate = '';
let harSessionFile = '';
let harDailyEntries = [];

function getLocalDateStamp(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getTimeStampForFile(d = new Date()) {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}-${mm}-${ss}`;
}

function canInvokeTauri() {
  return typeof window !== 'undefined' && isTauri && Boolean(window.__TAURI__?.core?.invoke);
}

function flushConsoleToDisk() {
  if (consoleFlushTimer) {
    clearTimeout(consoleFlushTimer);
    consoleFlushTimer = null;
  }
  if (!canInvokeTauri() || pendingConsoleLines.length === 0) return;
  const lines = pendingConsoleLines.join('\n') + '\n';
  pendingConsoleLines = [];
  window.__TAURI__.core.invoke('append_console_logs', { lines }).catch(() => {});
}

function queueConsoleLine(ts, level, message) {
  if (!canInvokeTauri()) return;
  pendingConsoleLines.push(`[${ts}] [${level}] ${message}`);
  if (pendingConsoleLines.length >= 25) {
    flushConsoleToDisk();
    return;
  }
  if (!consoleFlushTimer) {
    consoleFlushTimer = setTimeout(flushConsoleToDisk, 300);
  }
}

function flushHarToDisk() {
  if (harFlushTimer) {
    clearTimeout(harFlushTimer);
    harFlushTimer = null;
  }
  if (!canInvokeTauri() || harDailyEntries.length === 0 || !harSessionDate || !harSessionFile) return;
  const content = JSON.stringify(
    {
      log: {
        version: '1.2',
        creator: {
          name: 'Materio Desktop Diagnostics',
          version: '2.1.200'
        },
        pages: [],
        entries: harDailyEntries
      }
    },
    null,
    2
  );
  window.__TAURI__.core
    .invoke('write_daily_har', {
      dateFolder: harSessionDate,
      fileName: harSessionFile,
      content
    })
    .catch(() => {});
}

function queueHarEntry(entry) {
  if (!canInvokeTauri()) return;
  const now = new Date();
  const today = getLocalDateStamp(now);
  if (harSessionDate !== today || !harSessionFile) {
    harSessionDate = today;
    harSessionFile = `materio-network-${getTimeStampForFile(now)}.har`;
    harDailyEntries = [];
  }
  harDailyEntries.push(entry);
  if (harDailyEntries.length > MAX_NETWORK_ENTRIES) {
    harDailyEntries.shift();
  }
  if (!harFlushTimer) {
    harFlushTimer = setTimeout(flushHarToDisk, 800);
  }
}

function formatArgs(args) {
  return args
    .map((a) => {
      if (typeof a === 'string') return a;
      if (a instanceof Error) return `${a.name}: ${a.message}${a.stack ? '\n' + a.stack : ''}`;
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(' ');
}

function sanitizeHeaders(headersLike) {
  const out = [];
  if (!headersLike) return out;
  try {
    const h = headersLike instanceof Headers ? headersLike : new Headers(headersLike);
    h.forEach((value, name) => {
      const lower = name.toLowerCase();
      const safeVal =
        lower === 'authorization' || lower === 'cookie' || lower === 'set-cookie'
          ? '[REDACTED]'
          : value;
      out.push({ name, value: safeVal });
    });
  } catch {}
  return out;
}

function parseQueryString(urlStr) {
  try {
    const u = new URL(urlStr, typeof window !== 'undefined' ? window.location.href : 'https://getmaterio.app');
    const out = [];
    u.searchParams.forEach((value, name) => out.push({ name, value }));
    return out;
  } catch {
    return [];
  }
}

export function initDesktopLogger() {
  if (typeof window === 'undefined') return;
  if (window.__materioDesktopLoggerInstalled) return;
  window.__materioDesktopLoggerInstalled = true;

  const levels = ['log', 'info', 'warn', 'error', 'debug'];
  for (const level of levels) {
    const orig = console[level]?.bind(console);
    if (!orig) continue;
    console[level] = (...args) => {
      try {
        const ts = new Date().toISOString();
        const lvl = level.toUpperCase();
        const message = formatArgs(args).slice(0, 4000);
        consoleLogs.push({ ts, level: lvl, message });
        if (consoleLogs.length > MAX_CONSOLE_LOGS) {
          consoleLogs.shift();
        }
        queueConsoleLine(ts, lvl, message);
      } catch {}
      return orig(...args);
    };
  }

  window.addEventListener('error', (ev) => {
    const ts = new Date().toISOString();
    const message = `${ev.message || 'Unknown error'} (${ev.filename || ''}:${ev.lineno || 0}:${ev.colno || 0})`;
    consoleLogs.push({ ts, level: 'UNCAUGHT_ERROR', message });
    if (consoleLogs.length > MAX_CONSOLE_LOGS) consoleLogs.shift();
    queueConsoleLine(ts, 'UNCAUGHT_ERROR', message);
  });

  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev?.reason;
    const msg = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason);
    const ts = new Date().toISOString();
    const message = msg.slice(0, 4000);
    consoleLogs.push({ ts, level: 'UNHANDLED_REJECTION', message });
    if (consoleLogs.length > MAX_CONSOLE_LOGS) consoleLogs.shift();
    queueConsoleLine(ts, 'UNHANDLED_REJECTION', message);
  });

  window.addEventListener('pagehide', () => {
    flushConsoleToDisk();
    flushHarToDisk();
  });
}

export function recordNetworkEntry({
  startedDateTime,
  durationMs,
  method,
  url,
  requestHeaders,
  requestBody,
  status,
  statusText,
  responseHeaders,
  responseText,
  mimeType,
  error
}) {
  try {
    const entry = {
      startedDateTime: startedDateTime || new Date().toISOString(),
      time: Math.max(0, Math.round(durationMs || 0)),
      request: {
        method: (method || 'GET').toUpperCase(),
        url: String(url || ''),
        httpVersion: 'HTTP/1.1',
        cookies: [],
        headers: sanitizeHeaders(requestHeaders),
        queryString: parseQueryString(url),
        headersSize: -1,
        bodySize: requestBody ? String(requestBody).length : 0,
        ...(requestBody
          ? {
              postData: {
                mimeType: 'application/json',
                text: String(requestBody).slice(0, 8000)
              }
            }
          : {})
      },
      response: {
        status: Number(status || 0),
        statusText: String(statusText || (error ? `Network Error: ${error}` : '')),
        httpVersion: 'HTTP/1.1',
        cookies: [],
        headers: sanitizeHeaders(responseHeaders),
        content: {
          size: responseText ? responseText.length : 0,
          mimeType: mimeType || 'application/json',
          text: responseText ? String(responseText).slice(0, 16000) : ''
        },
        redirectURL: '',
        headersSize: -1,
        bodySize: responseText ? responseText.length : 0
      },
      cache: {},
      timings: {
        send: 0,
        wait: Math.max(0, Math.round(durationMs || 0)),
        receive: 0
      }
    };
    networkEntries.push(entry);
    if (networkEntries.length > MAX_NETWORK_ENTRIES) {
      networkEntries.shift();
    }
    queueHarEntry(entry);
  } catch {}
}

export function getDiagnosticsStats() {
  return {
    consoleCount: consoleLogs.length,
    networkCount: networkEntries.length
  };
}

export function exportConsoleLogsText() {
  return consoleLogs.map((l) => `[${l.ts}] [${l.level}] ${l.message}`).join('\n');
}

export function exportHarJson() {
  const har = {
    log: {
      version: '1.2',
      creator: {
        name: 'Materio Desktop Diagnostics',
        version: '2.1.200'
      },
      pages: [],
      entries: [...networkEntries]
    }
  };
  return JSON.stringify(har, null, 2);
}

export function clearDiagnostics() {
  consoleLogs.length = 0;
  networkEntries.length = 0;
}

export async function openLogsFolder() {
  flushConsoleToDisk();
  flushHarToDisk();
  if (canInvokeTauri()) {
    return await window.__TAURI__.core.invoke('open_logs_folder');
  }
  throw new Error('Logs folder is only available in the desktop app.');
}

export async function saveDiagnosticsFile(kind) {
  const isHar = kind === 'har';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const defaultName = isHar ? `materio-network-${stamp}.har` : `materio-console-${stamp}.log`;
  const content = isHar ? exportHarJson() : exportConsoleLogsText();

  if (isTauri && window.__TAURI__?.core?.invoke) {
    return await window.__TAURI__.core.invoke('save_debug_file', { defaultName, content });
  }

  const blob = new Blob([content], { type: isHar ? 'application/json' : 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = defaultName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return defaultName;
}
