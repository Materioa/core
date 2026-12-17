/**
 * User-scoped localStorage helpers for Notebooks so cached notes from one
 * account never leak into another account or into logged-out sessions.
 */

export function getNotebookAuthToken() {
	if (typeof localStorage !== 'undefined') {
		const t = localStorage.getItem('token') || localStorage.getItem('materio_auth_token');
		if (t) return t;
	}
	if (typeof document !== 'undefined') {
		const match = document.cookie.match(/(?:^|;\s*)(?:materio_auth_token|token)=([^;]+)/);
		if (match) return decodeURIComponent(match[1]);
	}
	return null;
}

export function getNotebookUserKey() {
	const token = getNotebookAuthToken();
	if (!token) return 'materio_notebooks_anon';
	try {
		const parts = token.split('.');
		if (parts.length === 3) {
			const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
			const uid = payload?.id || payload?.sub;
			if (uid) return `materio_notebooks_${String(uid)}`;
		}
	} catch {}
	return 'materio_notebooks_user';
}

export function readScopedNotebooks() {
	if (typeof localStorage === 'undefined') return [];
	const key = getNotebookUserKey();
	try {
		const raw = localStorage.getItem(key);
		if (raw) {
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) return parsed;
		}
	} catch {}
	return [];
}

export function writeScopedNotebooks(list) {
	if (typeof localStorage === 'undefined') return;
	const key = getNotebookUserKey();
	try {
		localStorage.setItem(key, JSON.stringify(Array.isArray(list) ? list : []));
	} catch {}
}
