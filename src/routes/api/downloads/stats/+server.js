import { json } from '@sveltejs/kit';
import { getMongoDb, withMongoTimeout } from '$lib/server/mongodb.js';

const DEFAULT_REPO = 'Materioa/core';
const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedGhCounts = null;
let lastGhFetchTime = 0;

async function fetchGitHubDownloadCounts(fetchFn, env) {
	const now = Date.now();
	if (cachedGhCounts && (now - lastGhFetchTime < CACHE_TTL_MS)) {
		return cachedGhCounts;
	}

	const repo = env.GITHUB_REPOSITORY || DEFAULT_REPO;
	const headers = {
		'Accept': 'application/vnd.github.v3+json',
		'User-Agent': 'Materio-Download-Stats/1.0'
	};
	if (env.GITHUB_TOKEN) {
		headers['Authorization'] = `token ${env.GITHUB_TOKEN}`;
	}

	let desktop = 0;
	let android = 0;

	try {
		const res = await fetchFn(
			`https://api.github.com/repos/${repo}/releases?per_page=100`,
			{ headers }
		);
		if (res.ok) {
			const releases = await res.json();
			if (Array.isArray(releases)) {
				for (const release of releases) {
					if (release?.draft) continue;
					const assets = Array.isArray(release?.assets) ? release.assets : [];
					for (const asset of assets) {
						const name = (asset?.name || '').toLowerCase();
						const count = Number(asset?.download_count) || 0;
						if (!count) continue;
						if (name.endsWith('.exe') || name.endsWith('.msi')) {
							desktop += count;
						} else if (name.endsWith('.apk') && !name.includes('debug')) {
							android += count;
						}
					}
				}
			}
			cachedGhCounts = { desktop, android };
			lastGhFetchTime = now;
			return cachedGhCounts;
		}
	} catch (err) {
		console.warn('[downloads/stats] GitHub fetch failed:', err);
	}

	return cachedGhCounts || { desktop: 0, android: 0 };
}

async function getExtensionDownloadCount() {
	try {
		const db = await getMongoDb();
		const col = db.collection('download_stats');
		const doc = await withMongoTimeout(
			col.findOne({ _id: 'classpack' }),
			4000,
			'read classpack download count'
		);
		return Number(doc?.count) || 0;
	} catch (err) {
		console.warn('[downloads/stats] MongoDB read failed:', err?.message || err);
		return 0;
	}
}

export async function GET({ fetch, platform }) {
	const env = platform?.env || (typeof process !== 'undefined' ? process?.env : {}) || {};

	const [gh, extension] = await Promise.all([
		fetchGitHubDownloadCounts(fetch, env),
		getExtensionDownloadCount()
	]);

	return json(
		{
			desktop: gh.desktop,
			android: gh.android,
			extension
		},
		{
			headers: {
				'Cache-Control': 'public, max-age=60, s-maxage=120'
			}
		}
	);
}

export async function POST({ request }) {
	try {
		const body = await request.json().catch(() => ({}));
		if (body?.product !== 'extension') {
			return json({ ok: false, error: 'Unsupported product' }, { status: 400 });
		}

		const db = await getMongoDb();
		const col = db.collection('download_stats');
		const res = await withMongoTimeout(
			col.findOneAndUpdate(
				{ _id: 'classpack' },
				{
					$inc: { count: 1 },
					$set: { updatedAt: new Date() },
					$setOnInsert: { createdAt: new Date() }
				},
				{ upsert: true, returnDocument: 'after' }
			),
			4000,
			'increment classpack download count'
		);

		const count = Number(res?.count ?? res?.value?.count) || 1;
		return json({ ok: true, extension: count });
	} catch (err) {
		console.warn('[downloads/stats] MongoDB increment failed:', err?.message || err);
		return json({ ok: false }, { status: 500 });
	}
}
