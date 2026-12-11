<script lang="ts">
	import { onMount } from "svelte";
	import { goto } from "$app/navigation";
	import { isTauri, isCapacitor, toApiUrl } from "$lib/config/api.js";
	import { desktopUpdateStore } from "$lib/stores.js";
	import { startDesktopUpdateDownload, installDesktopUpdate } from "$lib/utils/desktopUpdater.js";
	import { getLoginUrl, getSignupUrl } from "$lib/utils/app-urls.js";
	import { HugeiconsIcon } from "@hugeicons/svelte";
	import {
		Analytics01Icon,
		ArrowLeft01Icon,
		Book02Icon,
		Cancel01Icon,
		CheckmarkCircle02Icon,
		ComputerIcon,
		Contact01Icon,
		FingerPrintIcon,
		Menu09Icon,
		Moon02Icon,
		Settings02Icon,
		Share01Icon,
		Sun02Icon,
		UserBlock01Icon,
		UserCircleIcon,
		UserIcon
	} from "@hugeicons/core-free-icons";

	type ProductId = "desktop" | "android" | "extension";

	interface ScreenshotItem {
		src: string;
		label: string;
	}

	interface PrivacyCard {
		title: string;
		subtitle: string;
		iconType: "linked" | "unlinked" | "none";
		items: { label: string; iconType: "contact" | "content" | "usage" | "identifiers" | "diagnostics" }[];
	}

	interface ProductMeta {
		id: ProductId;
		name: string;
		shortName: string;
		tagline: string;
		eyebrow: string;
		category: string;
		developer: string;
		compatibility: string;
		compatibilityShort: string;
		languages: string;
		priceLabel: string;
		description: string;
		extendedDescription: string;
		privacyCards: PrivacyCard[];
		screenshots: ScreenshotItem[];
		slotTitles: string[];
	}

	const DESKTOP_SCREENSHOTS: ScreenshotItem[] = [
		{ src: "/assets/app-screenshots/desktop/home.png", label: "Home & Finder" },
		{ src: "/assets/app-screenshots/desktop/selector.png", label: "Subject Selector" },
		{ src: "/assets/app-screenshots/desktop/notebook.png", label: "Notebooks" },
		{ src: "/assets/app-screenshots/desktop/dictionary.png", label: "Offline Dictionary" },
		{ src: "/assets/app-screenshots/desktop/mcp.png", label: "Local MCP Server" },
		{ src: "/assets/app-screenshots/desktop/thinklet.png", label: "Thinklet AI" },
		{ src: "/assets/app-screenshots/desktop/notification.png", label: "Notifications" },
		{ src: "/assets/app-screenshots/desktop/settings.png", label: "Settings" }
	];

	const MOBILE_SCREENSHOTS: ScreenshotItem[] = [
		{ src: "/assets/app-screenshots/mobile/homescreen.jpg", label: "Home & Finder" },
		{ src: "/assets/app-screenshots/mobile/selector.jpg", label: "Subject Selector" },
		{ src: "/assets/app-screenshots/mobile/notebooks.jpg", label: "Notebooks" },
		{ src: "/assets/app-screenshots/mobile/offline.jpg", label: "Offline Vault" },
		{ src: "/assets/app-screenshots/mobile/ai-integrations.jpg", label: "AI Integrations" },
		{ src: "/assets/app-screenshots/mobile/notifications.jpg", label: "Notifications" },
		{ src: "/assets/app-screenshots/mobile/settings-1.jpg", label: "Settings" }
	];

	const EXTENSION_SCREENSHOTS: ScreenshotItem[] = [
		{ src: "/assets/app-screenshots/browser-ext/1.png", label: "ClassPack Overview" },
		{ src: "/assets/app-screenshots/browser-ext/2.png", label: "Quick Capture" },
		{ src: "/assets/app-screenshots/browser-ext/3.png", label: "Bulk PDF Export" },
		{ src: "/assets/app-screenshots/browser-ext/4.png", label: "Subject Sync" },
		{ src: "/assets/app-screenshots/browser-ext/5.png", label: "Course Packs" },
		{ src: "/assets/app-screenshots/browser-ext/6.png", label: "Reader Integration" },
		{ src: "/assets/app-screenshots/browser-ext/7.png", label: "Settings" }
	];

	const PRODUCTS: Record<ProductId, ProductMeta> = {
		desktop: {
			id: "desktop",
			name: "Materio Desktop",
			shortName: "Desktop App",
			tagline: "Native Windows app",
			eyebrow: "WINDOWS DESKTOP",
			category: "Education",
			developer: "Jinansh Mehta",
			compatibility: "Requires Windows 10 or Windows 11 (64-bit).",
			compatibilityShort: "Windows 10+",
			languages: "English",
			priceLabel: "Free",
			description:
				"Materio Desktop bundles its assets locally so it opens without waiting on the server every time, making offline reading more reliable and the overall experience faster.",
			extendedDescription:
				"Save PDF highlights, text, and drawings locally, look up words with Oxford (via Google Dictionary), Wiktionary, or custom dictionary providers, and run a local MCP server directly from your machine—paired with subtle cue sounds.",
			privacyCards: [
				{
					title: "Data Linked to You",
					subtitle: "The following data may be collected and linked to your identity:",
					iconType: "linked",
					items: [
						{ label: "Contact Info", iconType: "contact" },
						{ label: "User Content", iconType: "content" },
						{ label: "Identifiers", iconType: "identifiers" }
					]
				},
				{
					title: "Data Not Linked to You",
					subtitle: "The following data may be collected but it is not linked to your identity:",
					iconType: "unlinked",
					items: [
						{ label: "Usage Data", iconType: "usage" },
						{ label: "Diagnostics", iconType: "diagnostics" }
					]
				}
			],
			screenshots: DESKTOP_SCREENSHOTS,
			slotTitles: []
		},
		android: {
			id: "android",
			name: "Materio for Android",
			shortName: "Android App",
			tagline: "Native Android app",
			eyebrow: "ANDROID",
			category: "Education",
			developer: "Jinansh Mehta",
			compatibility: "Requires Android 5.0 (Lollipop) or later (ARM64).",
			compatibilityShort: "Android 5.0+",
			languages: "English",
			priceLabel: "Free",
			description:
				"Everything from Materio Web, packaged for Android with faster loading times, better offline saving, and cue sounds for an overall smoother experience.",
			extendedDescription:
				"Core assets are stored on your device instead of loading from the server every time, so opening subjects and saving materials for offline reading works noticeably better.",
			privacyCards: [
				{
					title: "Data Linked to You",
					subtitle: "The following data may be collected and linked to your identity:",
					iconType: "linked",
					items: [
						{ label: "Contact Info", iconType: "contact" },
						{ label: "User Content", iconType: "content" },
						{ label: "Identifiers", iconType: "identifiers" }
					]
				},
				{
					title: "Data Not Linked to You",
					subtitle: "The following data may be collected but it is not linked to your identity:",
					iconType: "unlinked",
					items: [
						{ label: "Usage Data", iconType: "usage" },
						{ label: "Diagnostics", iconType: "diagnostics" }
					]
				}
			],
			screenshots: MOBILE_SCREENSHOTS,
			slotTitles: []
		},
		extension: {
			id: "extension",
			name: "ClassPack",
			shortName: "ClassPack",
			tagline: "Browser extension for e-learning",
			eyebrow: "BROWSER EXTENSION",
			category: "Utilities",
			developer: "Jinansh Mehta",
			compatibility: "Works with Google Chrome, Microsoft Edge, Brave & Chromium.",
			compatibilityShort: "Chrome & Edge",
			languages: "English",
			priceLabel: "Free",
			description:
				"Pack every PDF, PPT, and file from your classroom into one ZIP with a single click.",
			extendedDescription:
				"Built for Parul University e-learning, ClassPack collects all course PDFs, presentations, and downloadable classroom files on the page and bundles them into a single organized ZIP archive right in your browser.",
			privacyCards: [
				{
					title: "Data Not Collected",
					subtitle: "The developer does not collect any data from this extension.",
					iconType: "none",
					items: []
				}
			],
			screenshots: EXTENSION_SCREENSHOTS,
			slotTitles: []
		}
	};

	const PRODUCT_ORDER: ProductId[] = ["desktop", "android", "extension"];

	let {
		basePath = "/market",
		initialProduct = null
	}: {
		basePath?: "/market" | "/store";
		initialProduct?: ProductId | null;
	} = $props();

	let selectedProduct = $derived<ProductId | null>(initialProduct);
	let descriptionExpanded = $state(false);
	let copiedShare = $state(false);
	let copiedPcLink = $state(false);
	let isMobileDevice = $state(false);
	let lightboxImage = $state<ScreenshotItem | null>(null);
	let isDark = $state(false);
	let mobileMenuOpen = $state(false);
	let downloadCounts = $state<Record<ProductId, number | null>>({
		desktop: null,
		android: null,
		extension: null
	});

	function installedAppVersion(): string {
		try {
			// @ts-ignore
			const built = typeof __MATERIO_APP_VERSION__ !== "undefined" ? __MATERIO_APP_VERSION__ : null;
			return String((typeof window !== "undefined" && (window as any).__MATERIO_APP_VERSION__) || built || "2.1.0").replace(/^v/, "");
		} catch {
			return "2.1.0";
		}
	}

	function isNewerVersion(remote: string, current: string): boolean {
		const clean = (v: string) => String(v || "").replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
		const r = clean(remote);
		const c = clean(current);
		for (let i = 0; i < Math.max(r.length, c.length); i++) {
			if ((r[i] || 0) !== (c[i] || 0)) return (r[i] || 0) > (c[i] || 0);
		}
		return false;
	}

	let desktopUpdateAvailable = $derived(
		isTauri &&
			($desktopUpdateStore.available ||
				Boolean(
					releaseData.windows.available &&
						releaseData.windows.downloadUrl &&
						isNewerVersion(releaseData.windows.version || releaseData.version, installedAppVersion())
				))
	);

	let androidUpdateAvailable = $derived(
		isCapacitor &&
			Boolean(
				releaseData.android.available &&
					releaseData.android.downloadUrl &&
					isNewerVersion(releaseData.android.version || releaseData.version, installedAppVersion())
			)
	);

	let updateActionError = $state("");

	async function handleInAppDesktopUpdate() {
		updateActionError = "";
		const st = $desktopUpdateStore.status;
		if (st === "downloading" || st === "installing") return;
		if (st === "ready") {
			try {
				await installDesktopUpdate();
			} catch (err: any) {
				updateActionError = err?.message || "Failed to install update";
			}
			return;
		}
		try {
			await startDesktopUpdateDownload({
				downloadUrl: releaseData.windows.downloadUrl || $desktopUpdateStore.downloadUrl || undefined,
				version: releaseData.windows.version || releaseData.version || $desktopUpdateStore.version || undefined
			});
		} catch (err: any) {
			updateActionError = err?.message || "Failed to download update";
		}
	}

	function handleInAppAndroidUpdate() {
		const url = releaseData.android.downloadUrl;
		const ver = releaseData.android.version || releaseData.version || "";
		if (!url) return;
		if (typeof window !== "undefined" && (window as any).AndroidBridge?.downloadAndInstallUpdate) {
			(window as any).AndroidBridge.downloadAndInstallUpdate(url, ver);
			return;
		}
		if (typeof window !== "undefined") {
			window.open(url, "_system");
		}
	}

	let sectionLabel = $derived(basePath === "/store" ? "Store" : "Market");

	function formatDownloadCount(count: number | null): string {
		if (count === null || count === undefined) return "—";
		if (count >= 10000) {
			return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}K`;
		}
		return count.toLocaleString("en-US");
	}

	function trackExtensionDownload() {
		downloadCounts.extension = (downloadCounts.extension ?? 0) + 1;
		fetch("/api/downloads/stats", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ product: "extension" }),
			keepalive: true
		}).catch(() => {});
	}

	function applyDarkMode(next: boolean) {
		isDark = next;
		if (typeof document !== "undefined") {
			document.body.classList.toggle("dark-mode", next);
		}
		try {
			localStorage.setItem("materio_market_dark", next ? "1" : "0");
		} catch {}
	}

	function toggleDarkMode() {
		applyDarkMode(!isDark);
	}

	function getProductUrl(id: ProductId | null): string {
		if (id === "desktop") return `${basePath}/apps/details?id=com.materio.app&platform=windows`;
		if (id === "android") return `${basePath}/apps/details?id=com.materio.app&platform=android`;
		if (id === "extension") return `${basePath}/extension/details/dgpiabmmhalnbgadnlkimhjgllaannld`;
		return basePath;
	}

	let releaseData = $state({
		version: "v2.1.49",
		pub_date: "",
		notes: "",
		windows: {
			name: "Materio_2.1.49_x64-setup.exe",
			version: "v2.1.49",
			available: true,
			downloadUrl:
				"https://github.com/Materioa/core/releases/download/v2.1.49/Materio_2.1.49_x64-setup.exe",
			msiUrl:
				"https://github.com/Materioa/core/releases/download/v2.1.49/Materio_2.1.49_x64_en-US.msi",
			size: "48.5 MB",
			pub_date: "",
			format: "EXE Installer",
			notes: ""
		},
		android: {
			name: "Materio_2.1.49_arm64.apk",
			version: "v2.1.49",
			available: true,
			downloadUrl:
				"https://github.com/Materioa/core/releases/download/v2.1.49/Materio_2.1.49_arm64.apk",
			size: "55.0 MB",
			pub_date: "",
			format: "APK",
			notes: ""
		},
		extension: {
			name: "classpack-1.2.zip",
			version: "v1.2",
			available: true,
			downloadUrl: "/downloads/extension/classpack-1.2.zip",
			size: "770 KB",
			pub_date: "",
			format: "ZIP",
			notes: ""
		}
	});

	function handleLogin() {
		window.location.href = getLoginUrl();
	}

	function handleSignup() {
		window.location.href = getSignupUrl();
	}

	function selectProduct(id: ProductId | null) {
		descriptionExpanded = false;
		copiedShare = false;
		lightboxImage = null;
		if (typeof window !== "undefined") {
			goto(getProductUrl(id), { noScroll: false });
			window.scrollTo({ top: 0, behavior: "smooth" });
		}
	}

	function getReleaseForProduct(id: ProductId) {
		if (id === "desktop") return releaseData.windows;
		if (id === "android") return releaseData.android;
		return releaseData.extension;
	}

	function getDisplayVersion(id: ProductId): string {
		const rel = getReleaseForProduct(id);
		if (id === "extension") {
			return rel.version || "Soon";
		}
		return rel.version || releaseData.version;
	}

	function getDisplaySize(id: ProductId): string {
		const rel = getReleaseForProduct(id);
		if (id === "extension") {
			return rel.size || "Lightweight";
		}
		return rel.size || (id === "desktop" ? "48.5 MB" : "55.0 MB");
	}

	function getDisplaySizeParts(id: ProductId): { value: string; unit: string } {
		const raw = getDisplaySize(id).trim();
		const m = raw.match(/^([\d.,]+)\s*(B|KB|MB|GB|TB)$/i);
		if (m) {
			return { value: m[1], unit: m[2].toUpperCase() };
		}
		return { value: raw, unit: PRODUCTS[id].compatibilityShort };
	}

	function getReleaseNotes(id: ProductId): string {
		const rel = getReleaseForProduct(id);
		if (rel.notes && rel.notes.trim()) return rel.notes.trim();
		if (id !== "extension" && releaseData.notes && releaseData.notes.trim()) {
			return releaseData.notes.trim();
		}
		return "";
	}

	function formatReleaseDate(iso?: string | null): string {
		if (!iso) return "";
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return "";
		return d.toLocaleDateString("en-US", {
			day: "numeric",
			month: "short"
		});
	}

	function parseReleaseLines(raw: string): { type: "heading" | "bullet" | "text"; text: string }[] {
		if (!raw) return [];
		const lines = raw
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter(Boolean);
		return lines.slice(0, 16).map((line) => {
			if (/^#{1,4}\s+/.test(line)) {
				return { type: "heading", text: line.replace(/^#{1,4}\s+/, "") };
			}
			if (/^[-*•]\s+/.test(line)) {
				return {
					type: "bullet",
					text: line.replace(/^[-*•]\s+/, "").replace(/\*\*(.*?)\*\*/g, "$1")
				};
			}
			return { type: "text", text: line.replace(/\*\*(.*?)\*\*/g, "$1") };
		});
	}

	async function shareProduct(id: ProductId) {
		if (typeof window === "undefined") return;
		const shareOrigin =
			isTauri ||
			isCapacitor ||
			window.location.protocol === "tauri:" ||
			window.location.protocol === "capacitor:" ||
			/^(tauri\.localhost|capacitor\.localhost)$/i.test(window.location.hostname)
				? "https://getmaterio.app"
				: window.location.origin;
		const url = `${shareOrigin}${getProductUrl(id)}`;
		try {
			if (navigator.share) {
				await navigator.share({
					title: `${PRODUCTS[id].name} · Materio`,
					text: PRODUCTS[id].tagline,
					url
				});
				return;
			}
			await navigator.clipboard.writeText(url);
			copiedShare = true;
			setTimeout(() => {
				copiedShare = false;
			}, 2000);
		} catch {
			// Ignore cancelled share
		}
	}

	async function openClassPackInBrowser() {
		trackExtensionDownload();
		const targetUrl = "https://getmaterio.app/downloads/extension/classpack-1.2.zip";
		if (typeof window === "undefined") return;
		const w = window as any;
		try {
			if (w.__TAURI__?.core?.invoke) {
				await w.__TAURI__.core.invoke("open_external_url", { url: targetUrl });
				return;
			}
			if (typeof w.__TAURI__?.invoke === "function") {
				await w.__TAURI__.invoke("open_external_url", { url: targetUrl });
				return;
			}
		} catch {}
		window.open(targetUrl, "_blank", "noopener,noreferrer");
	}

	async function sendClassPackToPc() {
		if (typeof window === "undefined") return;
		const url = `https://getmaterio.app${getProductUrl("extension")}`;
		try {
			if (navigator.share) {
				await navigator.share({
					title: "ClassPack · Materio",
					text: "Install ClassPack in Chrome, Edge, or Brave on your PC.",
					url
				});
				return;
			}
		} catch {
			return;
		}
		try {
			await navigator.clipboard.writeText(url);
			copiedPcLink = true;
			setTimeout(() => {
				copiedPcLink = false;
			}, 2000);
		} catch {}
	}

	onMount(() => {
		isMobileDevice =
			isCapacitor ||
			(typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ""));
		if (typeof document !== "undefined") {
			document.body.classList.remove("coffee-mode", "coffee-dark-mode", "home-tab-active");
			document.body.classList.add("landing-active", "landing-page-active");
		}

		try {
			const saved = localStorage.getItem("materio_market_dark");
			if (saved === "1") {
				applyDarkMode(true);
			} else if (saved === null && window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
				applyDarkMode(true);
			} else {
				applyDarkMode(false);
			}
		} catch {}

		fetch(toApiUrl("/api/releases/latest"))
			.then((r) => (r.ok ? r.json() : null))
			.then((d) => {
				if (!d) return;
				if (d.version) releaseData.version = d.version;
				if (d.pub_date) releaseData.pub_date = d.pub_date;
				if (d.notes) releaseData.notes = d.notes;

				if (d.windows) {
					if (d.windows.available !== false && d.windows.downloadUrl) {
						releaseData.windows.downloadUrl = d.windows.downloadUrl;
					}
					if (d.windows.msiUrl) releaseData.windows.msiUrl = d.windows.msiUrl;
					if (d.windows.size) releaseData.windows.size = d.windows.size;
					if (d.windows.name) releaseData.windows.name = d.windows.name;
					if (d.windows.version) releaseData.windows.version = d.windows.version;
					if (d.windows.pub_date) releaseData.windows.pub_date = d.windows.pub_date;
					if (d.windows.notes) releaseData.windows.notes = d.windows.notes;
					if (typeof d.windows.available === "boolean") {
						releaseData.windows.available = d.windows.available;
					}
				}

				if (d.android) {
					if (d.android.available !== false && d.android.downloadUrl) {
						releaseData.android.downloadUrl = d.android.downloadUrl;
					}
					if (d.android.available !== false && d.android.size) {
						releaseData.android.size = d.android.size;
					}
					if (d.android.available !== false && d.android.name) {
						releaseData.android.name = d.android.name;
					}
					if (d.android.available !== false && d.android.version) {
						releaseData.android.version = d.android.version;
					}
					if (d.android.pub_date) releaseData.android.pub_date = d.android.pub_date;
					if (d.android.notes) releaseData.android.notes = d.android.notes;
					if (typeof d.android.available === "boolean") {
						releaseData.android.available = d.android.available;
					}
				}

				if (d.extension && d.extension.available !== false && d.extension.downloadUrl) {
					releaseData.extension.downloadUrl = d.extension.downloadUrl;
					if (d.extension.size) releaseData.extension.size = d.extension.size;
					if (d.extension.name) releaseData.extension.name = d.extension.name;
					if (d.extension.version) releaseData.extension.version = d.extension.version;
					if (d.extension.pub_date) releaseData.extension.pub_date = d.extension.pub_date;
					if (d.extension.notes) releaseData.extension.notes = d.extension.notes;
					releaseData.extension.available = true;
				}
			})
			.catch(() => {});

		fetch(toApiUrl("/api/downloads/stats"))
			.then((r) => (r.ok ? r.json() : null))
			.then((s) => {
				if (!s) return;
				if (typeof s.desktop === "number") downloadCounts.desktop = s.desktop;
				if (typeof s.android === "number") downloadCounts.android = s.android;
				if (typeof s.extension === "number") downloadCounts.extension = s.extension;
			})
			.catch(() => {});

		return () => {
			if (typeof document !== "undefined") {
				document.body.classList.remove("landing-active", "landing-page-active", "dark-mode");
			}
		};
	});
