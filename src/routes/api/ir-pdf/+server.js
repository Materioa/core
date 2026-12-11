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
	const handle = (url.searchParams.get('handle') || '').trim();
	const isDownload = url.searchParams.get('download') === '1';

	if (!handle) {
		return new Response('Missing handle parameter', { status: 400 });
	}

	try {
		const dspace = await getDspace();
		const resolved = await dspace.resolvePdf(handle);
		if (!resolved?.url) {
			return new Response('PDF not found for this item', { status: 404 });
		}

		const upstream = await dspace.rawRequestPublic(resolved.url, { binary: true });
		if (!upstream || upstream.status >= 400 || !upstream.buffer) {
			return new Response('Failed to fetch PDF from Parul IR', { status: upstream?.status || 502 });
		}

		const safeFilename = (resolved.filename || `parul-ir-${handle.replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`)
			.replace(/["\r\n]/g, '');

		return new Response(upstream.buffer, {
			status: 200,
			headers: {
				'Content-Type': 'application/pdf',
				'Content-Disposition': `${isDownload ? 'attachment' : 'inline'}; filename="${safeFilename}"`,
				'Access-Control-Allow-Origin': '*',
				'Cache-Control': 'public, max-age=3600'
			}
		});
	} catch (err) {
		return new Response(err?.message || 'Error resolving PDF', { status: 502 });
	}
}
