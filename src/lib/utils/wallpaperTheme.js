/**
 * Material You Wallpaper Mood Theme Engine (Multi-Swatch K-Means)
 * Extracts a 10-color palette directly from the active wallpaper image
 * using K-Means clustering, selects light/dark polarity from the image's
 * own brightness, and assigns distinct extracted swatches to backgrounds,
 * cards, text, borders, primary, and secondary accents while preserving
 * all existing element opacity and transparency.
 */

const PALETTE_CACHE_KEY = 'materio_wallpaper_palette_cache_v4';

function getPaletteCacheKey(imageUrl) {
	if (!imageUrl) return '';
	if (imageUrl.length <= 200 && !imageUrl.startsWith('data:')) return imageUrl;
	let h1 = 0x811c9dc5;
	let h2 = 0x9e3779b9;
	const step = Math.max(1, Math.floor(imageUrl.length / 512));
	for (let i = 0; i < imageUrl.length; i += step) {
		const c = imageUrl.charCodeAt(i);
		h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
		h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
	}
	return `wp:${imageUrl.length}:${h1.toString(36)}:${h2.toString(36)}`;
}

const WALLPAPER_TOKEN_KEYS = [
	'--bg',
	'--card-bg',
	'--text',
	'--border',
	'--foot',
	'--link',
	'--color-bg-body',
	'--color-bg-card',
	'--color-bg-card-alt',
	'--color-bg-white',
	'--color-bg-overlay',
	'--frame-overlay-color',
	'--color-bg-overlay-light',
	'--color-bg-input',
	'--color-border-light',
	'--color-border-medium',
	'--color-border-dark',
	'--color-text-primary',
	'--color-text-secondary',
	'--color-text-tertiary',
	'--color-text-muted',
	'--color-dark-bg-body',
	'--color-dark-bg-card',
	'--color-dark-bg-card-alt',
	'--color-dark-bg-overlay',
	'--color-dark-bg-overlay-alt',
	'--color-dark-bg-input',
	'--color-dark-border-light',
	'--color-dark-border-medium',
	'--color-dark-text-primary',
	'--color-dark-text-secondary',
	'--color-dark-text-tertiary',
	'--color-dark-text-muted',
	'--color-secondary',
	'--color-primary-hover',
	'--color-primary-dark',
	'--color-primary-light',
	'--color-primary-lighter',
	'--color-primary-border',
	'--color-primary-hover-light',
	'--color-tooltip-bg',
	'--tone1',
	'--tone2',
	'--tone3',
	'--tone4'
];

export function rgbToHex(r, g, b) {
	const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
	return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToRgb(hex) {
	const clean = String(hex || '').replace('#', '');
	if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 255, g: 132, b: 0 };
	return {
		r: parseInt(clean.slice(0, 2), 16),
		g: parseInt(clean.slice(2, 4), 16),
		b: parseInt(clean.slice(4, 6), 16)
	};
}

export function rgbToHsl(r, g, b) {
	r /= 255;
	g /= 255;
	b /= 255;
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	let h = 0;
	let s = 0;
	const l = (max + min) / 2;

	if (max !== min) {
		const d = max - min;
		s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
		switch (max) {
			case r: h = (g - b) / d + (g < b ? 6 : 0); break;
			case g: h = (b - r) / d + 2; break;
			case b: h = (r - g) / d + 4; break;
		}
		h /= 6;
	}
	return { h: h * 360, s: s * 100, l: l * 100 };
}

