<script>
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import { toApiUrl, isCapacitor, isNative } from '$lib/config/api.js';
	import { getSignupUrl, getAppUrls } from '$lib/utils/app-urls.js';
	import { activeModalStore } from '$lib/stores.js';
	import * as cue from '$lib/sounds/events.js';

	// Ports of the bottom-right nudge cards:
	//   1. Offline nudge  — "You seem to be offline…" + View Downloads.
	//   2. Update nudge (Capacitor/mobile) — mirrors the desktop update
	//      nudge: "Version X is ready" + Update button that triggers the
	//      in-app self-update (temp download -> system installer).
	//   3. Leaderboard top-50 nudge — anonymous top-50 readers get a
	//      once-a-day "Create an account to see where you rank" card.
	// One card at a time; offline > update > top-50.

	let card = $state(null); // 'offline' | 'upd' | 'top50' | 'email-update' | 'custom' | null
	let customNudge = $state(null);
	let customNudgeRule = $state(null);
	let top50Rank = $state(0);
	let mobileVersion = $state('');
	let mobileApkUrl = $state('');
	let dismissedOffline = $state(false);

	// --- Terms changed / Personal email update intent card ---
	let emailUpdateConfig = $state({
		enabled: true,
		title: 'Terms Updated',
		message: 'Our terms just changed and you need to update your materio id email',
		inputPlaceholder: 'Enter your personal email',
		confirmButtonText: 'Confirm',
		laterButtonText: 'Later',
		remindLaterDays: 3
	});
	let newPersonalEmail = $state('');
	let emailUpdateStep = $state('email'); // 'email' | 'otp' | 'success'
	let emailUpdateOtp = $state('');
	let emailUpdateError = $state('');
	let emailUpdateSubmitting = $state(false);

	const TOP50_KEY = 'materio_top50_nudge_shown_on';

	function isSafeNudgeUrl(url) {
		const trimmed = String(url || '').trim();
		return /^(https?:\/\/|mailto:|\/(?!\/))/i.test(trimmed);
	}

	function escapeHtml(str) {
		return String(str)
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;');
	}

	function buildAnchorHtml(href, labelHtml) {
		const safeHref = escapeHtml(href.trim());
		const external = /^https?:\/\//i.test(href.trim());
		const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
		return `<a href="${safeHref}"${attrs}>${labelHtml}</a>`;
	}

	/**
	 * Render minimal markdown and allowlisted inline HTML tags for nudge copy
	 * without letting arbitrary HTML/scripts or underscores inside URLs break output.
	 */
	function formatNudgeText(input) {
		if (!input) return '';
		const stash = [];
		const hold = (html) => {
			const token = `\u0000NUDGE${stash.length}\u0000`;
			stash.push(html);
			return token;
		};

		let text = String(input);

		// 1. Preserve allowlisted <a href="...">...</a> tags
		text = text.replace(/<a\s+[^>]*href=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi, (_, _q, href, label) => {
			if (!isSafeNudgeUrl(href)) return escapeHtml(label);
			return hold(buildAnchorHtml(href, escapeHtml(label)));
		});

		// 2. Preserve allowlisted simple inline HTML tags
		text = text.replace(/<br\s*\/?>/gi, () => hold('<br>'));
		text = text.replace(/<(strong|b|em|i|u|code)>([\s\S]*?)<\/\1>/gi, (_, tag, inner) => {
			const safeTag = tag.toLowerCase();
			return hold(`<${safeTag}>${escapeHtml(inner)}</${safeTag}>`);
		});

		// 3. Escape any remaining raw HTML
		text = escapeHtml(text);

		// 4. Parse markdown links before emphasis so underscores in URLs are untouched
		text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
			if (!isSafeNudgeUrl(href)) return label;
			return hold(buildAnchorHtml(href, label));
		});

		// 5. Parse inline code before emphasis
		text = text.replace(/`([^`]+)`/g, (_, code) => hold(`<code>${code}</code>`));

		// 6. Minimal markdown emphasis & line breaks
		text = text
			.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
			.replace(/__(.+?)__/g, '<strong>$1</strong>')
			.replace(/\*(.+?)\*/g, '<em>$1</em>')
			.replace(/(^|\W)_([^_]+?)_(?=\W|$)/g, '$1<em>$2</em>')
			.replace(/\r?\n/g, '<br>');

		return text.replace(/\u0000NUDGE(\d+)\u0000/g, (_, idx) => stash[Number(idx)] ?? '');
	}

	function todayKey() {
		try {
			return new Date().toISOString().split('T')[0];
		} catch {
			return '';
		}
	}

	function isLoggedIn() {
		try {
			return Boolean(localStorage.getItem('token') || localStorage.getItem('materio_auth_token') || localStorage.getItem('materio_token') || localStorage.getItem('materio_user'));
		} catch {
			return false;
		}
	}

	// --- Offline card (mirrors room showOfflineNudge) ---
	function syncOfflineCard() {
		if (!browser) return;
		let online = true;
		try {
			online = navigator.onLine;
		} catch {}
		if (!online) {
			if (!dismissedOffline) {
				// Only on the transition: coming online is a result, but the
				// browser fires `online` as often as it likes.
				if (card !== 'offline') cue.wentOffline();
				card = 'offline';
			}
		} else if (card === 'offline') {
			card = null;
			dismissedOffline = false;
			cue.cameOnline();
		}
	}

	function handleViewDownloads() {
		card = null;
		try {
			if (typeof window.__materioSetTab === 'function') {
				window.__materioSetTab('downloads');
				return;
			}
		} catch {}
		window.location.href = '/downloads';
	}

	function dismissOffline() {
		dismissedOffline = true;
		card = null;
	}

	// --- Update nudge (Capacitor/mobile; desktop uses AppUpdateModal) ---
	function localAppVersion() {
		try {
			if (typeof __MATERIO_APP_VERSION__ !== 'undefined' && __MATERIO_APP_VERSION__) {
				return String(__MATERIO_APP_VERSION__).replace(/^v/, '');
			}
		} catch {}
		try {
			if (window.__MATERIO_APP_VERSION__) return String(window.__MATERIO_APP_VERSION__).replace(/^v/, '');
		} catch {}
		return '2.1.14';
	}

	function isNewerVersion(remote, current) {
		const clean = (v) => String(v || '').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
		const r = clean(remote);
		const c = clean(current);
		const len = Math.max(r.length, c.length);
		for (let i = 0; i < len; i++) {
			if ((r[i] || 0) !== (c[i] || 0)) return (r[i] || 0) > (c[i] || 0);
		}
		return false;
	}

	async function maybeShowUpdate() {
		if (!browser || !isCapacitor) return false;
		try {
			if (card) return false;
			try {
				if (!navigator.onLine) return false;
			} catch {}
			const res = await fetch(toApiUrl('/api/releases/latest'));
			if (!res.ok) return false;
			const data = await res.json();
			const androidInfo = data.android || {};
			// Only prompt when this release actually ships an APK.
			if (androidInfo.available === false || !androidInfo.downloadUrl) return false;
			const remoteVer = String(androidInfo.version || data.version || '').replace(/^v/, '');
			if (!remoteVer || !isNewerVersion(remoteVer, localAppVersion())) return false;
			const rawUrl = androidInfo.downloadUrl;
			if (typeof rawUrl !== 'string' || !rawUrl.startsWith('https://') || !rawUrl.split('?')[0].toLowerCase().endsWith('.apk')) {
				return false;
			}
			if (card) return false;
			mobileVersion = remoteVer;
			mobileApkUrl = rawUrl;
			card = 'upd';
			cue.updateAvailable();
			try {
				window.__materioUpdateNudgeShown = true;
			} catch {}
			return true;
		} catch {
			return false;
		}
	}

	function handleMobileUpdate() {
		const url = mobileApkUrl;
		const ver = mobileVersion;
		card = null;
		try {
			if (url && window.AndroidBridge?.downloadAndInstallUpdate) {
				window.AndroidBridge.downloadAndInstallUpdate(url, ver || '');
				return;
			}
		} catch {}
		handleViewDownloads();
	}

	function dismissUpdate() {
		card = null;
	}

	// --- Leaderboard top-50 card (mirrors room maybeShowTop50Nudge) ---
	async function maybeShowTop50() {
		if (!browser) return;
		try {
			if (card) return; // offline (or another card) wins
			if (isLoggedIn()) return;
			try {
				if (!navigator.onLine) return;
			} catch {}
			if (localStorage.getItem(TOP50_KEY) === todayKey()) return;
			const res = await fetch(toApiUrl('/api/v2/features?action=leaderboard'));
			if (!res.ok) return;
			const data = await res.json();
			const rank = Number(data?.requester?.rank || 0);
			const isAnonymous = data?.requester?.isAnonymous === true;
			if (!rank || rank > 50 || !isAnonymous) return;
			if (card) return;
			top50Rank = rank;
			card = 'top50';
			try {
				localStorage.setItem(TOP50_KEY, todayKey());
			} catch {}
		} catch {
			// Never break the page on nudge failures.
		}
	}

	function handleCreateAccount() {
		card = null;
		try {
			const origin = window.location.origin.includes('localhost') ? 'https://getmaterio.app' : window.location.origin;
			window.location.href = getSignupUrl(`${origin}/auth/callback`);
		} catch {
			window.location.href = getSignupUrl();
		}
	}

	function dismissTop50() {
		card = null;
	}

	function isEmailLockedLocally() {
		try {
			const raw = localStorage.getItem('materio_user') || localStorage.getItem('user');
			if (!raw) return false;
			const u = JSON.parse(raw);
			return u?.emailLocked === true;
		} catch {
			return false;
		}
	}

	function getAuthToken() {
		try {
			return localStorage.getItem('token') || localStorage.getItem('materio_auth_token') || localStorage.getItem('materio_token') || '';
		} catch {
			return '';
		}
	}

	function localOrApiUrl(path) {
		return isNative ? toApiUrl(path) : path;
	}

	async function fetchEmailUpdateStatus() {
		const token = getAuthToken();
		if (!token) return null;
		try {
			let res = await fetch(localOrApiUrl('/api/v2/profile/update-email'), {
				headers: { Authorization: `Bearer ${token}` }
			});
			if (res.status === 404 || res.status === 405) {
				const appUrls = getAppUrls(window.location.origin);
				res = await fetch(`${appUrls.auth}/api/v2/profile/update-email`, {
					headers: { Authorization: `Bearer ${token}` }
				});
			}
			if (!res.ok) return null;
			const status = await res.json();
			for (const key of ['user', 'materio_user']) {
				const raw = localStorage.getItem(key);
				if (raw) {
					const parsed = JSON.parse(raw);
					if (status.email) parsed.email = status.email;
					if (typeof status.emailLocked === 'boolean') parsed.emailLocked = status.emailLocked;
					localStorage.setItem(key, JSON.stringify(parsed));
				}
			}
			return status;
		} catch {
			return null;
		}
	}

	async function openEmailUpdateCard(overrides = {}) {
		if (!browser) return;
		if (isEmailLockedLocally()) return;
		const status = await fetchEmailUpdateStatus();
		if (status?.emailLocked) return;
		if (overrides && typeof overrides === 'object') {
			emailUpdateConfig = {
				...emailUpdateConfig,
				...(overrides.title ? { title: overrides.title } : {}),
				...(overrides.message ? { message: overrides.message } : {}),
				...(overrides.inputPlaceholder ? { inputPlaceholder: overrides.inputPlaceholder } : {}),
				...(overrides.confirmButtonText ? { confirmButtonText: overrides.confirmButtonText } : {}),
				...(overrides.laterButtonText ? { laterButtonText: overrides.laterButtonText } : {})
			};
		}
		emailUpdateError = '';
		emailUpdateStep = 'email';
		emailUpdateOtp = '';
		newPersonalEmail = '';
		card = 'email-update';
	}

	async function postEmailUpdateApi(payload) {
		const token = getAuthToken();
		if (!token) throw new Error('Please sign in first to update your email.');
		let res = await fetch(localOrApiUrl('/api/v2/profile/update-email'), {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`
			},
			body: JSON.stringify(payload)
		});
		if (res.status === 404 || res.status === 405) {
			const appUrls = getAppUrls(window.location.origin);
			res = await fetch(`${appUrls.auth}/api/v2/profile/update-email`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${token}`
				},
				body: JSON.stringify(payload)
			});
		}
		const data = await res.json().catch(() => ({}));
		if (!res.ok) {
			const errText =
				typeof data?.error === 'string'
					? data.error
					: data?.error?.message || data?.message || 'Could not update email. Please try again.';
			throw new Error(errText);
		}
		return data;
	}

	async function handleConfirmEmailUpdate(e) {
		if (e) e.preventDefault();
		emailUpdateError = '';
		const trimmed = newPersonalEmail.trim().toLowerCase();
		if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
			emailUpdateError = 'Please enter a valid personal email address.';
			return;
		}

		emailUpdateSubmitting = true;
		try {
			if (emailUpdateStep === 'email') {
				await postEmailUpdateApi({ action: 'send-otp', email: trimmed });
				emailUpdateOtp = '';
				emailUpdateStep = 'otp';
				return;
			}

			const otp = emailUpdateOtp.trim();
			if (!/^\d{6}$/.test(otp)) {
				emailUpdateError = 'Please enter the 6-digit verification code.';
				return;
			}

			const data = await postEmailUpdateApi({ action: 'confirm', email: trimmed, otp });
			try {
				for (const key of ['user', 'materio_user']) {
					const raw = localStorage.getItem(key);
					if (raw) {
						const parsed = JSON.parse(raw);
						parsed.email = data.email || trimmed;
						parsed.emailLocked = true;
						localStorage.setItem(key, JSON.stringify(parsed));
					}
				}
			} catch {}
			newPersonalEmail = data.email || trimmed;
			emailUpdateStep = 'success';
			window.dispatchEvent(new CustomEvent('materio:email-updated', { detail: { email: data.email || trimmed } }));
		} catch (err) {
			emailUpdateError = err?.message || 'Network error. Please try again.';
		} finally {
			emailUpdateSubmitting = false;
		}
	}

	function dismissEmailUpdate() {
		try {
			const days = Math.max(1, Number(emailUpdateConfig.remindLaterDays) || 3);
			localStorage.setItem('materio_email_update_remind_after', String(Date.now() + days * 86400000));
		} catch {}
		card = null;
	}

	function isEmailUpdateSnoozed() {
		try {
			const until = Number(localStorage.getItem('materio_email_update_remind_after') || 0);
			return until > Date.now();
		} catch {
			return false;
		}
	}

	async function syncEmailUpdateConfigAndCheck() {
		if (!browser) return;
		try {
			const res = await fetch(localOrApiUrl('/api/v2/forms/popups'), { headers: { Accept: 'application/json' } });
			if (res.ok) {
				const data = await res.json();
				const nudge = data?.activity?.emailUpdateNudge;
				if (nudge && typeof nudge === 'object') {
					emailUpdateConfig = { ...emailUpdateConfig, ...nudge };
				}
			}
		} catch {}
		try {
			const params = new URLSearchParams(window.location.search);
			const intentParam = params.get('intent');
			const hashIntent = window.location.hash.includes('intent=update-email');
			if (intentParam === 'update-email' || hashIntent) {
				openEmailUpdateCard();
				return;
			}
		} catch {}
		if (
			emailUpdateConfig.enabled &&
			!card &&
			isLoggedIn() &&
			!isEmailLockedLocally() &&
			!isEmailUpdateSnoozed()
		) {
			const status = await fetchEmailUpdateStatus();
			console.log('[nudge] email-update status:', status);
			if (status?.needsPersonalEmail) {
				openEmailUpdateCard();
			}
		} else {
			console.log('[nudge] email-update skipped:', {
				enabled: emailUpdateConfig.enabled,
				card,
				loggedIn: isLoggedIn(),
				lockedLocally: isEmailLockedLocally(),
				snoozed: isEmailUpdateSnoozed()
			});
		}
	}

	onMount(() => {
		if (!browser) return;
		syncOfflineCard();
		window.addEventListener('offline', syncOfflineCard);
		window.addEventListener('online', syncOfflineCard);

		const onIntent = (ev) => {
			const detail = ev?.detail || {};
			if (detail.intent === 'update-email') {
				openEmailUpdateCard(detail);
			}
		};
		const onMessage = (ev) => {
			if (!ev?.data || typeof ev.data !== 'object') return;
			if (ev.data.type === 'materio:intent' && ev.data.intent === 'update-email') {
				openEmailUpdateCard(ev.data.payload || {});
			}
		};
		const onCustomNudge = (ev) => {
			const detail = ev?.detail || {};
			if (!detail.nudge) return;
			if (card === 'offline' || card === 'upd' || card === 'email-update') return;
			customNudge = detail.nudge;
			customNudgeRule = detail.rule || null;
			card = 'custom';
		};
		window.addEventListener('materio:intent', onIntent);
		window.addEventListener('materio:custom-nudge', onCustomNudge);
		window.addEventListener('message', onMessage);
		window.__materioTriggerIntent = (intent, payload) => {
			if (intent === 'update-email') openEmailUpdateCard(payload || {});
		};

		syncEmailUpdateConfigAndCheck();
		// Update nudge first (mobile), then top-50 only if nothing claimed the slot.
		maybeShowUpdate().then((shown) => {
			if (!shown) {
				setTimeout(maybeShowTop50, 4000);
			}
		});
		return () => {
			window.removeEventListener('offline', syncOfflineCard);
			window.removeEventListener('online', syncOfflineCard);
			window.removeEventListener('materio:intent', onIntent);
			window.removeEventListener('materio:custom-nudge', onCustomNudge);
			window.removeEventListener('message', onMessage);
			delete window.__materioTriggerIntent;
		};
	});
	function closeCustomNudge(markDone = true) {
		try {
			if (markDone && customNudge?.id && customNudgeRule?.frequency === 'once') {
				localStorage.setItem(`materio_form_done_${customNudge.id}`, '1');
			}
		} catch {}
		card = null;
		customNudge = null;
		customNudgeRule = null;
	}

	function handleCustomNudgePrimary() {
		const nc = customNudge?.nudge || {};
		const action = nc.primaryAction || 'link';
		const target = String(nc.primaryTarget || '').trim();
		closeCustomNudge(true);
		if (!target || action === 'dismiss') return;
		if (action === 'link') {
			if (isSafeNudgeUrl(target)) {
				if (/^https?:\/\//i.test(target)) window.open(target, '_blank', 'noopener,noreferrer');
				else window.location.href = target;
			}
		} else if (action === 'tab') {
			try {
				if (typeof window.__materioSetTab === 'function') window.__materioSetTab(target);
			} catch {}
		} else if (action === 'form') {
			activeModalStore.set(target);
		} else if (action === 'intent') {
			window.dispatchEvent(new CustomEvent('materio:intent', { detail: { intent: target } }));
		}
	}
</script>

{#if card === 'offline'}
	<aside id="offlineNudgeCard" class="leaderboard-nudge-card" role="status" aria-live="polite">
		<img src="/assets/img/internet.webp" alt="" class="leaderboard-nudge-image" />
		<div class="leaderboard-nudge-content">
			<h4 class="leaderboard-nudge-title">You're Offline</h4>
			<p class="leaderboard-nudge-text">You seem to be offline.<br />Want to access your downloaded materials?</p>
			<div class="leaderboard-nudge-actions">
				<button type="button" class="leaderboard-nudge-btn leaderboard-nudge-btn-primary" onclick={handleViewDownloads}>
					View Downloads
				</button>
				<button type="button" class="leaderboard-nudge-btn" onclick={dismissOffline}>
					Dismiss
				</button>
			</div>
			<p class="nudge-hint">
				<span>Save PDFs for offline reading by clicking bookmark in viewer</span>
			</p>
		</div>
	</aside>
{:else if card === 'upd'}
	<aside id="appUpdateNudgeCard" class="leaderboard-nudge-card" role="status" aria-live="polite">
		<img src="/assets/img/greet.webp" alt="Update" class="leaderboard-nudge-image" />
		<div class="leaderboard-nudge-content">
			<h4 class="leaderboard-nudge-title">Update Available</h4>
			<p class="leaderboard-nudge-text">
				{#if mobileVersion}
					Version {mobileVersion} is ready to install.
				{:else}
					A new version is ready to install.
				{/if}
			</p>
			<div class="leaderboard-nudge-actions">
				<button type="button" class="leaderboard-nudge-btn leaderboard-nudge-btn-primary" onclick={handleMobileUpdate}>
					Update
				</button>
				<button type="button" class="leaderboard-nudge-btn" onclick={dismissUpdate}>
					Later
				</button>
			</div>
			<p class="nudge-hint">
				<span>Downloads in the background, one tap to install</span>
			</p>
		</div>
	</aside>
{:else if card === 'top50'}
	<aside id="leaderboardTop50Nudge" class="leaderboard-nudge-card" role="status" aria-live="polite">
		<img src="/assets/img/greet.webp" alt="" class="leaderboard-nudge-image" />
		<div class="leaderboard-nudge-content">
			<h4 class="leaderboard-nudge-title">Top {top50Rank || 50} Reader</h4>
			<p class="leaderboard-nudge-text">Hey, you might be on the leaderboard.<br />Create an account to see where you rank!</p>
			<div class="leaderboard-nudge-actions">
				<button type="button" class="leaderboard-nudge-btn leaderboard-nudge-btn-primary" onclick={handleCreateAccount}>
					Create Account
				</button>
				<button type="button" class="leaderboard-nudge-btn" onclick={dismissTop50}>
					Nah I'm good
				</button>
			</div>
		</div>
	</aside>
{:else if card === 'email-update'}
	<aside id="emailUpdateNudgeCard" class="leaderboard-nudge-card" role="dialog" aria-live="polite" aria-label={emailUpdateConfig.title}>
		<img src="/assets/img/greet.webp" alt="" class="leaderboard-nudge-image" />
		<form class="leaderboard-nudge-content" onsubmit={handleConfirmEmailUpdate}>
			<h4 class="leaderboard-nudge-title">
				{emailUpdateStep === 'success' ? 'Email Updated & Locked' : (emailUpdateConfig.title || 'Terms Updated')}
			</h4>
			{#if emailUpdateStep === 'email'}
				<p class="leaderboard-nudge-text">{@html formatNudgeText(emailUpdateConfig.message)}</p>
				<input
					type="email"
					bind:value={newPersonalEmail}
					placeholder={emailUpdateConfig.inputPlaceholder || 'Enter your personal email'}
					required
					class="nudge-email-input"
					aria-label="Personal email address"
				/>
			{:else if emailUpdateStep === 'otp'}
				<p class="leaderboard-nudge-text">Enter the 6-digit code sent to <strong>{newPersonalEmail}</strong>.</p>
				<input
					type="text"
					inputmode="numeric"
					maxlength="6"
					bind:value={emailUpdateOtp}
					placeholder="000000"
					required
					class="nudge-email-input"
					aria-label="Verification code"
				/>
			{:else}
				<p class="leaderboard-nudge-text">Your Materio ID email has been updated to <strong>{newPersonalEmail}</strong> and locked.</p>
			{/if}
			{#if emailUpdateError}
				<p class="nudge-error-text">{emailUpdateError}</p>
			{/if}
			<div class="leaderboard-nudge-actions">
				{#if emailUpdateStep === 'success'}
					<button type="button" class="leaderboard-nudge-btn leaderboard-nudge-btn-primary" onclick={() => { card = null; }}>
						Done
					</button>
				{:else}
					<button type="submit" disabled={emailUpdateSubmitting} class="leaderboard-nudge-btn leaderboard-nudge-btn-primary">
						{#if emailUpdateSubmitting}
							{emailUpdateStep === 'email' ? 'Sending...' : 'Verifying...'}
						{:else}
							{emailUpdateStep === 'email' ? (emailUpdateConfig.confirmButtonText || 'Confirm') : 'Verify & Lock'}
						{/if}
					</button>
					{#if emailUpdateStep === 'otp'}
						<button type="button" disabled={emailUpdateSubmitting} class="leaderboard-nudge-btn" onclick={() => { emailUpdateStep = 'email'; emailUpdateError = ''; }}>
							Back
						</button>
					{:else}
						<button type="button" disabled={emailUpdateSubmitting} class="leaderboard-nudge-btn" onclick={dismissEmailUpdate}>
							{emailUpdateConfig.laterButtonText || 'Later'}
						</button>
					{/if}
				{/if}
			</div>
		</form>
	</aside>
{:else if card === 'custom' && customNudge}
	{@const nc = customNudge.nudge || {}}
	<aside id="customNudgeCard" class="leaderboard-nudge-card" role="status" aria-live="polite" aria-label={customNudge.title}>
		<img src={nc.image || '/assets/img/greet.webp'} alt="" class="leaderboard-nudge-image" />
		<div class="leaderboard-nudge-content">
			<h4 class="leaderboard-nudge-title">{customNudge.title}</h4>
			{#if customNudge.description}
				<p class="leaderboard-nudge-text">{@html formatNudgeText(customNudge.description)}</p>
			{/if}
			<div class="leaderboard-nudge-actions">
				{#if nc.primaryAction !== 'dismiss'}
					<button type="button" class="leaderboard-nudge-btn leaderboard-nudge-btn-primary" onclick={handleCustomNudgePrimary}>
						{nc.primaryLabel || customNudge.submitButton?.text || 'Open'}
					</button>
				{/if}
				<button type="button" class="leaderboard-nudge-btn" onclick={() => closeCustomNudge(true)}>
					{nc.dismissLabel || 'Dismiss'}
				</button>
			</div>
			{#if nc.hint}
				<p class="nudge-hint"><span>{nc.hint}</span></p>
			{/if}
		</div>
	</aside>
{/if}

<style>
	.leaderboard-nudge-card {
		position: fixed;
		right: 18px;
		bottom: 18px;
		z-index: 1200;
		width: min(360px, calc(100vw - 24px));
		display: grid;
		grid-template-columns: 60px 1fr;
		gap: 12px;
		align-items: center;
		padding: 12px 14px;
		border-radius: 18px;
		border: 1px solid var(--color-border-light, rgba(0, 0, 0, 0.12));
		background: var(--color-bg-card, #fdfcf9);
		box-shadow: 0 8px 24px -4px rgba(0, 0, 0, 0.1), 0 2px 6px rgba(0, 0, 0, 0.04);
		font-family: 'OpenRunde', 'Open Runde', -apple-system, BlinkMacSystemFont, sans-serif !important;
		animation: nudgeSlideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1);
	}

	:global(body.coffee-mode) .leaderboard-nudge-card {
		background: #f7f1e7;
		border-color: rgba(111, 78, 55, 0.18);
		box-shadow: 0 8px 24px -4px rgba(78, 52, 46, 0.15);
	}

	:global(body.dark-mode) .leaderboard-nudge-card,
	:global(body.coffee-dark-mode) .leaderboard-nudge-card,
	:global(html.dark) .leaderboard-nudge-card {
		background: #202020;
		border-color: rgba(255, 255, 255, 0.12);
		box-shadow: 0 8px 28px -4px rgba(0, 0, 0, 0.45);
	}

	:global(body.coffee-dark-mode) .leaderboard-nudge-card {
		background: #241914 !important;
		border-color: rgba(255, 255, 255, 0.14) !important;
	}

	:global(body.amoled-mode) .leaderboard-nudge-card {
		background: #000000 !important;
		border-color: rgba(255, 255, 255, 0.16) !important;
	}

	.leaderboard-nudge-image {
		width: 52px;
		height: 52px;
		object-fit: contain;
		justify-self: center;
	}

	:global(body.dark-mode) .leaderboard-nudge-image,
	:global(body.coffee-dark-mode) .leaderboard-nudge-image,
	:global(body.amoled-mode) .leaderboard-nudge-image {
		/* brightness(0) first flattens every channel to black, so the invert
		   that follows has no hue left to reverse. A plain invert(1) is a
		   whole-image transform: it also flips colour, and these are .webp
		   illustrations rather than icons authored for inversion, so the
		   artwork came out with its colours reversed (the offline nudge's green
		   icon rendered magenta). */
		filter: brightness(0) invert(1);
	}

	/* The offline nudge is the exception: its full-colour illustration is
	   never recoloured — no filter in any dark theme. Leaderboard nudges and
	   the updater keep theirs. */
	:global(body.dark-mode) #offlineNudgeCard .leaderboard-nudge-image,
	:global(body.coffee-dark-mode) #offlineNudgeCard .leaderboard-nudge-image,
	:global(body.amoled-mode) #offlineNudgeCard .leaderboard-nudge-image,
	:global(html.dark) #offlineNudgeCard .leaderboard-nudge-image {
		filter: none;
	}

	.leaderboard-nudge-content {
		display: grid;
		gap: 4px;
	}

	.leaderboard-nudge-title {
		margin: 0;
		font-family: 'Quadrant', 'Quadrant Notepad', Georgia, serif !important;
		font-size: 15px;
		font-weight: 600;
		line-height: 1.25;
		color: var(--color-text-primary, #1a1a1a);
		letter-spacing: -0.01em;
	}

	:global(body.dark-mode) .leaderboard-nudge-title,
	:global(body.coffee-dark-mode) .leaderboard-nudge-title {
		color: #f5f5f5;
	}

	.leaderboard-nudge-text {
		margin: 0;
		color: var(--color-text-secondary, #555555);
		font-family: 'OpenRunde', 'Open Runde', -apple-system, BlinkMacSystemFont, sans-serif !important;
		font-size: 13px;
		line-height: 1.35;
		font-weight: 400;
	}

	:global(body.dark-mode) .leaderboard-nudge-text,
	:global(body.coffee-dark-mode) .leaderboard-nudge-text {
		color: #b0b0b0;
	}

	.leaderboard-nudge-text :global(a) {
		color: var(--accent, var(--color-primary, #ff6600));
		text-decoration: underline;
		text-underline-offset: 2px;
		font-weight: 500;
	}

	.leaderboard-nudge-text :global(a:hover) {
		opacity: 0.85;
	}

	.leaderboard-nudge-text :global(code) {
		background: rgba(0, 0, 0, 0.07);
		padding: 1px 5px;
		border-radius: 4px;
		font-size: 12px;
	}

	:global(body.dark-mode) .leaderboard-nudge-text :global(code),
	:global(body.coffee-dark-mode) .leaderboard-nudge-text :global(code) {
		background: rgba(255, 255, 255, 0.1);
	}

	.leaderboard-nudge-actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		align-items: center;
		margin-top: 4px;
	}

	.leaderboard-nudge-btn {
		border: 1px solid var(--color-border-light, rgba(0, 0, 0, 0.2));
		background: transparent;
		color: var(--color-text-primary, #333);
		border-radius: 10px;
		padding: 5px 12px;
		font-family: 'OpenRunde', 'Open Runde', -apple-system, BlinkMacSystemFont, sans-serif !important;
		font-size: 12px;
		font-weight: 600;
		cursor: pointer;
		transition: all 0.18s ease;
	}

	:global(body.dark-mode) .leaderboard-nudge-btn,
	:global(body.coffee-dark-mode) .leaderboard-nudge-btn {
		border-color: rgba(255, 255, 255, 0.22);
		color: #eee;
	}

	.leaderboard-nudge-btn:hover {
		background: rgba(0, 0, 0, 0.05);
	}

	:global(body.dark-mode) .leaderboard-nudge-btn:hover,
	:global(body.coffee-dark-mode) .leaderboard-nudge-btn:hover {
		background: rgba(255, 255, 255, 0.08);
	}

	.leaderboard-nudge-btn-primary {
		background: var(--accent, var(--color-primary, #ff6600)) !important;
		border-color: var(--accent, var(--color-primary, #ff6600)) !important;
		color: #fff !important;
	}

	.leaderboard-nudge-btn-primary:hover {
		filter: brightness(0.92);
		transform: translateY(-1px);
	}

	.nudge-hint {
		margin: 3px 0 0;
		font-family: 'OpenRunde', 'Open Runde', -apple-system, BlinkMacSystemFont, sans-serif !important;
		font-size: 11px;
		color: var(--color-text-muted, #777777);
		line-height: 1.25;
	}

	:global(body.dark-mode) .nudge-hint,
	:global(body.coffee-dark-mode) .nudge-hint {
		color: #999999;
	}

	.nudge-email-input {
		width: 100%;
		margin-top: 6px;
		padding: 6px 10px;
		border-radius: 10px;
		border: 1px solid var(--color-border-light, rgba(0, 0, 0, 0.18));
		background: rgba(255, 255, 255, 0.7);
		color: var(--color-text-primary, #1a1a1a);
		font-family: 'OpenRunde', 'Open Runde', -apple-system, BlinkMacSystemFont, sans-serif !important;
		font-size: 12.5px;
		outline: none;
		box-sizing: border-box;
	}

	.nudge-email-input:focus {
		border-color: var(--accent, var(--color-primary, #ff6600));
	}

	:global(body.dark-mode) .nudge-email-input,
	:global(body.coffee-dark-mode) .nudge-email-input,
	:global(body.amoled-mode) .nudge-email-input {
		background: rgba(255, 255, 255, 0.06);
		border-color: rgba(255, 255, 255, 0.18);
		color: #f5f5f5;
	}

	.nudge-error-text {
		margin: 2px 0 0;
		font-size: 11.5px;
		color: #d9482b;
		line-height: 1.3;
	}

	@keyframes nudgeSlideIn {
		from {
			opacity: 0;
			transform: translateY(16px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@media (max-width: 768px) {
		.leaderboard-nudge-card {
			right: 12px;
			left: 12px;
			bottom: calc(18px + env(safe-area-inset-bottom, 0px));
			width: auto;
			grid-template-columns: 52px 1fr;
			padding: 10px 12px;
			border-radius: 16px;
		}

		.leaderboard-nudge-image {
			width: 44px;
			height: 44px;
		}

		.leaderboard-nudge-text {
			font-size: 12px;
		}
	}
</style>
