<script>
    import { onMount, onDestroy } from 'svelte';
    import { browser } from '$app/environment';
    import { activeTab } from '$lib/stores.js';
    import { toApiUrl } from '$lib/config/api.js';
    import HugeIcon from '$lib/components/HugeIcon.svelte';
    import { getActiveCustomWallpaper, addCustomWallpaper } from '$lib/utils/customWallpaperDb.js';
    import { resolveCachedWallpaperUrl, syncWallpaperCatalogue } from '$lib/utils/wallpaperCache.js';

    let dynamicWallpaperInterval = null;
    let christmasWallpaperInterval = null;
    let sereineWallpaperInterval = null;
    let currentSereineImageUrl = null;
    let sereineArtistName = '';
    let currentWallpaperType = 'dynamic';
    let isWallpaperEnabled = true;

    function getCookie(name) {
        if (!browser) return null;
        try {
            const lsVal = localStorage.getItem('materio_pref_' + name);
            if (lsVal !== null) return lsVal;
        } catch {}
        const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
        return match ? decodeURIComponent(match[2]) : null;
    }

    function setBgVar(value) {
        if (!browser) return;
        const homeElem = document.getElementById('home');
        if (homeElem) homeElem.style.setProperty('--bg-img', value);
        document.documentElement.style.setProperty('--bg-img', value);
        const m = String(value || '').match(/url\(['"]?(.*?)['"]?\)/);
        const url = m ? m[1] : '';
        if (url && url !== 'none') {
            window.__materioCurrentWallpaperUrl = url;
            window.dispatchEvent(new CustomEvent('materioWallpaperImageUpdated', { detail: { url } }));
        }
    }

    function checkWallpaperEnabled() {
        if (!browser) return true;
        const enableBg = getCookie("enableBg");
        if (enableBg !== null) return enableBg !== "false";
        const we = getCookie("wallpaperEnabled");
        if (we !== null) return we !== "false";
        return true;
    }

    function setCookie(name, value) {
        try { if (browser) localStorage.setItem('materio_pref_' + name, String(value)); } catch {}
        if (!browser) return;
        const maxAge = 365 * 24 * 60 * 60;
        document.cookie = encodeURIComponent(name) + "=" + encodeURIComponent(value) + "; Max-Age=" + maxAge + "; Path=/; SameSite=Lax";
    }

    async function fetchSereineWallpaper(force = false) {
        if (!browser) return;
        const frequency = localStorage.getItem('materio_sereine_frequency') || 'everytime';
        const lastFetchTime = parseInt(localStorage.getItem('materio_sereine_last_fetch') || '0', 10);
        const cachedWallpaperStr = localStorage.getItem('materio_sereine_cache');
        const now = Date.now();

        let shouldFetch = force;
        
        if (!shouldFetch) {
            if (frequency === 'everytime') {
                const sessionFetch = sessionStorage.getItem('materio_sereine_session_fetch');
                if (!sessionFetch) {
                    shouldFetch = true;
                }
            } else if (frequency === 'everyday') {
                shouldFetch = (now - lastFetchTime) > 24 * 60 * 60 * 1000;
            } else if (frequency === '3days') {
                shouldFetch = (now - lastFetchTime) > 72 * 60 * 60 * 1000;
            } else if (frequency === 'week') {
                shouldFetch = (now - lastFetchTime) > 7 * 24 * 60 * 60 * 1000;
            } else if (frequency === 'random') {
                let nextTarget = parseInt(localStorage.getItem('materio_sereine_next_random') || '0', 10);
                if (now >= nextTarget) {
                    shouldFetch = true;
                }
            }
        }

        let wallpaperData = null;

        if (shouldFetch) {
            try {
                const response = await fetch('https://sereine.vercel.app/api/wallpapers/random');
                if (response.ok) {
                    wallpaperData = await response.json();
                    localStorage.setItem('materio_sereine_cache', JSON.stringify(wallpaperData));
                    localStorage.setItem('materio_sereine_last_fetch', now.toString());
                    if (frequency === 'everytime') {
                        sessionStorage.setItem('materio_sereine_session_fetch', 'true');
                    }
                    
                    if (frequency === 'random') {
                        const min = 45 * 60 * 1000;
                        const max = 72 * 60 * 60 * 1000;
                        const randomDelay = Math.floor(Math.random() * (max - min + 1) + min);
                        localStorage.setItem('materio_sereine_next_random', (now + randomDelay).toString());
                    }
                }
            } catch (err) {
                console.error("Failed to fetch Sereine wallpaper", err);
            }
        }

        if (!wallpaperData && cachedWallpaperStr) {
            try {
                wallpaperData = JSON.parse(cachedWallpaperStr);
            } catch (e) {}
        }

        if (wallpaperData && wallpaperData.imageUrl) {
            currentSereineImageUrl = wallpaperData.imageUrl;
            if (wallpaperData.artistName) sereineArtistName = wallpaperData.artistName;
            setBgVar(`url('${currentSereineImageUrl}')`);
            resolveCachedWallpaperUrl(currentSereineImageUrl).then((resolved) => {
                if (resolved && resolved !== currentSereineImageUrl && currentWallpaperType === 'sereine') {
                    setBgVar(`url('${resolved}')`);
                }
            }).catch(() => {});
            window.dispatchEvent(new CustomEvent('materioSereineUpdated', {
                detail: { imageUrl: currentSereineImageUrl, artistName: sereineArtistName }
            }));
            
            const sereinePreview = document.getElementById('sereinePreview');
            if (sereinePreview) {
                sereinePreview.style.backgroundImage = `url('${currentSereineImageUrl}')`;
            }

            const sereineModalPreview = document.getElementById('sereineModalPreview');
            if (sereineModalPreview) {
                sereineModalPreview.style.backgroundImage = `url('${currentSereineImageUrl}')`;
            }

            const artistElem = document.getElementById('sereineArtistName');
            if (artistElem && sereineArtistName) {
                artistElem.textContent = sereineArtistName;
            }
        }
    }

    function applySereineWallpaper() {
        fetchSereineWallpaper();
    }

    function startSereineWallpaperTimer() {
        if (!browser) return;
        if (sereineWallpaperInterval) clearInterval(sereineWallpaperInterval);
        sereineWallpaperInterval = setInterval(() => {
            const selectedWallpaper = getCookie("selectedWallpaper");
            if (selectedWallpaper === 'sereine') {
                const frequency = localStorage.getItem('materio_sereine_frequency') || 'everytime';
                if (frequency !== 'everytime') {
                    fetchSereineWallpaper(false);
                }
            }
        }, 10 * 60 * 1000);
    }

    function stopSereineWallpaperTimer() {
        if (sereineWallpaperInterval) {
            clearInterval(sereineWallpaperInterval);
            sereineWallpaperInterval = null;
        }
    }

    function getDynamicImageIndex() {
        const now = new Date();
        const hours = now.getHours();
        const minutes = now.getMinutes();
        const totalMinutes = hours * 60 + minutes;

        if (totalMinutes >= 345 && totalMinutes < 360) return 0;
        else if (totalMinutes >= 360 && totalMinutes < 405) return 1;
        else if (totalMinutes >= 405 && totalMinutes < 1065) return 2;
        else if (totalMinutes >= 1065 && totalMinutes < 1080) return 3;
        else if (totalMinutes >= 1080 && totalMinutes < 1140) return 4;
        else if (totalMinutes >= 1140 && totalMinutes < 1185) return 5;
        else if (totalMinutes >= 1185 && totalMinutes < 1430) return 6;
        else if (totalMinutes >= 1430 || totalMinutes < 30) return 7;
        else if (totalMinutes >= 30 && totalMinutes < 345) return 8;

        return 0;
    }

    const DYNAMIC_PARTS = [
        'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245857/materio/wallpapers/dynamic_part_0.webp',
        'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245859/materio/wallpapers/dynamic_part_1.webp',
        'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245860/materio/wallpapers/dynamic_part_2.webp',
        'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245861/materio/wallpapers/dynamic_part_3.webp',
        'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245863/materio/wallpapers/dynamic_part_4.webp',
        'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245864/materio/wallpapers/dynamic_part_5.webp',
        'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245865/materio/wallpapers/dynamic_part_6.webp',
        'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245867/materio/wallpapers/dynamic_part_7.webp',
        'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245868/materio/wallpapers/dynamic_part_8.webp'
    ];

    function applyDynamicWallpaper() {
        if (!browser) return;
        const index = getDynamicImageIndex();
        const imageUrl = `url('${DYNAMIC_PARTS[index] || DYNAMIC_PARTS[0]}')`;
        const homeElem = document.getElementById('home');
        if (homeElem) homeElem.style.setProperty("--bg-img", imageUrl);

        updateDynamicPreview();
            syncCollectionWallpapers();
    }

    function updateDynamicPreview() {
        if (!browser) return;
        const dynamicPreview = document.getElementById('dynamicPreview');
        const dynamicTime = document.getElementById('dynamicTime');

        if (dynamicPreview) {
            const index = getDynamicImageIndex();
            const imageUrl = DYNAMIC_PARTS[index] || DYNAMIC_PARTS[0];
            dynamicPreview.style.backgroundImage = `url('${imageUrl}')`;
            dynamicPreview.style.backgroundSize = 'cover';
            dynamicPreview.style.backgroundPosition = 'center';
            dynamicPreview.style.animation = 'none';
        }

        if (dynamicTime) {
            const now = new Date();
            dynamicTime.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
    }

    function startDynamicWallpaperTimer() {
        if (!browser) return;
        if (dynamicWallpaperInterval) clearInterval(dynamicWallpaperInterval);
        dynamicWallpaperInterval = setInterval(() => {
            const selectedWallpaper = getCookie("selectedWallpaper");
            if (selectedWallpaper === 'dynamic') {
                applyDynamicWallpaper();
            }
        }, 60000);
    }

    function stopDynamicWallpaperTimer() {
        if (dynamicWallpaperInterval) {
            clearInterval(dynamicWallpaperInterval);
            dynamicWallpaperInterval = null;
        }
    }

    const CHRISTMAS_PARTS = {
        2: 'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245869/materio/wallpapers/christmas_part_2.webp',
        3: 'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245871/materio/wallpapers/christmas_part_3.webp',
        4: 'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245873/materio/wallpapers/christmas_part_4.webp',
        5: 'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245876/materio/wallpapers/christmas_part_5.webp',
        6: 'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245879/materio/wallpapers/christmas_part_6.webp',
        7: 'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245881/materio/wallpapers/christmas_part_7.webp',
        8: 'https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245883/materio/wallpapers/christmas_part_8.webp'
    };

    function getChristmasImageUrl() {
        const now = new Date();
        const totalMinutes = now.getHours() * 60 + now.getMinutes();

        if (totalMinutes >= 405 && totalMinutes < 1065) return `url('${CHRISTMAS_PARTS[2]}')`;
        else if (totalMinutes >= 1065 && totalMinutes < 1080) return `url('${CHRISTMAS_PARTS[3]}')`;
        else if (totalMinutes >= 1080 && totalMinutes < 1140) return `url('${CHRISTMAS_PARTS[4]}')`;
        else if (totalMinutes >= 1140 && totalMinutes < 1280) return `url('${CHRISTMAS_PARTS[5]}')`;
        else if (totalMinutes >= 1280 && totalMinutes < 1430) return `url('${CHRISTMAS_PARTS[6]}')`;
        else if (totalMinutes >= 1430 || totalMinutes < 345) return `url('${CHRISTMAS_PARTS[8]}')`;
        
        return `url('${CHRISTMAS_PARTS[2]}')`;
    }

    function applyChristmasDynamicWallpaper() {
        if (!browser) return;
        const imageUrl = getChristmasImageUrl();
        const homeElem = document.getElementById('home');
        if (homeElem) homeElem.style.setProperty("--bg-img", imageUrl);

        updateChristmasPreview();
    }

    function updateChristmasPreview() {
        if (!browser) return;
        const christmasPreview = document.getElementById('christmasPreview');
        const christmasTime = document.getElementById('christmasTime');

        if (christmasPreview) {
            const bgStyle = getChristmasImageUrl();
            const imageUrl = bgStyle.slice(5, -2);
            christmasPreview.style.backgroundImage = `url('${imageUrl}')`;
            christmasPreview.style.backgroundSize = 'cover';
            christmasPreview.style.backgroundPosition = 'center';
        }

        if (christmasTime) {
            const now = new Date();
            christmasTime.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
    }

    function startChristmasWallpaperTimer() {
        if (!browser) return;
        if (christmasWallpaperInterval) clearInterval(christmasWallpaperInterval);
        christmasWallpaperInterval = setInterval(() => {
            const selectedWallpaper = getCookie("selectedWallpaper");
            if (selectedWallpaper === 'christmas-dynamic') {
                applyChristmasDynamicWallpaper();
            }
        }, 60000);
    }

    function stopChristmasWallpaperTimer() {
        if (christmasWallpaperInterval) {
            clearInterval(christmasWallpaperInterval);
            christmasWallpaperInterval = null;
        }
    }

    async function applyCustomWallpaper() {
        if (!browser) return;
        const customWp = await getActiveCustomWallpaper();
        if (customWp && customWp.dataUrl) {
            const homeElem = document.getElementById('home');
            if (homeElem) homeElem.style.setProperty("--bg-img", `url('${customWp.dataUrl}')`);
            
            const customPreview = document.getElementById('customPreview');
            if (customPreview) {
                customPreview.style.backgroundImage = `url('${customWp.thumbnailUrl || customWp.dataUrl}')`;
                customPreview.style.backgroundSize = 'cover';
                customPreview.style.backgroundPosition = 'center';
            }
        } else {
            setCookie("selectedWallpaper", "dynamic");
            applyDynamicWallpaper();
        }
    }

    
    let genericDynamicInterval = null;

    function isTimeInRange(time, start, end) {
        if (!start || !end) return true;
        if (start <= end) {
            return time >= start && time < end;
        } else {
            return time >= start || time < end;
        }
    }

    function getSlotImageForTime(slots) {
        if (!slots || !slots.length) return null;
        const now = new Date();
        const curTime = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
        const todayStr = now.toISOString().split('T')[0];

        // 1. Exclusive dates first
        const dateSlot = slots.find(s => Array.isArray(s.exclusiveDates) && s.exclusiveDates.includes(todayStr) && isTimeInRange(curTime, s.start, s.end));
        if (dateSlot && dateSlot.image) return dateSlot.image;

        // 2. Standard time match
        const standardSlot = slots.find(s => isTimeInRange(curTime, s.start, s.end));
        if (standardSlot && standardSlot.image) return standardSlot.image;

        return slots[0].image;
    }

    async function applyCollectionDynamicWallpaper(wp) {
        if (!browser || !wp) return;
        const img = getSlotImageForTime(wp.slots);
        if (img) {
            setBgVar(`url('${img}')`);
            const resolved = await resolveCachedWallpaperUrl(img);
            if (resolved && resolved !== img) {
                setBgVar(`url('${resolved}')`);
            }
        }
    }

    function startCollectionDynamicTimer(wp) {
        if (!browser) return;
        if (genericDynamicInterval) clearInterval(genericDynamicInterval);
        genericDynamicInterval = setInterval(() => {
            const selected = getCookie("selectedWallpaper");
            if (selected === (wp.slug || wp.id)) {
                applyCollectionDynamicWallpaper(wp);
            }
        }, 60000);
    }

    function stopCollectionDynamicTimer() {
        if (genericDynamicInterval) {
            clearInterval(genericDynamicInterval);
            genericDynamicInterval = null;
        }
    }

    function getCollectionWallpapers() {
        if (!browser) return [];
        try {
            const raw = localStorage.getItem('materio_collection_wallpapers');
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    function findCollectionWallpaper(wallpaperType) {
        const list = getCollectionWallpapers();
        if (!list.length) return null;
        return list.find((w) => w && (w.slug === wallpaperType || w.id === wallpaperType)) || null;
    }

    async function applyCollectionStandardWallpaper(wp) {
        if (!browser || !wp) return;
        const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
        const rawUrl = (isMobile && wp.mobileImage) ? wp.mobileImage : (wp.desktopImage || wp.mobileImage || '');
        if (!rawUrl) return;
        setBgVar(`url('${rawUrl}')`);
        const resolved = await resolveCachedWallpaperUrl(rawUrl);
        if (resolved && resolved !== rawUrl) {
            setBgVar(`url('${resolved}')`);
        }
    }

    async function syncCollectionWallpapers(force = false) {
        if (!browser) return;
        await syncWallpaperCatalogue({ force });
    }

    const STATIC_WALLPAPERS = {
        'default': "url('https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245885/materio/wallpapers/hero_default.webp')",
        'h2': "url('https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245888/materio/wallpapers/wallpaper_h2.webp')",
        'h5': "url('https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245892/materio/wallpapers/wallpaper_h5.webp')",
        'h3': "url('https://res.cloudinary.com/dvsdsl7iw/image/upload/v1793245889/materio/wallpapers/wallpaper_h3.webp')"
    };

    function setWallpaperAsBackground(wallpaperType) {
        if (!browser) return;
        const homeElem = document.getElementById('home');
        if (!homeElem) return;

        if (!isWallpaperEnabled) {
            homeElem.style.setProperty("--bg-img", "none");
            updateSelectedCardUI(wallpaperType);
            return;
        }

        setTimeout(() => {
            if (!isWallpaperEnabled) {
                homeElem.style.setProperty("--bg-img", "none");
                updateSelectedCardUI(wallpaperType);
                return;
            }
            const selectedCard = document.querySelector(`[data-wallpaper="${wallpaperType}"]`);
            
            const collectionWp = findCollectionWallpaper(wallpaperType);
            if (collectionWp) {
                if (collectionWp.type === 'dynamic' && Array.isArray(collectionWp.slots) && collectionWp.slots.length > 0) {
                    applyCollectionDynamicWallpaper(collectionWp);
                    startCollectionDynamicTimer(collectionWp);
                } else {
                    applyCollectionStandardWallpaper(collectionWp);
                }
            } else if (wallpaperType === 'dynamic') {
                applyDynamicWallpaper();
            } else if (wallpaperType === 'christmas-dynamic') {
                applyChristmasDynamicWallpaper();
            } else if (wallpaperType === 'sereine') {
                applySereineWallpaper();
            } else if (wallpaperType === 'custom') {
                applyCustomWallpaper();
            } else if (STATIC_WALLPAPERS[wallpaperType]) {
                homeElem.style.setProperty("--bg-img", STATIC_WALLPAPERS[wallpaperType]);
            } else if (selectedCard && selectedCard.dataset.bgImage && selectedCard.dataset.bgImage !== '') {
                homeElem.style.setProperty("--bg-img", selectedCard.dataset.bgImage);
            } else {
                homeElem.style.setProperty("--bg-img", STATIC_WALLPAPERS.default);
            }
            
            updateSelectedCardUI(wallpaperType);
        }, 10);
    }
    
    function updateSelectedCardUI(wallpaperType) {
        if (!browser) return;
        const wallpaperCards = document.querySelectorAll('.wallpaper-preview-card');
        wallpaperCards.forEach(card => {
            card.classList.remove('selected');
            if (card.dataset.wallpaper === wallpaperType) {
                card.classList.add('selected');
            }
        });
    }

    function handleWallpaperChange(e) {
        if (!browser) return;
        if (e.detail) {
            if (typeof e.detail.enabled === 'boolean') {
                isWallpaperEnabled = e.detail.enabled;
            } else {
                isWallpaperEnabled = checkWallpaperEnabled();
            }

            const homeElem = document.getElementById('home');

            if (!isWallpaperEnabled) {
                stopDynamicWallpaperTimer();
            stopCollectionDynamicTimer();
                stopChristmasWallpaperTimer();
                stopSereineWallpaperTimer();
                if (homeElem) homeElem.style.setProperty("--bg-img", "none");
                return;
            }

            const wallpaperType = e.detail.wallpaperType || currentWallpaperType;
            currentWallpaperType = wallpaperType;
            setCookie("selectedWallpaper", wallpaperType);
            setWallpaperAsBackground(wallpaperType);
            
            stopDynamicWallpaperTimer();
            stopChristmasWallpaperTimer();
            stopSereineWallpaperTimer();
            
            const collectionWp = findCollectionWallpaper(wallpaperType);
            if (collectionWp) {
                if (collectionWp.type === 'dynamic' && Array.isArray(collectionWp.slots) && collectionWp.slots.length > 0) {
                    applyCollectionDynamicWallpaper(collectionWp);
                    startCollectionDynamicTimer(collectionWp);
                } else {
                    applyCollectionStandardWallpaper(collectionWp);
                }
            } else if (wallpaperType === 'dynamic') {
                startDynamicWallpaperTimer();
            } else if (wallpaperType === 'christmas-dynamic') {
                startChristmasWallpaperTimer();
            } else if (wallpaperType === 'sereine') {
                startSereineWallpaperTimer();
            }
        }
    }

    async function handleWatermarkSave() {
        if (!browser) return;
        if (window.MaterioHaptics) window.MaterioHaptics.vibrate('tick');
        if (currentSereineImageUrl) {
            try {
                const title = `Sereine - ${sereineArtistName || 'Curated'}`;
                await addCustomWallpaper(currentSereineImageUrl, title);
            } catch (err) {}
        }
    }

    onMount(() => {
        if (browser) {
            isWallpaperEnabled = checkWallpaperEnabled();
            const savedWallpaper = getCookie("selectedWallpaper") || 'dynamic';
            currentWallpaperType = savedWallpaper;
            const cachedStr = localStorage.getItem('materio_sereine_cache');
            if (cachedStr) {
                try {
                    const parsed = JSON.parse(cachedStr);
                    if (parsed.imageUrl) currentSereineImageUrl = parsed.imageUrl;
                    if (parsed.artistName) sereineArtistName = parsed.artistName;
                } catch {}
            }
            
            setTimeout(() => {
                const homeElem = document.getElementById('home');
                if (isWallpaperEnabled) {
                    setWallpaperAsBackground(savedWallpaper);
                    if (savedWallpaper === 'dynamic') {
                        startDynamicWallpaperTimer();
                    } else if (savedWallpaper === 'christmas-dynamic') {
                        startChristmasWallpaperTimer();
                    } else if (savedWallpaper === 'sereine') {
                        startSereineWallpaperTimer();
                    }
                } else {
                    if (homeElem) homeElem.style.setProperty("--bg-img", "none");
                }
            }, 100);
            
            updateDynamicPreview();
            updateChristmasPreview();
            
            window.addEventListener('materioWallpaperChange', handleWallpaperChange);
            window.addEventListener('materioWallpaperToggle', handleWallpaperChange);
            window.addEventListener('materioCollectionWallpapersUpdated', () => {
                if (isWallpaperEnabled) setWallpaperAsBackground(currentWallpaperType);
            });
            syncCollectionWallpapers(false);
            window.addEventListener('materioCustomWallpaperActiveChange', () => {
                if (currentWallpaperType === 'custom') applyCustomWallpaper();
            });
        }
    });

    $: if (browser && $activeTab === 'home' && isWallpaperEnabled) {
        setWallpaperAsBackground(currentWallpaperType);
    }

    onDestroy(() => {
        if (browser) {
            stopDynamicWallpaperTimer();
            stopChristmasWallpaperTimer();
            stopSereineWallpaperTimer();
            window.removeEventListener('materioWallpaperChange', handleWallpaperChange);
            window.removeEventListener('materioWallpaperToggle', handleWallpaperChange);
        }
    });
</script>

{#if $activeTab === 'home' && isWallpaperEnabled && currentWallpaperType === 'sereine'}
<div id="sereineWatermark">
    <span id="sereineArtistText">Image by<br><strong id="sereineArtistName">{sereineArtistName || 'Curated'}</strong></span>
    <div class="sereine-actions">
        <button id="sereineShuffleBtn" title="Shuffle Wallpaper" on:click={() => fetchSereineWallpaper(true)}>
            <HugeIcon name="shuffle" />
        </button>
        <button id="sereineSaveBtn" title="Save to Store" on:click={handleWatermarkSave}>
            <HugeIcon name="favourite" />
        </button>
    </div>
</div>
{/if}