export function hslToHex(h, s, l) {
	h = ((h % 360) + 360) % 360;
	s = Math.max(0, Math.min(100, s)) / 100;
	l = Math.max(0, Math.min(100, l)) / 100;

	const c = (1 - Math.abs(2 * l - 1)) * s;
	const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
	const m = l - c / 2;
	let r = 0, g = 0, b = 0;

	if (h < 60) { r = c; g = x; b = 0; }
	else if (h < 120) { r = x; g = c; b = 0; }
	else if (h < 180) { r = 0; g = c; b = x; }
	else if (h < 240) { r = 0; g = x; b = c; }
	else if (h < 300) { r = x; g = 0; b = c; }
	else { r = c; g = 0; b = x; }

	return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function relativeLuminance(r, g, b) {
	const lin = [r, g, b].map((c) => {
		const v = c / 255;
		return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
	});
	return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(hexA, hexB) {
	const a = hexToRgb(hexA);
	const b = hexToRgb(hexB);
	const la = relativeLuminance(a.r, a.g, a.b);
	const lb = relativeLuminance(b.r, b.g, b.b);
	const lighter = Math.max(la, lb);
	const darker = Math.min(la, lb);
	return (lighter + 0.05) / (darker + 0.05);
}

function mixHex(hexA, hexB, t) {
	const a = hexToRgb(hexA);
	const b = hexToRgb(hexB);
	return rgbToHex(
		a.r + (b.r - a.r) * t,
		a.g + (b.g - a.g) * t,
		a.b + (b.b - a.b) * t
	);
}

function ensureContrast(fgHex, bgHex, minRatio, preferLight) {
	if (contrastRatio(fgHex, bgHex) >= minRatio) return fgHex;
	const target = preferLight ? '#ffffff' : '#0b0c0b';
	for (let step = 1; step <= 16; step++) {
		const candidate = mixHex(fgHex, target, step / 16);
		if (contrastRatio(candidate, bgHex) >= minRatio) return candidate;
	}
	return target;
}

function hueDistance(a, b) {
	const d = Math.abs(a - b) % 360;
	return d > 180 ? 360 - d : d;
}

export function getCachedWallpaperPalette(imageUrl) {
	if (typeof localStorage === 'undefined' || !imageUrl) return null;
	try {
		const raw = localStorage.getItem(PALETTE_CACHE_KEY);
		if (!raw) return null;
		const cache = JSON.parse(raw);
		return cache[getPaletteCacheKey(imageUrl)] || null;
	} catch {
		return null;
	}
}

function setCachedWallpaperPalette(imageUrl, palette) {
	if (typeof localStorage === 'undefined' || !imageUrl || !palette) return;
	try {
		const raw = localStorage.getItem(PALETTE_CACHE_KEY);
		const cache = raw ? JSON.parse(raw) : {};
		const keys = Object.keys(cache);
		if (keys.length > 20) delete cache[keys[0]];
		cache[getPaletteCacheKey(imageUrl)] = palette;
		localStorage.setItem(PALETTE_CACHE_KEY, JSON.stringify(cache));
	} catch {}
}

function loadImageElement(src, useCors) {
	return new Promise((resolve, reject) => {
		const img = new Image();
		if (useCors) img.crossOrigin = 'anonymous';
		const timer = setTimeout(() => reject(new Error('timeout')), 5000);
		img.onload = () => { clearTimeout(timer); resolve(img); };
		img.onerror = (e) => { clearTimeout(timer); reject(e); };
		img.src = src;
	});
}

/**
 * K-Means (k=10) quantization over sampled pixels to produce a rich multi-swatch palette.
 */
function extractSwatchesFromImage(img) {
	const size = 96;
	const canvas = document.createElement('canvas');
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) return null;
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = 'medium';
	ctx.drawImage(img, 0, 0, size, size);
	const data = ctx.getImageData(0, 0, size, size).data;

	const pixels = [];
	let totalLum = 0;
	let sumR = 0, sumG = 0, sumB = 0;
	for (let i = 0; i < data.length; i += 4) {
		if (data[i + 3] < 128) continue;
		const r = data[i], g = data[i + 1], b = data[i + 2];
		pixels.push([r, g, b]);
		sumR += r;
		sumG += g;
		sumB += b;
		totalLum += relativeLuminance(r, g, b);
	}
	if (pixels.length === 0) return null;

	const avgLuminance = totalLum / pixels.length;

	// Farthest-point seeding captures distinct focal accent colors even when small in area
	const K = Math.min(12, pixels.length);
	const centroids = [[sumR / pixels.length, sumG / pixels.length, sumB / pixels.length]];
	const minDistSq = new Float64Array(pixels.length).fill(Infinity);
	const stride = pixels.length > 2500 ? 2 : 1;
	for (let k = 1; k < K; k++) {
		const last = centroids[k - 1];
		let bestIdx = 0;
		let bestD = -1;
		for (let i = 0; i < pixels.length; i += stride) {
			const p = pixels[i];
			const dr = p[0] - last[0];
			const dg = p[1] - last[1];
			const db = p[2] - last[2];
			const d = dr * dr + dg * dg + db * db;
			if (d < minDistSq[i]) minDistSq[i] = d;
			if (minDistSq[i] > bestD) {
				bestD = minDistSq[i];
				bestIdx = i;
			}
		}
		centroids.push([...pixels[bestIdx]]);
	}

	const counts = new Array(K).fill(0);
	for (let iter = 0; iter < 12; iter++) {
		const sums = Array.from({ length: K }, () => [0, 0, 0]);
		counts.fill(0);

		for (let i = 0; i < pixels.length; i++) {
			const p = pixels[i];
			let bestK = 0;
			let bestDist = Infinity;
			for (let k = 0; k < K; k++) {
				const c = centroids[k];
				const dr = p[0] - c[0];
				const dg = p[1] - c[1];
				const db = p[2] - c[2];
				const dist = dr * dr + dg * dg + db * db;
				if (dist < bestDist) {
					bestDist = dist;
					bestK = k;
				}
			}
			sums[bestK][0] += p[0];
			sums[bestK][1] += p[1];
			sums[bestK][2] += p[2];
			counts[bestK]++;
		}

		for (let k = 0; k < K; k++) {
			if (counts[k] > 0) {
				centroids[k] = [
					sums[k][0] / counts[k],
					sums[k][1] / counts[k],
					sums[k][2] / counts[k]
				];
			}
		}
	}

	const swatches = centroids
		.map((c, k) => {
			const r = Math.round(c[0]);
			const g = Math.round(c[1]);
			const b = Math.round(c[2]);
			const hsl = rgbToHsl(r, g, b);
			const lum = relativeLuminance(r, g, b);
			return {
				hex: rgbToHex(r, g, b),
				r, g, b,
				hsl,
				lum,
				count: counts[k]
			};
		})
		.filter((s) => s.count > 0);

	if (swatches.length === 0) return null;

	return {
		swatches,
		avgLuminance,
		isImageLight: avgLuminance >= 0.24
	};
}

/**
 * Extract multi-swatch palette from an image URL.
 */
export async function extractWallpaperPalette(imageUrl) {
	if (typeof document === 'undefined' || !imageUrl) return null;

	const cached = getCachedWallpaperPalette(imageUrl);
	if (cached?.swatches?.length) return cached;

	try {
		const isSameOrBlob = imageUrl.startsWith('blob:') || imageUrl.startsWith('data:') || imageUrl.startsWith('/');
		const img = await loadImageElement(imageUrl, !isSameOrBlob);
		const palette = extractSwatchesFromImage(img);
		if (palette) {
			setCachedWallpaperPalette(imageUrl, palette);
			return palette;
		}
	} catch {}

	try {
		const res = await fetch(imageUrl, { mode: 'cors' });
		if (res.ok) {
			const blob = await res.blob();
			const objUrl = URL.createObjectURL(blob);
			try {
				const img = await loadImageElement(objUrl, false);
				const palette = extractSwatchesFromImage(img);
				if (palette) {
					setCachedWallpaperPalette(imageUrl, palette);
					return palette;
				}
			} finally {
				URL.revokeObjectURL(objUrl);
			}
		}
	} catch {}

	return null;
}

/**
 * Tune an accent color to hit the dual-contrast sweet spot:
 * readable with white (#ffffff) button text AND visible against the card surface.
 */
function tuneDualContrastAccent(hex, bgCardHex, isDark) {
	const { r, g, b } = hexToRgb(hex);
	const hsl = rgbToHsl(r, g, b);
	const sat = hsl.s < 14 ? hsl.s : Math.max(36, Math.min(82, hsl.s));

	let bestHex = hslToHex(hsl.h, sat, isDark ? 45 : 42);
	let bestScore = -Infinity;

	for (let l = 28; l <= 62; l += 2) {
		const candidate = hslToHex(hsl.h, sat, l);
		const onWhite = contrastRatio('#ffffff', candidate);
		const onCard = contrastRatio(candidate, bgCardHex);
		const minSide = Math.min(onWhite, onCard);
		// Prefer candidates where both white button text and card contrast are strong
		const score = minSide * 2 + (onWhite >= 4.2 ? 3 : 0) + (onCard >= 3.0 ? 2 : 0);
		if (score > bestScore) {
			bestScore = score;
			bestHex = candidate;
		}
	}
	return bestHex;
}

/**
 * Map the extracted multi-swatch palette onto the app's CSS variables
 * using the 60-30-10 color theory rule and dual-surface contrast tuning.
 */
export function generateMaterialYouTokens(palette, options = {}) {
	const swatches = palette?.swatches || [];
	if (swatches.length === 0) return null;

	const isLight = typeof options.forceDark === 'boolean'
		? !options.forceDark
		: Boolean(palette.isImageLight);
	const byLumDesc = [...swatches].sort((a, b) => b.lum - a.lum);
	const byLumAsc = [...swatches].sort((a, b) => a.lum - b.lum);

	// Pick best accent using Material You color theory:
	// 1. Visual prominence so the wallpaper's actual subject drives the theme
	// 2. Healthy saturation (22%-82%), avoiding muddy greys and neon extremes
	// 3. Mid-tone lightness (28%-70%) for clean button & icon contrast
	// 4. Gentle hue separation bonus without letting tiny opposite-hue patches hijack the palette
	const totalPixels = swatches.reduce((acc, s) => acc + s.count, 0) || 1;
	const dominantSurface = [...swatches].sort((a, b) => b.count - a.count)[0];
	const accentCandidates = [...swatches].sort((a, b) => {
		const scoreSwatch = (sw) => {
			const ratio = sw.count / totalPixels;
			const presence = Math.pow(ratio, 0.45) * 45;
			const satScore =
				sw.hsl.s < 14
					? sw.hsl.s * 0.25 - 20
					: sw.hsl.s <= 82
						? sw.hsl.s * 1.1
						: 82 * 1.1 - (sw.hsl.s - 82) * 0.8;
			const lumScore = 24 - Math.abs(sw.hsl.l - 48) * 0.55;
			const hDiff = hueDistance(sw.hsl.h, dominantSurface.hsl.h);
			const separationBonus = hDiff >= 20 ? 10 : 0;
			return presence + satScore + lumScore + separationBonus;
		};
		return scoreSwatch(b) - scoreSwatch(a);
	});
	const primarySwatch = accentCandidates[0];
	const secondarySwatch =
		accentCandidates.find((s) => hueDistance(s.hsl.h, primarySwatch.hsl.h) >= 40 && s.hsl.s >= 18) ||
		accentCandidates[1] ||
		primarySwatch;

	// Controlled neutral-variant surface hue (60% role: clean, never muddy)
	const surfH = dominantSurface.hsl.s > 8 ? dominantSurface.hsl.h : primarySwatch.hsl.h;
	const surfSat = Math.min(dominantSurface.hsl.s * 0.25, 16);

	if (isLight) {
		const lightest = byLumDesc.find((s) => s.hsl.s < 30) || byLumDesc[0];
		const secondLight = byLumDesc.find((s) => s.hex !== lightest.hex && s.lum > 0.35) || lightest;
		const darkest = byLumAsc[0];
		const secondDark = byLumAsc.find((s) => s.hex !== darkest.hex) || darkest;

		const bgBody = hslToHex(surfH, Math.min(surfSat, 12), 96);
		const bgWhite = hslToHex(surfH, Math.min(surfSat, 10), 99);
		const bgCard = hslToHex(surfH, Math.min(surfSat + 2, 16), 92);
		const bgCardAlt = mixHex(bgCard, bgWhite, 0.5);

		const ov = hexToRgb(hslToHex(surfH, Math.min(surfSat + 2, 16), 90));
		const bgOverlay = `rgba(${ov.r}, ${ov.g}, ${ov.b}, 0.55)`;
		const bgOverlayLight = `rgba(${ov.r}, ${ov.g}, ${ov.b}, 0.45)`;
		const bgInput = `rgba(${ov.r}, ${ov.g}, ${ov.b}, 0.55)`;

		const borderLight = hslToHex(surfH, Math.min(surfSat + 4, 18), 83);
		const borderMedium = hslToHex(surfH, Math.min(surfSat + 4, 18), 75);
		const borderDark = hslToHex(surfH, Math.min(surfSat + 4, 18), 66);

		const textPrimary = ensureContrast(darkest.hex, bgCard, 7.5, false);
		const textSecondary = ensureContrast(secondDark.hex, bgCard, 4.8, false);
		const textTertiary = ensureContrast(mixHex(secondDark.hex, bgCard, 0.28), bgCard, 3.5, false);
		const textMuted = ensureContrast(mixHex(secondDark.hex, bgCard, 0.42), bgCard, 2.8, false);

		const primary = tuneDualContrastAccent(primarySwatch.hex, bgCard, false);
		const pRgb = hexToRgb(primary);
		const pHsl = rgbToHsl(pRgb.r, pRgb.g, pRgb.b);
		const primaryHover = hslToHex(pHsl.h, pHsl.s, Math.max(16, pHsl.l - 7));
		const primaryAlt = hslToHex(pHsl.h, pHsl.s, Math.max(16, pHsl.l - 4));
		const primaryDark = hslToHex(pHsl.h, pHsl.s, Math.max(12, pHsl.l - 12));
		const secondary = tuneDualContrastAccent(secondarySwatch.hex, bgCard, false);

		return {
			isDark: false,
			primary,
			vars: {
				'--bg': bgBody,
				'--card-bg': bgCard,
				'--text': textPrimary,
				'--border': borderLight,
				'--foot': bgBody,
				'--link': primary,
				'--color-bg-body': bgBody,
				'--color-bg-card': bgCard,
				'--color-bg-card-alt': bgCardAlt,
				'--color-bg-white': bgWhite,
				'--color-bg-overlay': bgOverlay,
				'--frame-overlay-color': bgOverlay,
				'--color-bg-overlay-light': bgOverlayLight,
				'--color-bg-input': bgInput,
				'--color-border-light': borderLight,
				'--color-border-medium': borderMedium,
				'--color-border-dark': borderDark,
				'--color-text-primary': textPrimary,
				'--color-text-secondary': textSecondary,
				'--color-text-tertiary': textTertiary,
				'--color-text-muted': textMuted,
				'--color-secondary': secondary,
				'--color-primary-hover': primaryHover,
				'--color-primary-dark': primaryDark,
				'--color-primary-light': `rgba(${pRgb.r}, ${pRgb.g}, ${pRgb.b}, 0.15)`,
				'--color-primary-lighter': `rgba(${pRgb.r}, ${pRgb.g}, ${pRgb.b}, 0.08)`,
				'--color-primary-border': `rgba(${pRgb.r}, ${pRgb.g}, ${pRgb.b}, 0.3)`,
				'--color-primary-hover-light': `rgba(${pRgb.r}, ${pRgb.g}, ${pRgb.b}, 0.25)`,
				'--color-tooltip-bg': textPrimary,
				'--tone1': primary,
				'--tone2': primaryHover,
				'--tone3': primaryAlt,
				'--tone4': primaryDark
			},
			metaThemeColor: bgBody
		};
	}

	const lightest = byLumDesc[0];
	const secondLight = byLumDesc.find((s) => s.hex !== lightest.hex) || lightest;

	const bgBody = hslToHex(surfH, Math.min(surfSat, 14), 8);
	const bgCard = hslToHex(surfH, Math.min(surfSat + 2, 16), 14);
	const bgCardAlt = hslToHex(surfH, Math.min(surfSat + 2, 16), 18);
	const bgWhite = bgCard;

	const ov = hexToRgb(hslToHex(surfH, Math.min(surfSat + 2, 16), 13));
	const bgOverlay = `rgba(${ov.r}, ${ov.g}, ${ov.b}, 0.5)`;
	const bgOverlayLight = `rgba(${ov.r}, ${ov.g}, ${ov.b}, 0.45)`;
	const bgInput = hslToHex(surfH, Math.min(surfSat + 3, 18), 20);

	const borderLight = hslToHex(surfH, Math.min(surfSat + 3, 18), 26);
	const borderMedium = hslToHex(surfH, Math.min(surfSat + 3, 18), 21);
	const borderDark = hslToHex(surfH, Math.min(surfSat + 3, 18), 32);

	const textPrimary = ensureContrast(lightest.hex, bgCard, 7.5, true);
	const textSecondary = ensureContrast(secondLight.hex, bgCard, 4.8, true);
	const textTertiary = ensureContrast(mixHex(secondLight.hex, bgCard, 0.32), bgCard, 3.5, true);
	const textMuted = ensureContrast(mixHex(secondLight.hex, bgCard, 0.46), bgCard, 2.8, true);

	const primary = tuneDualContrastAccent(primarySwatch.hex, bgCard, true);
	const pRgb = hexToRgb(primary);
	const pHsl = rgbToHsl(pRgb.r, pRgb.g, pRgb.b);
	const primaryHover = hslToHex(pHsl.h, pHsl.s, Math.min(68, pHsl.l + 6));
	const primaryAlt = hslToHex(pHsl.h, pHsl.s, Math.max(20, pHsl.l - 4));
	const primaryDark = hslToHex(pHsl.h, pHsl.s, Math.max(16, pHsl.l - 10));
	const secondary = tuneDualContrastAccent(secondarySwatch.hex, bgCard, true);

	return {
		isDark: true,
		primary,
		vars: {
			'--bg': bgBody,
			'--card-bg': bgCard,
			'--text': textPrimary,
			'--border': borderLight,
			'--foot': bgBody,
			'--link': primary,
			'--color-bg-body': bgBody,
			'--color-bg-card': bgCard,
			'--color-bg-card-alt': bgCardAlt,
			'--color-bg-white': bgWhite,
			'--color-bg-overlay': bgOverlay,
			'--frame-overlay-color': bgOverlay,
			'--color-bg-overlay-light': bgOverlayLight,
			'--color-bg-input': bgInput,
			'--color-border-light': borderLight,
			'--color-border-medium': borderMedium,
			'--color-border-dark': borderDark,
			'--color-text-primary': textPrimary,
			'--color-text-secondary': textSecondary,
			'--color-text-tertiary': textTertiary,
			'--color-text-muted': textMuted,
			'--color-dark-bg-body': bgBody,
			'--color-dark-bg-card': bgCard,
			'--color-dark-bg-card-alt': bgCardAlt,
			'--color-dark-bg-overlay': bgOverlay,
			'--color-dark-bg-overlay-alt': bgOverlay,
			'--color-dark-bg-input': bgInput,
			'--color-dark-border-light': borderLight,
			'--color-dark-border-medium': borderMedium,
			'--color-dark-text-primary': textPrimary,
			'--color-dark-text-secondary': textSecondary,
			'--color-dark-text-tertiary': textTertiary,
			'--color-dark-text-muted': textMuted,
			'--color-secondary': secondary,
			'--color-primary-hover': primaryHover,
			'--color-primary-dark': primaryDark,
			'--color-primary-light': `rgba(${pRgb.r}, ${pRgb.g}, ${pRgb.b}, 0.15)`,
			'--color-primary-lighter': `rgba(${pRgb.r}, ${pRgb.g}, ${pRgb.b}, 0.08)`,
			'--color-primary-border': `rgba(${pRgb.r}, ${pRgb.g}, ${pRgb.b}, 0.3)`,
			'--color-primary-hover-light': `rgba(${pRgb.r}, ${pRgb.g}, ${pRgb.b}, 0.25)`,
			'--color-tooltip-bg': bgCardAlt,
			'--tone1': primary,
			'--tone2': primaryHover,
			'--tone3': primaryAlt,
			'--tone4': primaryDark
		},
		metaThemeColor: bgBody
	};
}

export function applyWallpaperTokens(tokens) {
	if (typeof document === 'undefined' || !tokens?.vars) return;
	const targets = [document.documentElement];
	if (document.body) targets.push(document.body);
	for (const el of targets) {
		for (const [key, val] of Object.entries(tokens.vars)) {
			el.style.setProperty(key, val);
		}
	}
}

export function clearWallpaperTokens() {
	if (typeof document === 'undefined') return;
	const targets = [document.documentElement];
	if (document.body) targets.push(document.body);
	for (const el of targets) {
		for (const key of WALLPAPER_TOKEN_KEYS) {
			el.style.removeProperty(key);
		}
	}
}