</script>

<svelte:head>
	<title>{selectedProduct ? `${PRODUCTS[selectedProduct].name} · ${sectionLabel}` : `${sectionLabel} · Materio`}</title>
	<meta
		name="description"
		content="Download official Materio apps for Windows Desktop, Android, and Browser Extension. Offline study vault, instant search, and local MCP server."
	/>
	<link rel="canonical" href={`https://getmaterio.app${getProductUrl(selectedProduct)}`} />
	<meta property="og:title" content={`${sectionLabel} · Materio`} />
	<meta
		property="og:description"
		content="Download official Materio apps for Windows Desktop, Android, and Browser Extension."
	/>
	<meta property="og:url" content={`https://getmaterio.app${getProductUrl(selectedProduct)}`} />
	<meta name="twitter:title" content={`${sectionLabel} · Materio`} />
	<meta
		name="twitter:description"
		content="Download official Materio apps for Windows Desktop, Android, and Browser Extension."
	/>
	<link rel="stylesheet" href="/assets/style/landing.css" />
</svelte:head>

<div class="store-shell">
	{#if !isTauri && !isCapacitor}
	<!-- Top Header -->
	<header class="store-header">
		<div class="store-header-inner">
			<a href={isTauri || isCapacitor ? "/home" : "/"} class="store-wordmark">
				<img src="/assets/img/nba7z57r.webp" alt="materio" />
			</a>
			<nav class="store-header-nav">
				<a href={isTauri || isCapacitor ? "/home" : "/"} class="header-link">Home</a>
				<a href="/changelog" class="header-link">Changelog</a>
				<button type="button" onclick={handleLogin} class="header-link-btn">Log in</button>
				<button
					type="button"
					onclick={toggleDarkMode}
					class="theme-icon-btn"
					aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
					title={isDark ? "Light mode" : "Dark mode"}
				>
					<HugeiconsIcon icon={isDark ? Sun02Icon : Moon02Icon} size={18} />
				</button>
				<button type="button" onclick={handleSignup} class="btn-dark-hero header-cta">Get Started</button>
			</nav>

			<div class="store-mobile-actions">
				<button
					type="button"
					onclick={toggleDarkMode}
					class="theme-icon-btn"
					aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
				>
					<HugeiconsIcon icon={isDark ? Sun02Icon : Moon02Icon} size={19} />
				</button>
				<button
					type="button"
					onclick={() => (mobileMenuOpen = true)}
					class="store-menu-btn"
					aria-label="Open menu"
				>
					<HugeiconsIcon icon={Menu09Icon} size={22} />
				</button>
			</div>
		</div>
	</header>

	{#if mobileMenuOpen}
		<div class="market-mobile-overlay" class:is-dark={isDark}>
			<div class="market-mobile-overlay-head">
				<a href="/" class="store-wordmark" onclick={() => (mobileMenuOpen = false)}>
					<img src="/assets/img/nba7z57r.webp" alt="materio" />
				</a>
				<button
					type="button"
					class="store-menu-btn"
					onclick={() => (mobileMenuOpen = false)}
					aria-label="Close menu"
				>
					<HugeiconsIcon icon={Cancel01Icon} size={22} />
				</button>
			</div>
			<nav class="market-mobile-overlay-links">
				<a href="/" onclick={() => (mobileMenuOpen = false)}>Home</a>
				<a href="/changelog" onclick={() => (mobileMenuOpen = false)}>Changelog</a>
				<button
					type="button"
					onclick={() => {
						mobileMenuOpen = false;
						handleLogin();
					}}
				>
					Log in
				</button>
				<button
					type="button"
					onclick={() => {
						mobileMenuOpen = false;
						handleSignup();
					}}
				>
					Get Started
				</button>
			</nav>
		</div>
	{/if}
	{/if}

	<main class="store-canvas">
		{#if selectedProduct === null}
			<!-- ===================== DISCOVER VIEW (EDITORIAL APP STORE) ===================== -->
			<div class="discover-wrap" class:is-in-app={isTauri || isCapacitor}>
				<div class="discover-intro">
					<div class="discover-title-col">
						{#if isTauri || isCapacitor}
							<a href="/home" class="back-btn" style="margin-bottom: 0.5rem; display: inline-flex;">
								<HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
								<span>Back to App</span>
							</a>
						{/if}
						<h1 class="font-heading discover-h1">{sectionLabel}</h1>
					</div>
					<p class="discover-lead">Official Materio apps for Windows, Android, and your browser.</p>
				</div>

				<!-- Featured Today Story: Materio Desktop -->
				<div
					class="story-hero"
					onclick={() => selectProduct("desktop")}
					role="button"
					tabindex="0"
					onkeydown={(e) => e.key === "Enter" && selectProduct("desktop")}
				>
					<div class="story-hero-stage">
						<div class="story-hero-copy">
							<h2 class="font-heading story-hero-title">Built to run natively.</h2>
						</div>

						<div class="story-hero-visual" aria-hidden="true">
							<img src="/assets/app-screenshots/desktop/home.png" alt="" class="desktop-hero-shot" />
						</div>
					</div>

					<div class="story-shelf story-shelf-dark">
						<div class="shelf-app">
							<img src="/assets/app-icons/terracotta.png" alt="Materio Desktop" class="shelf-icon" />
							<div class="shelf-meta">
								<div class="shelf-name">Materio Desktop</div>
								<div class="shelf-sub">Education</div>
							</div>
						</div>
						<span class="shelf-get-btn shelf-get-light">{isTauri ? (desktopUpdateAvailable ? "Update" : "Installed") : "Get"}</span>
					</div>
				</div>

				<!-- 2-Column Editorial Story Cards: Android + ClassPack -->
				<div class="duo-grid">
					<!-- Android Story Card -->
					<div
						class="story-card"
						onclick={() => selectProduct("android")}
						role="button"
						tabindex="0"
						onkeydown={(e) => e.key === "Enter" && selectProduct("android")}
					>
						<div class="story-stage">
							<div class="stage-header">
								<h2 class="font-heading stage-title">The web app,<br />faster on mobile.</h2>
							</div>
							<div class="android-phones-preview" aria-hidden="true">
								<div class="phone-frame phone-left">
									<img src="/assets/app-screenshots/mobile/homescreen.jpg" alt="" class="phone-screen" />
									<img src="/assets/img/xiaomi-18.webp" alt="" class="phone-bezel" />
								</div>
								<div class="phone-frame phone-right">
									<img src="/assets/app-screenshots/mobile/notebooks.jpg" alt="" class="phone-screen" />
									<img src="/assets/img/xiaomi-18.webp" alt="" class="phone-bezel" />
								</div>
							</div>
						</div>

						<div class="story-shelf story-shelf-light">
							<div class="shelf-app">
								<img src="/assets/app-icons/default.png" alt="Materio for Android" class="shelf-icon" />
								<div class="shelf-meta">
									<div class="shelf-name shelf-name-dark">Materio for Android</div>
									<div class="shelf-sub shelf-sub-dark">Education</div>
								</div>
							</div>
							<span class="shelf-get-btn shelf-get-dark">{isMobileDevice ? "Open in PC" : "Get"}</span>
						</div>
					</div>

					<!-- ClassPack Story Card -->
					<div
						class="story-card"
						onclick={() => selectProduct("extension")}
						role="button"
						tabindex="0"
						onkeydown={(e) => e.key === "Enter" && selectProduct("extension")}
					>
						<div class="story-stage">
							<div class="stage-header">
								<h2 class="font-heading stage-title">One click.<br />Every classroom file.</h2>
							</div>
							<div class="ext-preview-wrap" aria-hidden="true">
								<img src="/assets/app-screenshots/browser-ext/1.png" alt="" class="ext-hero-shot" />
							</div>
						</div>

						<div class="story-shelf story-shelf-light">
							<div class="shelf-app">
								<img src="/assets/app-screenshots/browser-ext/icon.png" alt="ClassPack" class="shelf-icon" />
								<div class="shelf-meta">
									<div class="shelf-name shelf-name-dark">ClassPack</div>
									<div class="shelf-sub shelf-sub-dark">Utilities</div>
								</div>
							</div>
							<span class="shelf-get-btn shelf-get-dark">{isMobileDevice ? "Open in PC" : "Get"}</span>
						</div>
					</div>
				</div>
			</div>
		{:else}
			<!-- ===================== DETAILED VIEW ===================== -->
			{@const app = PRODUCTS[selectedProduct]}
			{@const rel = getReleaseForProduct(selectedProduct)}
			{@const notesRaw = getReleaseNotes(selectedProduct)}
			{@const notesLines = parseReleaseLines(notesRaw)}
			{@const releaseDateLabel = formatReleaseDate(rel.pub_date || releaseData.pub_date)}
			{@const otherIds = PRODUCT_ORDER.filter((id) => id !== selectedProduct)}
			{@const sizeParts = getDisplaySizeParts(app.id)}

			<!-- Edge-to-Edge Zoomed + Blurred Icon Hero -->
			<section class="detail-hero-card {app.id === 'desktop' ? 'is-dark-hero' : 'is-light-hero'}">
				<div class="detail-hero-bg" aria-hidden="true">
					<img
						src={app.id === "desktop"
							? "/assets/app-icons/terracotta.png"
							: app.id === "android"
								? "/assets/app-icons/default.png"
								: "/assets/app-screenshots/browser-ext/icon.png"}
						alt=""
					/>
					<div class="detail-hero-veil"></div>
				</div>

				<div class="detail-hero-inner">
					<button type="button" onclick={() => selectProduct(null)} class="back-btn">
						<HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
						<span>All Apps</span>
					</button>

					<div class="detail-hero-content">
						{#if app.id === "desktop"}
							<img src="/assets/app-icons/terracotta.png" alt={app.name} class="detail-hero-img-icon" />
						{:else if app.id === "android"}
							<img src="/assets/app-icons/default.png" alt={app.name} class="detail-hero-img-icon" />
						{:else}
							<img src="/assets/app-screenshots/browser-ext/icon.png" alt={app.name} class="detail-hero-img-icon" />
						{/if}

						<div class="detail-hero-meta">
							<h1 class="font-heading detail-title">{app.name}</h1>
							<p class="detail-tagline">{app.tagline}</p>
							<span class="detail-price">{app.priceLabel}</span>

							<div class="detail-actions">
								{#if isTauri && app.id === "desktop"}
									{#if $desktopUpdateStore.status === "downloading"}
										<button type="button" class="btn-accent-pill" disabled>
											<span>Downloading {$desktopUpdateStore.progress}%</span>
										</button>
									{:else if $desktopUpdateStore.status === "ready"}
										<button type="button" onclick={handleInAppDesktopUpdate} class="btn-accent-pill">
											<span>Install</span>
										</button>
									{:else if $desktopUpdateStore.status === "installing"}
										<button type="button" class="btn-accent-pill" disabled>
											<span>Installing…</span>
										</button>
									{:else if desktopUpdateAvailable}
										<button type="button" onclick={handleInAppDesktopUpdate} class="btn-accent-pill">
											<span>Update</span>
										</button>
									{:else}
										<button type="button" class="btn-accent-pill" disabled>
											<span>Installed</span>
										</button>
									{/if}
								{:else if isCapacitor && app.id === "android"}
									{#if androidUpdateAvailable}
										<button type="button" onclick={handleInAppAndroidUpdate} class="btn-accent-pill">
											<span>Update</span>
										</button>
									{:else}
										<button type="button" class="btn-accent-pill" disabled>
											<span>Installed</span>
										</button>
									{/if}
								{:else if app.id === "extension" && isMobileDevice}
									<button type="button" onclick={sendClassPackToPc} class="btn-accent-pill">
										<span>{copiedPcLink ? "Link Copied" : "Open in PC"}</span>
									</button>
								{:else if app.id === "extension" && isTauri}
									<button type="button" onclick={openClassPackInBrowser} class="btn-accent-pill">
										<span>Get</span>
									</button>
								{:else if rel.available && rel.downloadUrl}
									<a
										href={rel.downloadUrl}
										download={app.id === "extension" ? "classpack-1.2.zip" : undefined}
										onclick={() => app.id === "extension" && trackExtensionDownload()}
										data-sveltekit-reload
										rel="external"
										class="btn-accent-pill"
									>
										<span>Get</span>
									</a>
								{:else if app.id !== "extension"}
									<a href="https://github.com/Materioa/core/releases" target="_blank" rel="noopener noreferrer" class="btn-solid-dark">
										<span>GitHub Releases</span>
									</a>
								{/if}

								{#if app.id === "desktop" && releaseData.windows.msiUrl && !isTauri}
									<a href={releaseData.windows.msiUrl} rel="external" download class="btn-glass-pill">
										MSI Installer
									</a>
								{/if}

								<button type="button" onclick={() => shareProduct(app.id)} class="btn-glass-pill">
									<HugeiconsIcon icon={Share01Icon} size={15} />
									<span>{copiedShare ? "Copied" : "Share"}</span>
								</button>
							</div>
							{#if updateActionError}
								<p class="detail-update-error" role="alert">{updateActionError}</p>
							{/if}
						</div>
					</div>
				</div>
			</section>

			<div class="detail-container">
				<!-- 4-Column Metadata Strip -->
				<div class="meta-strip">
					<div class="meta-cell">
						<span class="meta-kicker">DOWNLOADS</span>
						<span class="meta-val">{formatDownloadCount(downloadCounts[app.id])}</span>
						<span class="meta-foot">{app.id === "desktop" ? "Windows" : app.id === "android" ? "Android" : "Extension"}</span>
					</div>
					<div class="meta-cell">
						<span class="meta-kicker">CATEGORY</span>
						<span class="meta-icon">
							<HugeiconsIcon icon={Book02Icon} size={22} />
						</span>
						<span class="meta-foot">{app.category}</span>
					</div>
					<div class="meta-cell">
						<span class="meta-kicker">DEVELOPER</span>
						<span class="meta-icon">
							<HugeiconsIcon icon={UserIcon} size={22} />
						</span>
						<span class="meta-foot">{app.developer}</span>
					</div>
					<div class="meta-cell">
						<span class="meta-kicker">SIZE</span>
						<span class="meta-val">{sizeParts.value}</span>
						<span class="meta-foot">{sizeParts.unit}</span>
					</div>
				</div>

				<!-- Preview Gallery -->
				<section class="detail-block">
					<h2 class="font-heading block-title">Preview</h2>

					<div class="mobile-screenshots-rail">
						{#each app.screenshots as shot}
							<button
								type="button"
								class={app.id === "android" ? "mobile-shot-card" : "desktop-shot-card"}
								onclick={() => (lightboxImage = shot)}
							>
								<img src={shot.src} alt={shot.label} loading="lazy" />
							</button>
						{/each}
					</div>
				</section>

				<!-- Compatibility + Description -->
				<section class="detail-block hairline-top">
					<div class="compat-line">
						<HugeiconsIcon icon={ComputerIcon} size={17} />
						<span>{app.compatibilityShort}</span>
					</div>

					<div class="desc-wrap">
						<p class="desc-para">{app.description}</p>
						{#if app.id === "extension"}
							<p class="desc-para install-steps-title">How to install in Chrome / Edge / Brave</p>
							<ol class="install-steps-list">
								<li>Open <code>chrome://extensions</code> in your browser and toggle <strong>Developer mode</strong> ON (top right).</li>
								<li>Extract the downloaded <code>classpack-1.2.zip</code> file to a folder.</li>
								<li>Click <strong>Load unpacked</strong> and select the extracted folder.</li>
							</ol>
						{/if}
						{#if descriptionExpanded}
							<p class="desc-para">{app.extendedDescription}</p>
						{/if}
						<button
							type="button"
							onclick={() => (descriptionExpanded = !descriptionExpanded)}
							class="desc-more-btn"
						>
							{descriptionExpanded ? "less" : "more"}
						</button>
					</div>
				</section>

				<!-- What's New (from GitHub release description / commit message) -->
				<section class="detail-block hairline-top">
					<div class="block-head-row">
						<h2 class="font-heading block-title">What’s New</h2>
						<div class="whatsnew-right">
							<span>Version {getDisplayVersion(app.id)}</span>
							{#if releaseDateLabel}
								<span>{releaseDateLabel}</span>
							{/if}
						</div>
					</div>

					{#if notesLines.length > 0}
						<div class="whatsnew-notes">
							{#each notesLines as line}
								{#if line.type === "heading"}
									<div class="wn-heading">{line.text}</div>
								{:else if line.type === "bullet"}
									<div class="wn-bullet"><span>•</span><span>{line.text}</span></div>
								{:else}
									<p class="wn-text">{line.text}</p>
								{/if}
							{/each}
						</div>
					{:else}
						<p class="wn-empty">No release notes published for this build yet.</p>
					{/if}
				</section>

				<!-- Privacy (Apple App Store Style) -->
				<section class="detail-block hairline-top">
					<h2 class="font-heading block-title">{app.id === "extension" ? "Extension Privacy" : "App Privacy"}</h2>
					<p class="block-sub">
						The developer, <strong>{app.developer}</strong>, indicated that the {app.id === "extension" ? "extension’s" : "app’s"} privacy practices may include handling of data as described below. For more information, see the <a href="/privacy" class="inline-accent">developer’s privacy policy</a>.
					</p>

					<div class="privacy-cards-grid {app.privacyCards.length === 1 ? 'is-single' : ''}">
						{#each app.privacyCards as card}
							<div class="apple-privacy-card">
								<div class="apple-privacy-icon">
									{#if card.iconType === "linked"}
										<HugeiconsIcon icon={UserCircleIcon} size={28} />
									{:else if card.iconType === "unlinked"}
										<HugeiconsIcon icon={UserBlock01Icon} size={28} />
									{:else}
										<HugeiconsIcon icon={CheckmarkCircle02Icon} size={28} />
									{/if}
								</div>
								<div class="apple-privacy-title">{card.title}</div>
								<p class="apple-privacy-sub">{card.subtitle}</p>
								{#if card.items.length > 0}
									<div class="apple-privacy-items {card.items.length === 1 ? 'is-one-item' : ''}">
										{#each card.items as item}
											<div class="apple-privacy-item">
												{#if item.iconType === "contact"}
													<HugeiconsIcon icon={Contact01Icon} size={16} />
												{:else if item.iconType === "content"}
													<HugeiconsIcon icon={Book02Icon} size={16} />
												{:else if item.iconType === "usage"}
													<HugeiconsIcon icon={Analytics01Icon} size={16} />
												{:else if item.iconType === "identifiers"}
													<HugeiconsIcon icon={FingerPrintIcon} size={16} />
												{:else}
													<HugeiconsIcon icon={Settings02Icon} size={16} />
												{/if}
												<span>{item.label}</span>
											</div>
										{/each}
									</div>
								{/if}
							</div>
						{/each}
					</div>

					<p class="privacy-footnote">
						Privacy practices may vary based, for example, on the features you use or your age. <a href="/privacy" class="inline-accent">Learn More</a>
					</p>
				</section>

				<!-- Information -->
				<section class="detail-block hairline-top">
					<h2 class="font-heading block-title">Information</h2>
					<div class="info-2col">
						<div class="info-cell">
							<span class="info-k">Developer</span>
							<span class="info-v">{app.developer}</span>
						</div>
						<div class="info-cell">
							<span class="info-k">Publisher</span>
							<span class="info-v">Materio</span>
						</div>
						<div class="info-cell">
							<span class="info-k">Category</span>
							<span class="info-v">{app.category}</span>
						</div>
						<div class="info-cell">
							<span class="info-k">Compatibility</span>
							<span class="info-v">{app.compatibility}</span>
						</div>
						<div class="info-cell">
							<span class="info-k">Languages</span>
							<span class="info-v">{app.languages}</span>
						</div>
						<div class="info-cell">
							<span class="info-k">Version</span>
							<span class="info-v">{getDisplayVersion(app.id)}</span>
						</div>
						<div class="info-cell">
							<span class="info-k">Copyright</span>
							<span class="info-v">© 2026 Materio. All rights reserved.</span>
						</div>
					</div>

					<div class="info-bottom-links">
						<a href="/privacy" class="inline-accent">Privacy Policy ↗</a>
						<a href="/license" class="inline-accent">License Agreement</a>
						{#if app.id !== "extension"}
							<a href="https://github.com/Materioa/core/releases" target="_blank" rel="noopener noreferrer" class="inline-accent">GitHub Releases ↗</a>
						{/if}
					</div>
				</section>

				<!-- You Might Also Like -->
				<section class="detail-block hairline-top">
					<h2 class="font-heading block-title">You Might Also Like</h2>
					<div class="related-row">
						{#each otherIds as otherId}
							{@const other = PRODUCTS[otherId]}
							<div
								class="related-item"
								onclick={() => selectProduct(otherId)}
								role="button"
								tabindex="0"
								onkeydown={(e) => e.key === "Enter" && selectProduct(otherId)}
							>
								{#if otherId === "desktop"}
									<img src="/assets/app-icons/terracotta.png" alt={other.name} class="row-img-icon" />
								{:else if otherId === "android"}
									<img src="/assets/app-icons/default.png" alt={other.name} class="row-img-icon" />
								{:else}
									<img src="/assets/app-screenshots/browser-ext/icon.png" alt={other.name} class="row-img-icon" />
								{/if}
								<div class="related-copy">
									<div class="related-title">{other.name}</div>
									<div class="related-sub">{other.id === "desktop" ? "Windows" : other.id === "android" ? "Android" : "Extension"}</div>
								</div>
							</div>
						{/each}
					</div>
				</section>
			</div>
		{/if}
	</main>

	<!-- Screenshot Lightbox -->
	{#if lightboxImage}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="lightbox-backdrop" onclick={() => (lightboxImage = null)} onkeydown={(e) => e.key === "Escape" && (lightboxImage = null)}>
			<div class="lightbox-dialog" onclick={(e) => e.stopPropagation()}>
				<button type="button" class="lightbox-close" onclick={() => (lightboxImage = null)} aria-label="Close preview">
					<HugeiconsIcon icon={Cancel01Icon} size={20} />
				</button>
				<img src={lightboxImage.src} alt={lightboxImage.label} />
			</div>
		</div>
	{/if}

	<!-- Full-Width Footer -->
	<footer class="w-full pt-16 pb-0 border-t border-cream-200/60 bg-white relative overflow-hidden">
		<div class="w-full max-w-5xl mx-auto px-6 md:px-12 flex flex-col">
			<div class="grid grid-cols-2 md:grid-cols-4 gap-8 md:gap-12 mb-12 text-left">
				<div class="flex flex-col space-y-3.5">
					<h4 class="text-[14px] font-semibold text-neutral-400 tracking-wide mb-2">Product</h4>
					<a href="https://getmaterio.app" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Materio</a>
					<a href="https://room.getmaterio.app" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Insightroom</a>
					<a href="https://chat.getmaterio.app" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Thinklet</a>
					<a href="/connectors" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">MCP Connectors</a>
					<a href="https://getmaterio.app/changelog" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Changelog</a>
				</div>

				<div class="flex flex-col space-y-3.5">
					<h4 class="text-[14px] font-semibold text-neutral-400 tracking-wide mb-2">Resources</h4>
					<a href="https://getmaterio.app/docs" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Docs</a>
					<a href="/search" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Search</a>
					<a href="/store" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Store</a>
					<a href="/#faqs" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">FAQs</a>
				</div>

				<div class="flex flex-col space-y-3.5">
					<h4 class="text-[14px] font-semibold text-neutral-400 tracking-wide mb-2">Company</h4>
					<a href="https://getmaterio.app/whatisthis" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">About</a>
					<a href="https://github.com/Materioa" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Github</a>
					<a href="mailto:hello@getmaterio.app" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Contact</a>
				</div>

				<div class="flex flex-col space-y-3.5">
					<h4 class="text-[14px] font-semibold text-neutral-400 tracking-wide mb-2">Legal</h4>
					<a href="https://getmaterio.app/privacy" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Privacy</a>
					<a href="https://getmaterio.app/terms" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Terms</a>
					<a href="https://getmaterio.app/cookies" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Cookies</a>
					<a href="https://getmaterio.app/license" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">License</a>
				</div>
			</div>

			<div class="flex flex-col sm:flex-row items-center justify-between py-6 border-t border-cream-200/40 text-neutral-400 text-xs gap-4 sm:gap-0 z-10">
				<div>
					© 2026 <span class="mx-1 text-neutral-300">|</span>Designed in India
				</div>
				<div class="flex items-center space-x-2">
					<span class="relative flex h-2 w-2">
						<span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
						<span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
					</span>
					<span class="font-semibold text-[13px] text-emerald-700/90">All systems operational</span>
				</div>
			</div>

			<div
				class="w-full flex justify-center pointer-events-none select-none overflow-hidden mt-6 mb-[-36px] md:mb-[-72px]"
				style="mask-image: linear-gradient(to bottom, oklch(0 0 0 / 0.28) 0%, oklch(0 0 0 / 0) 100%); -webkit-mask-image: linear-gradient(to bottom, oklch(0 0 0 / 0.28) 0%, oklch(0 0 0 / 0) 100%);"
			>
				<img src="/assets/img/materio_new_bk.svg" alt="materio watermark" class="w-[500px] sm:w-[700px] md:w-[900px] max-w-none h-auto" />
			</div>
		</div>
	</footer>
</div>

<style>
	:global(body.landing-active) {
		font-family: "OpenRunde", "Open Runde", -apple-system, BlinkMacSystemFont, sans-serif !important;
		background-color: #fcfcf9;
		color: #1c1917;
		margin: 0;
	}

	:global(h1),
	:global(h2),
	:global(h3),
	:global(.font-heading) {
		font-family: "Quadrant", "Quadrant Notepad", Georgia, serif !important;
	}

	:global(html),
	:global(body) {
		scrollbar-width: thin;
		scrollbar-color: rgba(120, 113, 108, 0.25) transparent;
	}
	:global(html)::-webkit-scrollbar,
	:global(body)::-webkit-scrollbar {
		width: 5px;
		height: 5px;
	}
	:global(html)::-webkit-scrollbar-track,
	:global(body)::-webkit-scrollbar-track {
		background: transparent;
	}
	:global(html)::-webkit-scrollbar-thumb,
	:global(body)::-webkit-scrollbar-thumb {
		background: rgba(120, 113, 108, 0.28);
		border-radius: 999px;
	}
	:global(body.dark-mode)::-webkit-scrollbar-thumb {
		background: rgba(255, 255, 255, 0.18);
	}

	.store-shell {
		width: 100%;
		min-height: 100vh;
		background: #fcfcf9;
		display: flex;
		flex-direction: column;
		overflow-x: clip;
	}

	/* Top Header */
	.store-header {
		position: sticky;
		top: 0;
		z-index: 40;
		width: 100%;
		background: rgba(252, 252, 249, 0.88);
		backdrop-filter: blur(14px);
		-webkit-backdrop-filter: blur(14px);
		border-bottom: 1px solid rgba(231, 227, 216, 0.7);
	}
	.store-header-inner {
		width: 100%;
		padding: 0 1.5rem;
		height: 64px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		box-sizing: border-box;
	}
	@media (min-width: 768px) {
		.store-header-inner {
			padding: 0 3rem;
		}
	}
	.store-wordmark img {
		height: 28px;
		width: auto;
	}
	@media (min-width: 768px) {
		.store-wordmark img {
			height: 32px;
		}
	}
	.store-header-nav {
		display: none;
		align-items: center;
		gap: 1.25rem;
	}
	@media (min-width: 640px) {
		.store-header-nav {
			display: flex;
		}
	}
	.store-mobile-actions {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	@media (min-width: 640px) {
		.store-mobile-actions {
			display: none;
		}
	}
	.store-menu-btn {
		border: 0;
		background: transparent;
		padding: 0.35rem;
		color: #44403c;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
	}
	:global(body.dark-mode) .store-menu-btn {
		color: #e7e5e4;
	}

	/* Landing-style Fullscreen Mobile Menu Overlay */
	.market-mobile-overlay {
		position: fixed;
		inset: 0;
		z-index: 70;
		background: rgba(252, 252, 249, 0.98);
		backdrop-filter: blur(18px);
		-webkit-backdrop-filter: blur(18px);
		display: flex;
		flex-direction: column;
	}
	.market-mobile-overlay.is-dark {
		background: rgba(18, 18, 18, 0.98);
	}
	.market-mobile-overlay-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1.05rem 1rem;
	}
	.market-mobile-overlay-links {
		display: flex;
		flex-direction: column;
		margin-top: 0.5rem;
	}
	.market-mobile-overlay-links a,
	.market-mobile-overlay-links button {
		padding: 1.15rem 1.5rem;
		border: 0;
		border-top: 1px solid rgba(231, 227, 216, 0.7);
		background: transparent;
		text-align: left;
		font-family: "Quadrant", "Quadrant Notepad", Georgia, serif;
		font-size: 1.55rem;
		color: #ff5400;
		text-decoration: none;
		cursor: pointer;
	}
	.market-mobile-overlay.is-dark .market-mobile-overlay-links a,
	.market-mobile-overlay.is-dark .market-mobile-overlay-links button {
		border-top-color: rgba(255, 255, 255, 0.09);
	}

	.header-link,
	.header-link-btn {
		font-size: 0.875rem;
		font-weight: 600;
		color: #57534e;
		background: none;
		border: 0;
		padding: 0;
		text-decoration: none;
		cursor: pointer;
		white-space: nowrap;
	}
	.header-link:hover,
	.header-link-btn:hover {
		color: #121212;
	}
	.header-cta {
		padding: 0.55rem 1.15rem;
		border-radius: 14px;
		font-size: 0.85rem;
		font-weight: 600;
		color: #ffffff;
		cursor: pointer;
		white-space: nowrap;
	}

	.store-canvas {
		flex: 1 0 auto;
		height: auto !important;
		width: 100%;
	}

	/* ===================== DISCOVER VIEW ===================== */
	.discover-wrap {
		padding: 1.5rem 1rem 3.5rem;
		max-width: 1040px;
		width: 100%;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: 1.15rem;
		box-sizing: border-box;
	}
	@media (min-width: 640px) {
		.discover-wrap {
			padding: 2.25rem 1.25rem 5rem;
			gap: 1.35rem;
		}
	}
	.discover-wrap.is-in-app {
		padding-top: 2.25rem;
	}
	.discover-title-col {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
	}
	.discover-intro {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding-bottom: 1rem;
		border-bottom: 1px solid #e7e3d8;
	}
	@media (min-width: 720px) {
		.discover-wrap.is-in-app {
		padding-top: 2.25rem;
	}
	.discover-title-col {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
	}
	.discover-intro {
			flex-direction: row;
			align-items: flex-end;
			justify-content: space-between;
			gap: 2rem;
		}
	}
	.discover-h1 {
		font-size: 2.1rem;
		line-height: 1.05;
		font-weight: 600;
		color: #121212;
		margin: 0;
	}
	@media (min-width: 640px) {
		.discover-h1 {
			font-size: 2.65rem;
		}
	}
	.discover-lead {
		font-size: 0.94rem;
		color: #78716c;
		margin: 0;
		max-width: 24rem;
		line-height: 1.45;
	}

	/* Featured Today Hero Card (Matte Obsidian, Zero Gradients) */
	.story-hero {
		position: relative;
		overflow: hidden;
		border-radius: 14px;
		background: #141413;
		box-shadow: 0 20px 44px -22px rgba(20, 20, 19, 0.35);
		cursor: pointer;
		display: flex;
		flex-direction: column;
		transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.25s ease;
	}
	.story-hero:hover {
		transform: translateY(-2px);
		box-shadow: 0 26px 52px -22px rgba(20, 20, 19, 0.42);
	}
	.story-hero-stage {
		display: grid;
		grid-template-columns: 1fr;
		gap: 1.5rem;
		padding: 1.9rem 1.5rem 0;
		align-items: end;
		overflow: hidden;
	}
	@media (min-width: 760px) {
		.story-hero-stage {
			grid-template-columns: 0.82fr 1.18fr;
			padding: 2.75rem 0 0 2.75rem;
			gap: 2rem;
			min-height: 310px;
			align-items: center;
		}
	}
	.story-hero-copy {
		padding-bottom: 0.25rem;
	}
	@media (min-width: 760px) {
		.story-hero-copy {
			padding-bottom: 2.5rem;
		}
	}
	.story-hero-title {
		font-size: 1.95rem;
		line-height: 1.04;
		letter-spacing: -0.025em;
		font-weight: 600;
		color: #ffffff;
		margin: 0;
	}
	@media (min-width: 640px) {
		.story-hero-title {
			font-size: 2.65rem;
		}
	}
	.story-hero-visual {
		position: relative;
		align-self: end;
	}
	.desktop-hero-shot {
		width: 100%;
		border-radius: 14px 14px 0 0;
		border: 1px solid rgba(255, 255, 255, 0.14);
		border-bottom: 0;
		box-shadow: 0 24px 56px rgba(0, 0, 0, 0.55);
		object-fit: cover;
		object-position: top left;
		display: block;
		transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1);
	}
	@media (min-width: 760px) {
		.desktop-hero-shot {
			width: 106%;
			max-width: none;
			border-radius: 14px 0 0 0;
			border-right: 0;
			margin-top: 0.5rem;
		}
	}
	.story-hero:hover .desktop-hero-shot {
		transform: translateY(-4px);
	}

	/* App Store Shelf Bar */
	.story-shelf {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.85rem;
		padding: 0.9rem 1.25rem;
	}
	@media (min-width: 640px) {
		.story-shelf {
			padding: 1rem 1.6rem;
		}
	}
	.story-shelf-dark {
		background: #1c1c1a;
		border-top: 1px solid rgba(255, 255, 255, 0.08);
	}
	.story-shelf-light {
		background: #ffffff;
		border-top: 1px solid rgba(28, 25, 23, 0.06);
	}
	.shelf-app {
		display: flex;
		align-items: center;
		gap: 0.8rem;
		min-width: 0;
		flex: 1;
	}
	.shelf-icon {
		width: 44px;
		height: 44px;
		border-radius: 11px;
		object-fit: cover;
		border: 1px solid rgba(0, 0, 0, 0.08);
		flex-shrink: 0;
		background: #ffffff;
	}
	.shelf-meta {
		min-width: 0;
	}
	.shelf-name {
		font-size: 0.94rem;
		font-weight: 700;
		color: #ffffff;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.shelf-name-dark {
		color: #121212;
	}
	.shelf-sub {
		font-size: 0.78rem;
		color: rgba(255, 255, 255, 0.58);
		margin-top: 0.1rem;
	}
	.shelf-sub-dark {
		color: #78716c;
	}
	.shelf-get-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0.42rem 1.25rem;
		border-radius: 999px;
		font-size: 0.84rem;
		font-weight: 700;
		flex-shrink: 0;
		transition: transform 0.15s ease, background 0.15s ease, color 0.15s ease;
	}
	.story-hero:hover .shelf-get-light {
		background: #ff5400;
		color: #ffffff;
	}
	.story-card:hover .shelf-get-dark {
		background: #ff5400;
		color: #ffffff;
	}
	.shelf-get-light {
		background: #ffffff;
		color: #121212;
	}
	.shelf-get-dark {
		background: #f2efe7;
		color: #ff5400;
	}

	/* 2-Col Editorial Story Cards */
	.duo-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 1.35rem;
	}
	@media (min-width: 720px) {
		.duo-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	.story-card {
		border-radius: 16px;
		overflow: hidden;
		background: #ffffff;
		border: 1px solid rgba(28, 25, 23, 0.06);
		box-shadow: 0 14px 34px -20px rgba(28, 25, 23, 0.16);
		display: flex;
		flex-direction: column;
		cursor: pointer;
		transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.25s ease;
	}
	.story-card:hover {
		transform: translateY(-2px);
		box-shadow: 0 22px 44px -20px rgba(28, 25, 23, 0.22);
	}
	.story-stage {
		position: relative;
		overflow: hidden;
		padding: 1.45rem 1.25rem 0;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 1.15rem;
		min-height: 265px;
		background: #efede6;
	}
	@media (min-width: 640px) {
		.story-stage {
			padding: 2rem 2rem 0;
			gap: 1.35rem;
			min-height: 335px;
		}
	}
	.stage-header {
		position: relative;
	}
	.stage-title {
		font-size: 1.5rem;
		line-height: 1.08;
		letter-spacing: -0.02em;
		font-weight: 600;
		color: #121212;
		margin: 0;
	}
	@media (min-width: 640px) {
		.stage-title {
			font-size: 1.75rem;
		}
	}

	/* Android Real Phone Screenshots in Xiaomi 18 Frame */
	.android-phones-preview {
		display: flex;
		align-items: flex-end;
		justify-content: center;
		gap: 0.65rem;
		height: 190px;
	}
	.phone-frame {
		position: relative;
		flex-shrink: 0;
		width: 116px;
		aspect-ratio: 1439 / 3000;
		filter: drop-shadow(0 14px 28px rgba(28, 25, 23, 0.22));
		transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1);
	}
	.phone-screen {
		position: absolute;
		top: 1.4%;
		left: 3%;
		width: 93.2%;
		height: 97.2%;
		object-fit: cover;
		object-position: top center;
		border-radius: 22px;
		background: #000000;
		display: block;
	}
	.phone-bezel {
		position: relative;
		z-index: 2;
		width: 100%;
		height: 100%;
		display: block;
		pointer-events: none;
	}
	.phone-left {
		margin-bottom: -62px;
	}
	.phone-right {
		margin-bottom: -88px;
	}
	.story-card:hover .phone-left {
		transform: translateY(-4px);
	}
	.story-card:hover .phone-right {
		transform: translateY(-2px);
	}
	@media (min-width: 480px) {
		.android-phones-preview {
			gap: 0.9rem;
			height: 225px;
		}
		.phone-frame {
			width: 148px;
		}
		.phone-left {
			margin-bottom: -86px;
		}
		.phone-right {
			margin-bottom: -112px;
		}
	}

	/* Extension Real Screenshot Preview on Story Stage */
	.ext-preview-wrap {
		display: flex;
		align-items: flex-end;
		justify-content: center;
		height: 185px;
	}
	.ext-hero-shot {
		width: 100%;
		height: 176px;
		border-radius: 12px 12px 0 0;
		border: 1px solid rgba(28, 25, 23, 0.1);
		border-bottom: 0;
		box-shadow: 0 14px 32px rgba(28, 25, 23, 0.14);
		object-fit: cover;
		object-position: top center;
		display: block;
		transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1);
	}
	@media (min-width: 480px) {
		.ext-preview-wrap {
			height: 215px;
		}
		.ext-hero-shot {
			height: 204px;
		}
	}
	.story-card:hover .ext-hero-shot {
		transform: translateY(-4px);
	}

	/* Shared Detail Buttons */
	.btn-solid-dark {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.6rem 1.15rem;
		border-radius: 999px;
		background: #1c1917;
		color: #ffffff !important;
		font-size: 0.85rem;
		font-weight: 600;
		text-decoration: none;
		border: 0;
		cursor: pointer;
		transition: background 0.15s ease;
	}
	.btn-solid-dark:hover {
		background: #ff5400;
	}
	.btn-accent-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.5rem 1rem;
		border-radius: 999px;
		background: #ff5400;
		color: #ffffff !important;
		font-size: 0.8rem;
		font-weight: 700;
		text-decoration: none;
		white-space: nowrap;
		box-shadow: 0 6px 18px rgba(255, 84, 0, 0.24);
	}
	@media (min-width: 640px) {
		.btn-accent-pill {
			gap: 0.45rem;
			padding: 0.62rem 1.25rem;
			font-size: 0.86rem;
		}
	}
	.btn-accent-pill:hover {
		background: #e04a00;
	}

	/* ===================== DETAILED VIEW ===================== */
	.detail-container {
		max-width: 1040px;
		width: 100%;
		margin: 0 auto;
		padding: 0 1rem 3.5rem;
		display: flex;
		flex-direction: column;
		gap: 1.35rem;
		box-sizing: border-box;
	}
	@media (min-width: 640px) {
		.detail-container {
			padding: 0 1.25rem 5rem;
			gap: 1.75rem;
		}
	}
	.back-btn {
		align-self: flex-start;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		background: none;
		border: 0;
		padding: 0;
		font-size: 0.88rem;
		font-weight: 600;
		color: #ff5400;
		cursor: pointer;
		transition: opacity 0.15s ease;
	}
	.back-btn:hover {
		opacity: 0.78;
	}
	.is-dark-hero .back-btn {
		color: rgba(255, 255, 255, 0.88);
	}
	:global(body.dark-mode) .is-light-hero .back-btn {
		color: rgba(255, 255, 255, 0.88);
	}
	.detail-hero-card {
		position: relative;
		width: 100%;
		overflow: hidden;
		background: #f5f4ef;
		border-bottom: 1px solid rgba(0, 0, 0, 0.08);
	}
	.detail-hero-card.is-dark-hero {
		background: #1c1410;
		border-bottom-color: rgba(255, 255, 255, 0.08);
	}
	.detail-hero-inner {
		position: relative;
		z-index: 1;
		max-width: 1040px;
		width: 100%;
		margin: 0 auto;
		padding: 1.1rem 1rem 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 1.05rem;
		box-sizing: border-box;
	}
	@media (min-width: 640px) {
		.detail-hero-inner {
			padding: 1.35rem 1.25rem 2.15rem;
			gap: 1.35rem;
		}
	}
	.detail-hero-bg {
		position: absolute;
		inset: 0;
		overflow: hidden;
		z-index: 0;
		pointer-events: none;
	}
	.detail-hero-bg img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		transform: scale(2.15) translate(16%, -4%);
		filter: blur(24px) saturate(1.25);
	}
	.detail-hero-veil {
		position: absolute;
		inset: 0;
	}
	.is-dark-hero .detail-hero-veil {
		background: rgba(18, 14, 12, 0.14);
	}
	.is-light-hero .detail-hero-veil {
		background: rgba(255, 255, 255, 0.22);
	}
	.detail-hero-content {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		align-items: flex-start;
	}
	@media (min-width: 640px) {
		.detail-hero-content {
			flex-direction: row;
			align-items: center;
			gap: 1.75rem;
		}
	}
	.is-dark-hero .detail-title {
		color: #ffffff;
	}
	.is-dark-hero .detail-tagline {
		color: rgba(255, 255, 255, 0.86);
	}
	.is-dark-hero .detail-price {
		color: rgba(255, 255, 255, 0.74);
	}
	.btn-glass-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.48rem 0.85rem;
		border-radius: 999px;
		font-size: 0.8rem;
		font-weight: 600;
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
		border: 1px solid rgba(0, 0, 0, 0.12);
		background: rgba(255, 255, 255, 0.55);
		color: #1c1917;
		backdrop-filter: blur(8px);
	}
	@media (min-width: 640px) {
		.btn-glass-pill {
			gap: 0.4rem;
			padding: 0.58rem 1.05rem;
			font-size: 0.85rem;
		}
	}
	.is-dark-hero .btn-glass-pill {
		border-color: rgba(255, 255, 255, 0.24);
		background: rgba(255, 255, 255, 0.18);
		color: #ffffff;
	}
	.detail-hero-img-icon {
		width: 64px;
		height: 64px;
		flex-shrink: 0;
		object-fit: cover;
		border-radius: 16px;
		border: 1.5px solid rgba(28, 25, 23, 0.14);
		box-shadow: 0 10px 24px rgba(28, 25, 23, 0.14);
	}
	@media (min-width: 640px) {
		.detail-hero-img-icon {
			width: 96px;
			height: 96px;
			border-radius: 22px;
		}
	}
	.is-dark-hero .detail-hero-img-icon {
		border-color: rgba(255, 255, 255, 0.24);
	}
	.row-img-icon {
		width: 50px;
		height: 50px;
		flex-shrink: 0;
		object-fit: cover;
		border-radius: 13px;
		border: 1px solid rgba(28, 25, 23, 0.12);
		background: #ffffff;
		box-shadow: 0 4px 10px rgba(28, 25, 23, 0.1);
	}
	.detail-hero-meta {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
	}
	.detail-title {
		font-size: 1.45rem;
		line-height: 1.1;
		font-weight: 600;
		color: #121212;
		margin: 0;
	}
	@media (min-width: 640px) {
		.detail-title {
			font-size: 2rem;
		}
	}
	.detail-tagline {
		font-size: 0.96rem;
		color: #57534e;
		margin: 0.3rem 0 0;
	}
	.detail-price {
		font-size: 0.8rem;
		font-weight: 600;
		color: #78716c;
		margin-top: 0.35rem;
	}
	.detail-actions {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		gap: 0.45rem;
		margin-top: 0.9rem;
	}
	@media (min-width: 640px) {
		.detail-actions {
			flex-wrap: wrap;
			gap: 0.6rem;
			margin-top: 1rem;
		}
	}

	/* 4-Col Metadata Strip (Always 1 Row) */
	.meta-strip {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0;
		padding: 0.85rem 0;
		border-bottom: 1px solid #e7e3d8;
	}
	@media (min-width: 640px) {
		.meta-strip {
			padding: 1.1rem 0;
		}
	}
	.meta-cell {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.2rem;
		padding: 0 0.25rem;
		min-width: 0;
	}
	.meta-cell + .meta-cell {
		border-left: 1px solid #e7e3d8;
	}
	.meta-kicker {
		font-size: 0.58rem;
		font-weight: 700;
		letter-spacing: 0.05em;
		color: #8c877d;
	}
	.meta-val {
		font-size: 0.92rem;
		font-weight: 700;
		color: #292524;
		white-space: nowrap;
	}
	.meta-icon {
		color: #44403c;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 20px;
	}
	.meta-foot {
		font-size: 0.66rem;
		color: #78716c;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 100%;
	}
	@media (min-width: 640px) {
		.meta-cell {
			gap: 0.25rem;
			padding: 0 0.5rem;
		}
		.meta-kicker {
			font-size: 0.68rem;
			letter-spacing: 0.06em;
		}
		.meta-val {
			font-size: 1.2rem;
		}
		.meta-icon {
			height: 24px;
		}
		.meta-foot {
			font-size: 0.75rem;
		}
	}

	/* Mobile Screenshots Rail */
	.mobile-screenshots-rail {
		display: flex;
		gap: 1rem;
		overflow-x: auto;
		padding-bottom: 0.5rem;
		scroll-snap-type: x proximity;
		scrollbar-width: none;
		-ms-overflow-style: none;
	}
	.mobile-screenshots-rail::-webkit-scrollbar {
		display: none;
	}
	.mobile-shot-card {
		flex: 0 0 auto;
		width: 150px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
		background: none;
		border: 0;
		padding: 0;
		cursor: pointer;
		scroll-snap-align: start;
	}
	@media (min-width: 640px) {
		.mobile-shot-card {
			width: 190px;
		}
	}
	.desktop-shot-card {
		flex: 0 0 auto;
		width: 280px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
		background: none;
		border: 0;
		padding: 0;
		cursor: pointer;
		scroll-snap-align: start;
	}
	@media (min-width: 640px) {
		.desktop-shot-card {
			width: 360px;
		}
	}
	.desktop-shot-card img {
		width: 100%;
		aspect-ratio: 16 / 10;
		object-fit: cover;
		object-position: top;
		border-radius: 12px;
		border: 1px solid #e5e0d5;
		box-shadow: 0 8px 22px rgba(28, 25, 23, 0.08);
		transition: transform 0.2s ease;
	}
	.desktop-shot-card:hover img {
		transform: translateY(-3px);
	}
	.mobile-shot-card img {
		width: 100%;
		aspect-ratio: 9 / 19.5;
		object-fit: cover;
		border-radius: 12px;
		border: 1px solid #e5e0d5;
		box-shadow: 0 8px 22px rgba(28, 25, 23, 0.08);
		transition: transform 0.2s ease;
	}
	.mobile-shot-card:hover img {
		transform: translateY(-3px);
	}

	/* Install Steps (plain typography, no card) */
	.install-steps-title {
		font-weight: 600;
		color: #1c1917;
		margin-top: 0.25rem;
	}
	.install-steps-list {
		margin: 0;
		padding-left: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.92rem;
		line-height: 1.6;
		color: #292524;
		max-width: 78ch;
	}
	.install-steps-list code {
		font-family: "Berkeley Mono", "Cascadia Mono", ui-monospace, monospace;
		font-size: 0.8em;
		background: rgba(0, 0, 0, 0.05);
		padding: 0.1rem 0.35rem;
		border-radius: 5px;
		color: #121212;
	}

	/* Detail Sections */
	.detail-block {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}
	.hairline-top {
		border-top: 1px solid #e7e3d8;
		padding-top: 1.4rem;
	}
	.compat-line {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.86rem;
		font-weight: 600;
		color: #44403c;
	}
	.desc-wrap {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.desc-para {
		font-size: 0.92rem;
		line-height: 1.6;
		color: #292524;
		margin: 0;
		max-width: 78ch;
	}
	.desc-more-btn {
		align-self: flex-start;
		background: none;
		border: 0;
		padding: 0;
		font-size: 0.86rem;
		font-weight: 600;
		color: #ff5400;
		cursor: pointer;
	}
	.block-head-row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
	}
	.block-title {
		font-size: 1.3rem;
		font-weight: 600;
		color: #121212;
		margin: 0;
	}
	.block-sub {
		font-size: 0.88rem;
		color: #57534e;
		margin: 0;
	}
	.inline-accent {
		color: #ff5400;
		font-weight: 500;
		text-decoration: none;
	}
	.inline-accent:hover {
		text-decoration: underline;
	}

	/* What's New */
	.whatsnew-right {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		font-size: 0.82rem;
		color: #78716c;
		line-height: 1.4;
	}
	.whatsnew-notes {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		max-width: 78ch;
	}
	.wn-heading {
		font-size: 0.92rem;
		font-weight: 700;
		color: #1c1917;
		margin-top: 0.25rem;
	}
	.wn-bullet {
		display: flex;
		gap: 0.5rem;
		font-size: 0.9rem;
		line-height: 1.5;
		color: #292524;
	}
	.wn-text {
		font-size: 0.9rem;
		line-height: 1.55;
		color: #292524;
		margin: 0;
	}
	.wn-empty {
		font-size: 0.88rem;
		color: #78716c;
		margin: 0;
	}

	/* App Privacy (Apple App Store Style) */
	.privacy-cards-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 1rem;
		margin-top: 0.25rem;
	}
	@media (min-width: 640px) {
		.privacy-cards-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.privacy-cards-grid.is-single {
			grid-template-columns: minmax(0, 460px);
		}
	}
	.apple-privacy-card {
		background: #f4f2ec;
		border-radius: 16px;
		padding: 1.5rem 1.35rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.5rem;
	}
	.apple-privacy-icon {
		color: #ff5400;
		display: flex;
		margin-bottom: 0.1rem;
	}
	.apple-privacy-title {
		font-size: 1rem;
		font-weight: 700;
		color: #121212;
	}
	.apple-privacy-sub {
		font-size: 0.84rem;
		line-height: 1.45;
		color: #57534e;
		margin: 0;
		max-width: 34ch;
	}
	.apple-privacy-items {
		display: grid;
		grid-template-columns: repeat(2, auto);
		justify-content: center;
		gap: 0.7rem 1.5rem;
		margin-top: 0.65rem;
		text-align: left;
	}
	@media (min-width: 480px) {
		.apple-privacy-items {
			gap: 0.75rem 2.25rem;
		}
	}
	.apple-privacy-items.is-one-item {
		grid-template-columns: auto;
	}
	.apple-privacy-item {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.86rem;
		font-weight: 500;
		color: #1c1917;
	}
	.privacy-footnote {
		font-size: 0.82rem;
		color: #78716c;
		margin: 0.15rem 0 0;
		line-height: 1.45;
	}

	/* Information Grid */
	.info-2col {
		display: grid;
		grid-template-columns: 1fr;
		gap: 1.15rem 2.5rem;
	}
	@media (min-width: 640px) {
		.info-2col {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	.info-cell {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}
	.info-k {
		font-size: 0.78rem;
		color: #78716c;
	}
	.info-v {
		font-size: 0.9rem;
		font-weight: 500;
		color: #1c1917;
	}
	.info-bottom-links {
		display: flex;
		flex-direction: column;
		margin-top: 0.5rem;
		border-top: 1px solid #e7e3d8;
		font-size: 0.92rem;
	}
	.info-bottom-links a {
		display: block;
		padding: 0.85rem 0;
		border-bottom: 1px solid #e7e3d8;
	}
	@media (min-width: 640px) {
		.info-bottom-links {
			flex-direction: row;
			flex-wrap: wrap;
			justify-content: center;
			gap: 1.5rem;
			margin-top: 0;
			padding-top: 0.75rem;
			border-top: 0;
			font-size: 0.84rem;
		}
		.info-bottom-links a {
			display: inline;
			padding: 0;
			border-bottom: 0;
		}
	}

	/* You Might Also Like */
	.related-row {
		display: grid;
		grid-template-columns: 1fr;
		gap: 1rem;
	}
	@media (min-width: 640px) {
		.related-row {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	.related-item {
		display: flex;
		align-items: center;
		gap: 0.85rem;
		padding: 0.5rem 0;
		cursor: pointer;
	}
	.related-item:hover .related-title {
		color: #ff5400;
	}
	.related-title {
		font-size: 0.95rem;
		font-weight: 600;
		color: #121212;
		transition: color 0.15s ease;
	}
	.related-sub {
		font-size: 0.8rem;
		color: #78716c;
	}

	/* Lightbox */
	.lightbox-backdrop {
		position: fixed;
		inset: 0;
		z-index: 80;
		background: rgba(18, 18, 18, 0.82);
		backdrop-filter: blur(8px);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1.5rem;
	}
	.lightbox-dialog {
		position: relative;
		max-height: 90vh;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
	}
	.lightbox-dialog img {
		max-height: 78vh;
		max-width: calc(100vw - 2.5rem);
		width: auto;
		object-fit: contain;
		border-radius: 12px;
		box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
	}
	.lightbox-close {
		position: absolute;
		top: 10px;
		right: 10px;
		width: 36px;
		height: 36px;
		border-radius: 999px;
		border: 0;
		background: #ffffff;
		color: #121212;
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		box-shadow: 0 6px 16px rgba(0, 0, 0, 0.25);
	}
	@media (min-width: 640px) {
		.lightbox-close {
			top: -14px;
			right: -14px;
		}
	}

	:global(body.landing-active::before),
	:global(body.landing-active::after) {
		display: none !important;
		content: none !important;
	}

	.theme-icon-btn {
		background: none;
		border: 0;
		padding: 0.3rem;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: #57534e;
		cursor: pointer;
		transition: color 0.15s ease;
	}
	.theme-icon-btn:hover {
		color: #121212;
	}

	/* ===================== DARK MODE ===================== */
	:global(body.landing-active.dark-mode) {
		background-color: #111110;
		color: #f5f5f4;
	}
	:global(body.dark-mode) .store-shell {
		background: #111110;
	}
	:global(body.dark-mode) .store-header {
		background: rgba(17, 17, 16, 0.88);
		border-bottom-color: rgba(255, 255, 255, 0.08);
	}
	:global(body.dark-mode) .header-link,
	:global(body.dark-mode) .header-link-btn,
	:global(body.dark-mode) .theme-icon-btn {
		color: #a8a29e;
	}
	:global(body.dark-mode) .header-link:hover,
	:global(body.dark-mode) .header-link-btn:hover,
	:global(body.dark-mode) .theme-icon-btn:hover {
		color: #ffffff;
	}
	:global(body.dark-mode) .discover-intro {
		border-bottom-color: #292724;
	}
	:global(body.dark-mode) .discover-h1,
	:global(body.dark-mode) .stage-title,
	:global(body.dark-mode) .shelf-name-dark,
	:global(body.dark-mode) .block-title,
	:global(body.dark-mode) .wn-heading,
	:global(body.dark-mode) .info-v,
	:global(body.dark-mode) .related-title,
	:global(body.dark-mode) .apple-privacy-title,
	:global(body.dark-mode) .apple-privacy-item,
	:global(body.dark-mode) .meta-val,
	:global(body.dark-mode) .meta-icon,
	:global(body.dark-mode) .install-steps-title {
		color: #f5f5f4;
	}
	:global(body.dark-mode) .discover-lead,
	:global(body.dark-mode) .shelf-sub-dark,
	:global(body.dark-mode) .meta-kicker,
	:global(body.dark-mode) .meta-foot,
	:global(body.dark-mode) .compat-line,
	:global(body.dark-mode) .block-sub,
	:global(body.dark-mode) .apple-privacy-sub,
	:global(body.dark-mode) .privacy-footnote,
	:global(body.dark-mode) .info-k,
	:global(body.dark-mode) .related-sub,
	:global(body.dark-mode) .whatsnew-right,
	:global(body.dark-mode) .wn-empty {
		color: #a8a29e;
	}
	:global(body.dark-mode) .story-hero {
		background: #1a1917;
		border: 1px solid rgba(255, 255, 255, 0.08);
	}
	:global(body.dark-mode) .story-card {
		background: #1c1b19;
		border-color: rgba(255, 255, 255, 0.08);
	}
	:global(body.dark-mode) .story-stage {
		background: #242220;
	}
	:global(body.dark-mode) .story-shelf-light {
		background: #1c1b19;
		border-top-color: rgba(255, 255, 255, 0.08);
	}
	:global(body.dark-mode) .shelf-icon {
		border-color: rgba(255, 255, 255, 0.14);
	}
	:global(body.dark-mode) .shelf-get-dark {
		background: rgba(255, 84, 0, 0.16);
		color: #ff7433;
	}
	:global(body.dark-mode) .story-card:hover .shelf-get-dark {
		background: #ff5400;
		color: #ffffff;
	}
	:global(body.dark-mode) .detail-hero-card.is-light-hero {
		background: #1e1d1b;
		border-color: rgba(255, 255, 255, 0.1);
	}
	:global(body.dark-mode) .is-light-hero .detail-hero-veil {
		background: rgba(17, 17, 16, 0.52);
	}
	:global(body.dark-mode) .is-light-hero .detail-title {
		color: #ffffff;
	}
	:global(body.dark-mode) .is-light-hero .detail-tagline,
	:global(body.dark-mode) .is-light-hero .detail-price {
		color: rgba(255, 255, 255, 0.72);
	}
	:global(body.dark-mode) .is-light-hero .btn-glass-pill {
		background: rgba(255, 255, 255, 0.14);
		border-color: rgba(255, 255, 255, 0.22);
		color: #ffffff;
	}
	:global(body.dark-mode) .detail-hero-img-icon,
	:global(body.dark-mode) .row-img-icon {
		border-color: rgba(255, 255, 255, 0.18);
	}
	:global(body.dark-mode) .meta-strip,
	:global(body.dark-mode) .hairline-top,
	:global(body.dark-mode) .info-bottom-links,
	:global(body.dark-mode) .info-bottom-links a {
		border-color: #292724;
	}
	:global(body.dark-mode) .meta-cell + .meta-cell {
		border-left-color: #292724;
	}
	:global(body.dark-mode) .desktop-shot-card img,
	:global(body.dark-mode) .mobile-shot-card img {
		border-color: rgba(255, 255, 255, 0.12);
	}
	:global(body.dark-mode) .desc-para,
	:global(body.dark-mode) .install-steps-list,
	:global(body.dark-mode) .wn-text,
	:global(body.dark-mode) .wn-bullet {
		color: #d6d3d1;
	}
	:global(body.dark-mode) .install-steps-list code {
		background: rgba(255, 255, 255, 0.1);
		color: #f5f5f4;
	}
	:global(body.dark-mode) .apple-privacy-card {
		background: #1c1b19;
	}
	:global(body.dark-mode) footer {
		background: #141413 !important;
		border-top-color: #292724 !important;
	}
	:global(body.dark-mode) footer .text-cream-dark {
		color: #e7e5e4 !important;
	}
	:global(body.dark-mode) footer img[alt="materio watermark"] {
		filter: brightness(0) invert(1);
	}

	.btn-dark-hero {
		background: linear-gradient(180deg, #3a3a3a 0%, #202020 100%);
		border: 1px solid #181818;
		box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.1);
		transition: background 0.25s ease, box-shadow 0.25s ease;
	}
	.btn-dark-hero:hover {
		background: linear-gradient(180deg, #4c4c4c 0%, #303030 100%);
	}
	.detail-update-error {
		margin: 0.6rem 0 0;
		font-size: 0.85rem;
		font-weight: 500;
		color: #dc2626;
	}
	:global(body.dark-mode) .detail-update-error {
		color: #f87171;
	}
</style>
