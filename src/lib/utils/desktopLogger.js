import { isTauri } from '$lib/config/api.js';

const MAX_CONSOLE_LOGS = 500;
const MAX_NETWORK_ENTRIES = 300;
const consoleLogs = [];
const networkEntries = [];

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
        consoleLogs.push({
          ts: new Date().toISOString(),
          level: level.toUpperCase(),
          message: formatArgs(args).slice(0, 4000)
        });
        if (consoleLogs.length > MAX_CONSOLE_LOGS) {
          consoleLogs.shift();
        }
      } catch {}
      return orig(...args);
    };
  }

  window.addEventListener('error', (ev) => {
    consoleLogs.push({
      ts: new Date().toISOString(),
      level: 'UNCAUGHT_ERROR',
      message: `${ev.message || 'Unknown error'} (${ev.filename || ''}:${ev.lineno || 0}:${ev.colno || 0})`
    });
    if (consoleLogs.length > MAX_CONSOLE_LOGS) consoleLogs.shift();
  });

  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev?.reason;
    const msg = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason);
    consoleLogs.push({
      ts: new Date().toISOString(),
      level: 'UNHANDLED_REJECTION',
      message: msg.slice(0, 4000)
    });
    if (consoleLogs.length > MAX_CONSOLE_LOGS) consoleLogs.shift();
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
