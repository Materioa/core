<script>
	import { onMount, onDestroy } from 'svelte';
	import { browser } from '$app/environment';
	import { page } from '$app/stores';
	import { get } from 'svelte/store';
	import { activeModalStore, overlayLockStore } from '$lib/stores.js';
	import { getAppUrls } from '$lib/utils/app-urls.js';
	import { setCookie } from '$lib/utils/utils.js';
	import { toApiUrl } from '$lib/config/api.js';

	// Evaluates the auto-show rules managed in the admin panel (form_activity
	// collection, ported from the parent formActivity.json) and opens the
	// matching pop-up wizard through the promo-class DynamicFormsModal.
	// Frequency caps, visits and do-not-disturb persist in localStorage.

	let timer = null;
	let unsub = null;
	let currentPath = '/';
	let cachedPopupsList = [];

	function dispatchCustomNudge(popup, rule = null) {
		window.dispatchEvent(new CustomEvent('materio:custom-nudge', { detail: { nudge: popup, rule } }));
	}

	async function triggerNudgeById(idOrDoc) {
		if (!browser) return false;
		if (idOrDoc && typeof idOrDoc === 'object') {
			dispatchCustomNudge(idOrDoc, null);
			return true;
		}
		const targetId = String(idOrDoc || '').trim();
		if (!targetId) return false;
		let found = cachedPopupsList.find((p) => p && p.id === targetId && p.kind === 'nudge');
		if (!found) {
			try {
				const uid = cachedUserId();
				const res = await fetch(`/api/v2/forms/popups${uid ? `?userId=${encodeURIComponent(uid)}` : ''}`, { headers: { Accept: 'application/json' } });
				if (res.ok) {
					const d = await res.json();
					if (Array.isArray(d?.popups)) cachedPopupsList = d.popups;
					found = cachedPopupsList.find((p) => p && p.id === targetId && p.kind === 'nudge');
				}
			} catch {}
		}
		if (found) {
			dispatchCustomNudge(found, null);
			return true;
		}
		return false;
	}

	function readInt(key, fallback = 0) {
		try {
			const v = parseInt(localStorage.getItem(key) || '', 10);
			return Number.isFinite(v) ? v : fallback;
		} catch { return fallback; }
	}

	function pageKey(pathname) {
		const p = String(pathname || '/').toLowerCase();
		if (p === '/' || p === '/home') return 'home';
		if (p.includes('account')) return 'account';
		return p.replace(/[^a-z0-9]+/g, '');
	}

	function isSignedIn() {
		try {
			return !!(localStorage.getItem('token') || localStorage.getItem('materio_auth_token') || localStorage.getItem('materio_token'));
		} catch { return false; }
	}

	function cachedUserId() {
		try {
			for (const key of ['user', 'materio_user']) {
				const raw = localStorage.getItem(key);
				if (!raw) continue;
				const id = JSON.parse(raw)?.id;
				if (id) return String(id);
			}
		} catch {}
		return '';
	}

	function ruleMatches(rule, popups, now, doneIds) {
		if (!rule || !rule.enabled) return null;
		const popup = (popups || []).find((p) => p && p.id === rule.formId);
		if (!popup) { console.log(`[autoshow] rule “${rule.id}” skipped: no live pop-up called “${rule.formId}”`); return null; }
		if (rule.frequency === 'once' && (doneIds.includes(rule.formId) || localStorage.getItem(`materio_form_done_${rule.formId}`))) { console.log(`[autoshow] rule “${rule.id}” skipped: already answered`); return null; }
		const cond = rule.trigger?.conditions || {};
		const last = readInt(`materio_form_last_${rule.id}`, 0);
		if (last && now - last < freqHours(rule) * 3600000) { console.log(`[autoshow] rule “${rule.id}” skipped: already shown recently`); return null; }
		if (rule.startDate && now < new Date(rule.startDate).getTime()) { console.log(`[autoshow] rule “${rule.id}” skipped: starts ${rule.startDate}`); return null; }
		if (rule.endDate && now > new Date(rule.endDate).getTime()) { console.log(`[autoshow] rule “${rule.id}” skipped: ended ${rule.endDate}`); return null; }
		const wantUser = cond.userType || 'any';
		const authed = isSignedIn();
		if (wantUser === 'authenticated' && !authed) { console.log(`[autoshow] rule “${rule.id}” skipped: needs a signed-in visitor`); return null; }
		if (wantUser === 'anonymous' && authed) { console.log(`[autoshow] rule “${rule.id}” skipped: needs a guest visitor`); return null; }
		const visits = readInt('visits', 1);
		if ((cond.minVisits || 0) > visits) { console.log(`[autoshow] rule “${rule.id}” skipped: needs ${cond.minVisits} visits (you have ${visits})`); return null; }
		if (popup.id === 'materio-id-login' || popup.type === 'login-injector') {
			if (authed || visits <= 3) {
				console.log(`[autoshow] login-injector skipped: baseline requires guest & visits > 3 (authed=${authed}, visits=${visits})`);
				return null;
			}
		}
		const key = pageKey(currentPath);
		if (Array.isArray(cond.pages) && cond.pages.length && !cond.pages.includes(key)) { console.log(`[autoshow] rule “${rule.id}” skipped: not targeted at this page`); return null; }
		if (Array.isArray(cond.excludePages) && cond.excludePages.includes(key)) { console.log(`[autoshow] rule “${rule.id}” skipped: excluded on this page`); return null; }
		return popup;
	}

	function freqHours(rule) {		if (rule.frequency === 'once') return Infinity;
		if (rule.frequency === 'daily') return 24;
		if (rule.frequency === 'weekly') return 168;
		if (rule.frequency === 'every-30days') return 720;
		if (rule.frequency === 'custom') return Number(rule.customFrequencyHours) || 24;
		return 24;
	}

	function loadMaterioInjectorScript(authOrigin) {
		return new Promise((resolve) => {
			if (window.MaterioInjector) return resolve(window.MaterioInjector);
			const existing = document.querySelector('script[data-materio-injector]');
			if (existing) {
				existing.addEventListener('load', () => resolve(window.MaterioInjector || null), { once: true });
				existing.addEventListener('error', () => resolve(null), { once: true });
				return;
			}
			const s = document.createElement('script');
			s.src = `${authOrigin.replace(/\/$/, '')}/injector.js`;
			s.async = true;
			s.setAttribute('data-materio-injector', '1');
			s.onload = () => resolve(window.MaterioInjector || null);
			s.onerror = () => resolve(null);
			document.head.appendChild(s);
		});
	}

	async function handleInjectedAuthSuccess(payload, authOrigin) {
		try {
			let data = null;
			if (payload?.handoffCode) {
				try {
					const localRes = await fetch(toApiUrl('/api/v2/login'), {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ action: 'exchange', code: payload.handoffCode })
					});
					if (localRes.ok) data = await localRes.json();
				} catch {}
				if (!data?.token) {
					try {
						const directRes = await fetch(`${authOrigin.replace(/\/$/, '')}/api/v2/login`, {
							method: 'POST',
							headers: { 'Content-Type': 'application/json' },
							body: JSON.stringify({ action: 'exchange', code: payload.handoffCode })
						});
						if (directRes.ok) data = await directRes.json();
					} catch {}
				}
			}
			const token = data?.token || payload?.token;
			const user = data?.user || null;
			if (token) {
				localStorage.setItem('token', token);
				localStorage.setItem('materio_auth_token', token);
				setCookie('token', token, 7);
				setCookie('materio_auth_token', token, 7);
			}
			if (user) {
				const userJson = JSON.stringify(user);
				localStorage.setItem('user', userJson);
				localStorage.setItem('materio_user', userJson);
				setCookie('user', userJson, 7);
				setCookie('materio_user', userJson, 7);
			}
			if (token) {
				window.dispatchEvent(new CustomEvent('auth:login', { detail: { user, token } }));
			}
		} catch (e) {
			console.warn('[autoshow] injected auth exchange failed:', e);
		}
	}

	async function openLoginInjector() {
		const appUrls = getAppUrls(window.location.origin);
		const authOrigin = appUrls.auth;
		const injector = await loadMaterioInjectorScript(authOrigin);
		if (injector && typeof injector.showLoginCard === 'function') {
			injector.showLoginCard({
				authUrl: authOrigin,
				callbackUrl: `${window.location.origin}/auth/callback`,
				onSuccess: (payload) => handleInjectedAuthSuccess(payload, authOrigin)
			});
			return;
		}
		console.warn('[autoshow] MaterioInjector unavailable');
	}

	async function evaluate() {
		let data = null;
		try {
			const uid = cachedUserId();
			const res = await fetch(`/api/v2/forms/popups${uid ? `?userId=${encodeURIComponent(uid)}` : ''}`, { headers: { Accept: 'application/json' } });
			if (!res.ok) return;
			data = await res.json();
		} catch { return; }
		const doneIds = data?.doneIds || [];
		const activity = data?.activity;
		console.log(`[autoshow] ${ (data?.popups || []).length } live pop-ups, engine ${activity?.enabled ? 'on' : 'off'}`);
		if (!activity || activity.enabled === false) return;
		const settings = activity.settings || {};
		try {
			if (settings.respectDoNotDisturb !== false && localStorage.getItem(settings.doNotDisturbKey || 'materio_dnd_forms')) return;
		} catch { return; }
		const now = Date.now();
		const sessionShown = readInt('materio_forms_session_shown', 0);
		if (sessionShown >= (settings.maxFormsPerSession || 1)) return;
		const lastAny = readInt('materio_forms_last_shown', 0);
		if (lastAny && now - lastAny < (settings.minTimeBetweenForms || 0)) return;

		const popupsList = [...(data?.popups || [])];
		cachedPopupsList = popupsList;
		const rawActivities = [...(activity?.activities || [])];

		// Ensure baseline login-injector popup/rule exists when not yet customized in admin
		if (!popupsList.some((p) => p && (p.id === 'materio-id-login' || p.type === 'login-injector'))) {
			popupsList.push({ id: 'materio-id-login', kind: 'popup', type: 'login-injector', title: 'Materio ID Sign-In Card', published: true });
		}
		if (!rawActivities.some((r) => r && r.formId === 'materio-id-login')) {
			rawActivities.push({
				id: 'materio-id-login-injector',
				enabled: true,
				formId: 'materio-id-login',
				trigger: { type: 'pageLoad', delay: 2500, conditions: { minVisits: 4, userType: 'anonymous', pages: [], excludePages: [] } },
				frequency: 'daily',
				priority: 0
			});
		}

		const rules = rawActivities.sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
		for (const rule of rules) {
			const popup = ruleMatches(rule, popupsList, now, doneIds);
			if (!popup) continue;
			const delay = Math.max(0, Number(rule.trigger?.delay) || 0);
			console.log(`[autoshow] scheduled “${popup.id}” in ${delay}ms`);
			timer = setTimeout(() => {
				try {
					if (get(activeModalStore)) { console.log('[autoshow] skipped, another modal is open'); return; }
					// The viva interviewer is a card overlay rather than an
					// activeModalStore entry, so it has to be checked separately.
					// Without this a promo could stack on top of an open
					// interview and the visitor would see two overlapping cards.
					if (get(overlayLockStore)) { console.log('[autoshow] skipped, an overlay owns the screen'); return; }
					console.log(`[autoshow] opening “${popup.id}”`);
					if (popup.kind === 'nudge') {
						dispatchCustomNudge(popup, rule);
					} else if (popup.id === 'materio-id-login' || popup.type === 'login-injector') {
						openLoginInjector();
					} else {
						activeModalStore.set(popup.id);
					}
					localStorage.setItem(`materio_form_last_${rule.id}`, String(Date.now()));
					localStorage.setItem('materio_forms_last_shown', String(Date.now()));
					sessionStorage.setItem('materio_forms_session_shown', String(readInt('materio_forms_session_shown', 0) + 1));
				} catch {}
			}, delay);
			return; // one pop-up per evaluation
		}
		console.log('[autoshow] no matching rule this visit');
	}

	onMount(() => {
		if (!browser) return;
		try {
			// One-time migration from the old key name, keeping the existing count.
			if (localStorage.getItem('visits') === null && localStorage.getItem('materio_visits') !== null) {
				localStorage.setItem('visits', String(readInt('materio_visits', 0)));
				localStorage.removeItem('materio_visits');
			}
			localStorage.setItem('visits', String(readInt('visits', 0) + 1));
		} catch {}
		unsub = page.subscribe(($page) => { currentPath = $page?.url?.pathname || '/'; });
		const onTriggerNudge = (ev) => {
			const detail = ev?.detail;
			if (detail?.id) triggerNudgeById(detail.id);
			else if (detail?.nudge) triggerNudgeById(detail.nudge);
		};
		window.addEventListener('materio:nudge', onTriggerNudge);
		window.__materioTriggerNudge = triggerNudgeById;
		// Defer popup evaluation until after initial paint and critical assets settle.
		if ('requestIdleCallback' in window) {
			window.requestIdleCallback(() => { timer = setTimeout(evaluate, 2000); }, { timeout: 6000 });
		} else {
			timer = setTimeout(evaluate, 3500);
		}
		return () => {
			window.removeEventListener('materio:nudge', onTriggerNudge);
			delete window.__materioTriggerNudge;
		};
	});

	onDestroy(() => {
		if (timer) clearTimeout(timer);
		if (unsub) unsub();
	});
</script>
