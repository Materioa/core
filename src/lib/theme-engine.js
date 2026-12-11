/**
 * Materio Theme Engine
 * Manages theme detection, cookies, localStorage, system preference sync, and DOM classes.
 */

export function getCookie(name) {
    if (typeof document === 'undefined') return null;
    const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
    if (match) return match[2];
    try {
        return (typeof localStorage !== 'undefined') ? localStorage.getItem(name) : null;
    } catch {
        return null;
    }
}

export function setCookie(name, value, days = 365) {
    if (typeof document === 'undefined') return;
    let expires = "";
    if (days) {
        const date = new Date();
        date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
        expires = "; expires=" + date.toUTCString();
    }
    document.cookie = `${name}=${value || ""}${expires}; path=/; SameSite=Lax`;
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(name, value || "");
        }
    } catch {}
}

export function resolveActualMode(theme) {
    const isPureLight = getCookie('pureLightMode') === 'true';
    const isCoffeeDark = getCookie('coffeeDarkMode') === 'true';

    let actualMode = theme || getCookie('theme') || 'system';

    if (actualMode === 'system') {
        if (isPureLight) {
            actualMode = 'light';
        } else if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
            actualMode = 'dark';
        } else {
            const now = new Date();
            const current = now.getHours() * 60 + now.getMinutes();
            actualMode = (current >= 19 * 60 || current < 6 * 60 + 45) ? 'dark' : 'light';
        }
    } else if (actualMode === 'light' && isPureLight) {
        actualMode = 'light';
    } else if (actualMode === 'coffee') {
        actualMode = isCoffeeDark ? 'coffee-dark' : 'coffee';
    } else if (actualMode === 'wallpaper') {
        actualMode = 'wallpaper';
    }

    return actualMode;
}

export const ACCENT_HEX_MAP = {
    default: '#ff8400',
    orange: '#ff6138',
    yellow: '#f1b539',
    green: '#257d2d',
    teal: '#3ab49b',
    blue: '#3f6bbd',
    pink: '#f47272',
    purple: '#967bb6',
    lilac: '#c8a2c8',
    grey: '#8a8d91'
};

const ALL_ACCENT_CLASSES = ['orange', 'yellow', 'green', 'teal', 'blue', 'pink', 'purple', 'lilac', 'grey'];

export function initReadingModes() {
    if (typeof document === 'undefined' || !document.body) return;
    const invert = getCookie('invertMode') === 'true';
    const paper = getCookie('paperMode') === 'true';
    const night = getCookie('nightMode') === 'true';
    const eink = getCookie('einkMode') === 'true';
    document.body.classList.toggle('invert-mode', invert);
    document.body.classList.toggle('paper-mode', paper);
    document.body.classList.toggle('night-mode', night);
    document.body.classList.toggle('eink-mode', eink);
}

export function getCustomAccentHex() {
    const raw = getCookie('customAccentHex') || (typeof localStorage !== 'undefined' ? localStorage.getItem('materio_custom_accent_hex') : null);
    if (raw && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) return raw.trim();
    return '#ff8400';
}

export function initAccent() {
    if (typeof document === 'undefined') return;
    let accentKey = getCookie('accentColor') || 'default';
    const isCustom = accentKey === 'custom';
    let hex = isCustom ? getCustomAccentHex() : (ACCENT_HEX_MAP[accentKey] || ACCENT_HEX_MAP.default);
    const targets = [document.documentElement];
    if (isCustom && document.body) targets.push(document.body);

    const clean = hex.replace('#', '');
    const isHex = /^[0-9a-fA-F]{6}$/.test(clean);
    const r = isHex ? parseInt(clean.slice(0, 2), 16) : 255;
    const g = isHex ? parseInt(clean.slice(2, 4), 16) : 132;
    const b = isHex ? parseInt(clean.slice(4, 6), 16) : 0;

    for (const el of targets) {
        el.style.setProperty('--color-primary', hex);
        el.style.setProperty('--color-primary-alt', hex);
        el.style.setProperty('--accent', hex);
        el.style.setProperty('--tone1', hex);
        el.style.setProperty('--tone3', hex);
        el.style.setProperty('--color-primary-light', `rgba(${r}, ${g}, ${b}, 0.15)`);
        el.style.setProperty('--color-primary-lighter', `rgba(${r}, ${g}, ${b}, 0.08)`);
        el.style.setProperty('--color-primary-border', `rgba(${r}, ${g}, ${b}, 0.3)`);
        el.style.setProperty('--color-primary-hover-light', `rgba(${r}, ${g}, ${b}, 0.25)`);
    }
    if (document.body) {
        if (!isCustom) {
            ['--color-primary', '--color-primary-hover', '--color-primary-alt', '--color-primary-dark',
             '--color-primary-light', '--color-primary-lighter', '--color-primary-border', '--color-primary-hover-light',
             '--accent', '--tone1', '--tone2', '--tone3', '--tone4'].forEach(p => document.body.style.removeProperty(p));
        }
        ALL_ACCENT_CLASSES.forEach(c => document.body.classList.remove(`accent-${c}`));
        if (accentKey && accentKey !== 'default' && !isCustom && ALL_ACCENT_CLASSES.includes(accentKey)) {
            document.body.classList.add(`accent-${accentKey}`);
        }
    }
}

export function initTheme() {
    if (typeof document === 'undefined') return 'system';

    const savedTheme = getCookie('theme') || 'system';
    const actualMode = resolveActualMode(savedTheme);
    const wallpaperDarkPref = getCookie('wallpaperDarkMode');
    const isWallpaperDark = actualMode === 'wallpaper' && (
        wallpaperDarkPref === 'true' ? true :
        wallpaperDarkPref === 'false' ? false :
        (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
    );
    const isDark = (actualMode === 'dark' || actualMode === 'coffee-dark' || actualMode === 'amoled' || isWallpaperDark);

    const targets = [document.documentElement];
    if (document.body) targets.push(document.body);

    targets.forEach(el => {
        el.classList.toggle('wallpaper-mode', actualMode === 'wallpaper');
        if (isDark) {
            el.classList.add('dark-mode');
            el.classList.remove('light-mode', 'coffee-mode');
            if (actualMode === 'coffee-dark') {
                el.classList.add('coffee-dark-mode');
                el.classList.remove('amoled-mode');
            } else if (actualMode === 'amoled') {
                el.classList.add('amoled-mode');
                el.classList.remove('coffee-dark-mode');
            } else {
                el.classList.remove('coffee-dark-mode', 'amoled-mode');
            }
        } else {
            el.classList.remove('dark-mode', 'coffee-dark-mode', 'amoled-mode');
            if (actualMode === 'coffee') {
                el.classList.add('coffee-mode');
                el.classList.remove('light-mode');
            } else {
                el.classList.add('light-mode');
                el.classList.remove('coffee-mode');
            }
        }
    });

    const metaThemeColor = document.querySelector('meta[name=theme-color]');
    if (metaThemeColor) {
        if (actualMode === 'dark' || actualMode === 'coffee-dark' || actualMode === 'amoled') {
            metaThemeColor.setAttribute('content', actualMode === 'coffee-dark' ? '#1c1510' : '#121212');
        } else if (actualMode === 'coffee') {
            metaThemeColor.setAttribute('content', '#fdf6e3');
        } else {
            metaThemeColor.setAttribute('content', '#faf9f5');
        }
    }

    initReadingModes();
    initAccent();

    return actualMode;
}

// Immediately initialize if running in browser
if (typeof document !== 'undefined') {
    initTheme();
}
