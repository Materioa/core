import { json } from '@sveltejs/kit';

export const prerender = false;

const DSPACE_BASE_URL = 'https://ir.paruluniversity.ac.in';
const DSPACE_CONTEXT = '/xmlui';

async function getDspace() {
	if (typeof process !== 'undefined' && process.env) {
		process.env.DSPACE_BASE_URL = process.env.DSPACE_BASE_URL || DSPACE_BASE_URL;
		process.env.DSPACE_CONTEXT = process.env.DSPACE_CONTEXT || DSPACE_CONTEXT;
		process.env.DSPACE_TLS_VERIFY = process.env.DSPACE_TLS_VERIFY || '0';
	}
	const mod = await import('dspace-cli');
	const dspace = mod.default || mod;
	dspace.config.baseUrl = DSPACE_BASE_URL;
	dspace.config.contextPath = dspace.normalizeContext(DSPACE_CONTEXT);
	dspace.config.verifyTls = false;
	return dspace;
}

export async function GET({ url }) {
	const q = (url.searchParams.get('q') || '').trim();
	const size = Math.min(25, Math.max(1, Number(url.searchParams.get('size') || 12)));

	if (!q) {
		return json({ items: [], total: 0, query: '', source: 'dspace-cli' });
	}

	try {
		const dspace = await getDspace();
		const res = await dspace.search({
			q,
			size,
			hasFile: true
		});

		const items = (res.items || []).map((item) => {
			const handle = item.handle || dspace.extractHandle(item.url || '');
			const pdfProxyUrl = handle ? `/api/ir-pdf?handle=${encodeURIComponent(handle)}` : null;
			const downloadUrl = handle ? `/api/ir-pdf?handle=${encodeURIComponent(handle)}&download=1` : null;
			return {
				handle,
				title: item.title || 'Untitled Document',
				authors: item.authors || [],
				date: item.date || null,
				abstract: item.abstract || '',
				url: item.url || null,
				pdfUrl: pdfProxyUrl,
				downloadUrl,
				source: 'dspace-cli'
			};
		}).filter((it) => Boolean(it.handle && it.pdfUrl));

		return json(
			{
				items,
				total: res.total ?? items.length,
				query: q,
				source: 'dspace-cli'
			},
			{
				headers: {
					'Cache-Control': 'public, max-age=120'
				}
			}
		);
	} catch (err) {
		return json(
			{
				items: [],
				total: 0,
				query: q,
				source: 'dspace-cli',
				error: err?.message || 'Failed to query Parul IR'
			},
			{ status: 502 }
		);
	}
}
