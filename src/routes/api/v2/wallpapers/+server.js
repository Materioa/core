import { json } from '@sveltejs/kit';
import { getMongoDb, withMongoTimeout } from '$lib/server/mongodb.js';
import { corsHeaders } from '$lib/server/cors-origins.js';
import { redisGet, redisSet } from '$lib/server/redis.js';

export const prerender = false;

const REDIS_CATALOGUE_KEY = 'wallpapers:catalogue:v1';
const REDIS_META_KEY = 'wallpapers:meta:v1';
const CACHE_TTL_SECONDS = 120;

function computeCatalogueVersion(wallpapers) {
  const sig = wallpapers
    .map((w) =>
      [
        w.id,
        w.slug,
        w.type,
        w.isDefault ? '1' : '0',
        w.desktopImage,
        w.mobileImage,
        w.updatedAt || '',
        (w.slots || []).map((s) => `${s.start}-${s.end}-${s.image}`).join(',')
      ].join(':')
    )
    .join('|');

  let hash = 2166136261;
  for (let i = 0; i < sig.length; i++) {
    hash ^= sig.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `wp-${wallpapers.length}-${(hash >>> 0).toString(36)}`;
}

export async function OPTIONS() {
  return new Response(null, { headers: corsHeaders });
}

export async function GET({ url }) {
  try {
    const isMetaOnly = url.searchParams.get('meta') === '1';
    const clientVersion = url.searchParams.get('version') || '';

    if (isMetaOnly) {
      try {
        const cachedMeta = await redisGet(REDIS_META_KEY);
        if (cachedMeta?.version) {
          return json({ success: true, ...cachedMeta }, { headers: corsHeaders });
        }
      } catch {}
    } else {
      try {
        const cached = await redisGet(REDIS_CATALOGUE_KEY);
        if (cached?.wallpapers) {
          if (clientVersion && clientVersion === cached.version) {
            return json({ success: true, unchanged: true, version: cached.version }, { headers: corsHeaders });
          }
          return json(
            { success: true, version: cached.version, wallpapers: cached.wallpapers },
            { headers: corsHeaders }
          );
        }
      } catch {}
    }

    const db = await getMongoDb();
    const wallpapers = await withMongoTimeout(
      db
        .collection('wallpapers')
        .find({})
        .sort({ isDefault: -1, createdAt: 1 })
        .toArray()
    );

    const formatted = wallpapers.map((w) => ({
      id: w._id.toString(),
      name: w.name || '',
      slug: w.slug || '',
      type: w.type || 'standard',
      isDefault: !!w.isDefault,
      desktopImage: w.desktopImage || '',
      mobileImage: w.mobileImage || w.desktopImage || '',
      slots: Array.isArray(w.slots) ? w.slots : [],
      startDate: w.startDate || null,
      endDate: w.endDate || null,
      updatedAt: w.updatedAt ? new Date(w.updatedAt).toISOString() : null
    }));

    const version = computeCatalogueVersion(formatted);
    const meta = { version, count: formatted.length, updatedAt: new Date().toISOString() };

    redisSet(REDIS_META_KEY, meta, CACHE_TTL_SECONDS).catch(() => {});
    redisSet(REDIS_CATALOGUE_KEY, { version, wallpapers: formatted }, CACHE_TTL_SECONDS).catch(() => {});

    if (isMetaOnly) {
      return json({ success: true, ...meta }, { headers: corsHeaders });
    }

    if (clientVersion && clientVersion === version) {
      return json({ success: true, unchanged: true, version }, { headers: corsHeaders });
    }

    return json({ success: true, version, wallpapers: formatted }, { headers: corsHeaders });
  } catch (err) {
    console.error('Error fetching wallpapers in exodus:', err);
    return json({ success: false, error: err.message }, { status: 500, headers: corsHeaders });
  }
}
