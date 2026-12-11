import { get } from 'svelte/store';
import { isTauri, toApiUrl } from '$lib/config/api.js';
import { desktopUpdateStore } from '$lib/stores.js';
import * as cue from '$lib/sounds/events.js';

let activeDownloadPromise = null;

function getInvoke() {
	if (typeof window === 'undefined') return null;
	return window.__TAURI__?.core?.invoke || window.__TAURI__?.invoke || null;
}

function getListen() {
	if (typeof window === 'undefined') return null;
	return window.__TAURI__?.event?.listen || null;
}

export async function startDesktopUpdateDownload(opts = {}) {
	if (!isTauri) throw new Error('Desktop OTA download is only available on Windows.');
	if (activeDownloadPromise) return activeDownloadPromise;

	const current = get(desktopUpdateStore);
	if (current.status === 'ready') {
		return true;
	}

	const invoke = getInvoke();
	if (typeof invoke !== 'function') {
		throw new Error('Desktop updater bridge is unavailable.');
	}

	activeDownloadPromise = (async () => {
		let downloadUrl = opts.downloadUrl || current.downloadUrl || null;
		let expectedVersion = String(opts.version || current.version || '').replace(/^v/, '');

		desktopUpdateStore.update((s) => ({
			...s,
			status: 'downloading',
			progress: 0,
			error: ''
		}));

		let unlisten = null;
		try {
			if (!downloadUrl || !expectedVersion) {
				const res = await fetch(toApiUrl(`/api/releases/latest?t=${Date.now()}`));
				if (res.ok) {
					const data = await res.json();
					expectedVersion = String(data.windows?.version || data.version || '').replace(/^v/, '');
					downloadUrl = data.windows?.downloadUrl || data.windows?.standaloneUrl || null;
				}
			}

			if (!downloadUrl) {
				throw new Error('No Windows installer URL found for this release.');
			}

			if (
				expectedVersion &&
				!downloadUrl.includes(expectedVersion) &&
				!downloadUrl.includes('v' + expectedVersion)
			) {
				throw new Error(`Update download mismatch: expected ${expectedVersion}, got ${downloadUrl}`);
			}

			const listen = getListen();
			if (typeof listen === 'function') {
				try {
					unlisten = await listen('update-download-progress', (ev) => {
						const pct = Number(ev?.payload?.percent);
						if (!Number.isNaN(pct)) {
							desktopUpdateStore.update((s) => ({
								...s,
								progress: Math.max(0, Math.min(100, Math.round(pct)))
							}));
						}
					});
				} catch {}
			}

			await invoke('download_update_installer', {
				downloadUrl,
				expectedVersion
			});

			desktopUpdateStore.update((s) => ({
				...s,
				available: true,
				version: expectedVersion || s.version,
				downloadUrl,
				status: 'ready',
				progress: 100,
				error: ''
			}));
			return true;
		} catch (err) {
			const msg = String(err?.message || err || 'Download failed');
			desktopUpdateStore.update((s) => ({
				...s,
				status: 'idle',
				progress: 0,
				error: msg
			}));
			throw err;
		} finally {
			if (typeof unlisten === 'function') {
				try {
					unlisten();
				} catch {}
			}
			activeDownloadPromise = null;
		}
	})();

	return activeDownloadPromise;
}

export async function installDesktopUpdate() {
	if (!isTauri) throw new Error('Desktop OTA install is only available on Windows.');
	const invoke = getInvoke();
	if (typeof invoke !== 'function') {
		throw new Error('Desktop updater bridge is unavailable.');
	}

	desktopUpdateStore.update((s) => ({
		...s,
		status: 'installing',
		error: ''
	}));
	cue.updateInstalling();

	try {
		await invoke('run_downloaded_update_and_restart');
		cue.updateInstalled();
	} catch (err) {
		const msg = String(err?.message || err || 'Install failed');
		desktopUpdateStore.update((s) => ({
			...s,
			status: 'ready',
			error: msg
		}));
		cue.updateFailed();
		throw err;
	}
}
