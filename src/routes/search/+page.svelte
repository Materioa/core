<script lang="ts">
	import { onMount } from "svelte";
	import { page } from "$app/stores";
	import { openPdfModal } from "$lib/stores.js";
	import { HugeiconsIcon } from "@hugeicons/svelte";
	import {
		Cancel01Icon,
		Download01Icon,
		File02Icon,
		Menu09Icon,
		Moon02Icon,
		Search01Icon,
		Sun02Icon
	} from "@hugeicons/core-free-icons";

	interface MaterioResult {
		kind: "materio";
		id: string;
		title: string;
		subtitle: string;
		semester: string | number;
		subject: string;
		category: string;
		topic: string;
	}

	interface DspaceResult {
		kind: "dspace";
		id: string;
		handle: string;
		title: string;
		subtitle: string;
		date: string | null;
		pdfUrl: string;
		downloadUrl: string;
	}

	type SearchResultItem = MaterioResult | DspaceResult;

	let query = $state("");
	let results = $state<SearchResultItem[]>([]);
	let aiAnswer = $state<string | null>(null);
	let aiEnabled = $state(false);
	let pulseActive = $state(false);
	let loading = $state(false);
	let hasSearched = $state(false);
	let errorMessage = $state("");
	let isDark = $state(false);
	let mobileMenuOpen = $state(false);

	function applyDarkMode(next: boolean) {
		isDark = next;
		if (typeof document !== "undefined") {
			document.body.classList.toggle("dark-mode", next);
		}
		try {
			localStorage.setItem("materio_search_dark", next ? "1" : "0");
		} catch {}
	}

	function toggleDarkMode() {
		applyDarkMode(!isDark);
	}

	let debounceTimer: ReturnType<typeof setTimeout> | null = null;
	let activeController: AbortController | null = null;

	function triggerPulse() {
		pulseActive = false;
		setTimeout(() => (pulseActive = true), 10);
		setTimeout(() => (pulseActive = false), 900);
	}

	function toggleAiMode() {
		aiEnabled = !aiEnabled;
		triggerPulse();
		if (query.trim()) {
			if (debounceTimer) clearTimeout(debounceTimer);
			runSearch(query);
		}
	}

	const seoSchema = JSON.stringify({
		"@context": "https://schema.org",
		"@type": "WebSite",
		name: "Parul IR & Materio Search",
		alternateName: [
			"Parul IR",
			"Parul University Institutional Repository",
			"Parul Digital Repository",
			"Parul Digital Spaces",
			"Materio Search"
		],
		url: "https://getmaterio.app/search",
		potentialAction: {
			"@type": "SearchAction",
			target: "https://getmaterio.app/search?q={search_term_string}",
			"query-input": "required name=search_term_string"
		}
	});

	async function runSearch(rawQuery: string) {
		const q = rawQuery.trim();
		if (!q) {
			results = [];
			hasSearched = false;
			errorMessage = "";
			loading = false;
			return;
		}

		if (activeController) {
			activeController.abort();
		}
		activeController = new AbortController();
		loading = true;
		hasSearched = true;
		errorMessage = "";

		try {
			const [materioRes, dspaceRes] = await Promise.allSettled([
				fetch(
					`/api/v2/search?${new URLSearchParams({
						q,
						useAI: aiEnabled ? "true" : "false",
						aiMode: aiEnabled ? "pure" : "hybrid"
					}).toString()}`,
					{ signal: activeController.signal }
				).then((r) => (r.ok ? r.json() : null)),
				fetch(`/api/ir-search?${new URLSearchParams({ q, size: "10" }).toString()}`, {
					signal: activeController.signal
				}).then((r) => (r.ok ? r.json() : null))
			]);

			const merged: SearchResultItem[] = [];
			let nextAiAnswer: string | null = null;

			if (dspaceRes.status === "fulfilled" && dspaceRes.value?.items) {
				for (const item of dspaceRes.value.items) {
					if (!item.pdfUrl) continue;
					const authors = Array.isArray(item.authors) && item.authors.length
						? item.authors.slice(0, 2).join(", ")
						: "Parul Digital Repository";
					const meta = [authors, item.date].filter(Boolean).join(" · ");
					merged.push({
						kind: "dspace",
						id: `ir-${item.handle}`,
						handle: item.handle,
						title: item.title,
						subtitle: meta,
						date: item.date || null,
						pdfUrl: item.pdfUrl,
						downloadUrl: item.downloadUrl
					});
				}
			}

			if (materioRes.status === "fulfilled" && materioRes.value) {
				if (materioRes.value.ai && typeof materioRes.value.ai === "string") {
					nextAiAnswer = materioRes.value.ai;
				}
				const rawList = materioRes.value.results || materioRes.value.items || [];
				for (const item of rawList) {
					if (!item?.topic || !item?.subject || item?.semester == null) continue;
					merged.push({
						kind: "materio",
						id: `mat-${item.semester}-${item.subject}-${item.topic}`,
						title: item.topic,
						subtitle: `${item.subject}${item.category ? ` · ${item.category}` : ""} · Sem ${item.semester}`,
						semester: item.semester,
						subject: item.subject,
						category: item.category || "Notes",
						topic: item.topic
					});
				}
			}

			aiAnswer = nextAiAnswer;
			results = merged;
		} catch (err: any) {
			if (err?.name !== "AbortError") {
				errorMessage = "Could not fetch repository results right now.";
			}
		} finally {
			loading = false;
		}
	}

	function handleInput() {
		if (debounceTimer) clearTimeout(debounceTimer);
		const q = query.trim();
		if (!q) {
			results = [];
			hasSearched = false;
			loading = false;
			return;
		}
		debounceTimer = setTimeout(() => {
			runSearch(q);
		}, 280);
	}

	function handleSubmit(e: Event) {
		e.preventDefault();
		if (debounceTimer) clearTimeout(debounceTimer);
		runSearch(query);
	}

	function clearSearch() {
		query = "";
		results = [];
		aiAnswer = null;
		hasSearched = false;
		errorMessage = "";
	}

	function openInMaterioViewer(item: SearchResultItem) {
		if (item.kind === "materio") {
			const pdfUrl =
				String(item.semester) === "9999"
					? `https://cdn.getmaterio.app/pdfs/${item.semester}/${encodeURIComponent(item.subject)}/vault/${encodeURIComponent(item.topic)}.pdf`
					: `https://cdn.getmaterio.app/pdfs/${item.semester}/${encodeURIComponent(item.subject)}/${encodeURIComponent(item.topic)}.pdf`;

			openPdfModal(pdfUrl, {
				title: item.topic,
				semester: `Semester ${item.semester}`,
				subject: item.subject,
				category: item.category,
				topic: item.topic,
				readingMode: "default"
			});
			return;
		}

		openPdfModal(item.pdfUrl, {
			title: item.title,
			subject: item.subtitle || "Parul IR",
			category: "Parul Digital Repository",
			topic: item.title,
			readingMode: "default"
		});
	}

	onMount(() => {
		if (typeof document !== "undefined") {
			document.body.classList.remove("coffee-mode", "coffee-dark-mode", "home-tab-active");
			document.body.classList.add("landing-active", "landing-page-active");
		}

		try {
			const saved = localStorage.getItem("materio_search_dark");
			if (saved === "1") {
				applyDarkMode(true);
			} else if (saved === null && window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
				applyDarkMode(true);
			} else {
				applyDarkMode(false);
			}
		} catch {}

		const initialQ = $page.url.searchParams.get("q");
		if (initialQ) {
			query = initialQ;
			runSearch(initialQ);
		}

		return () => {
			if (typeof document !== "undefined") {
				document.body.classList.remove("landing-active", "landing-page-active", "dark-mode");
			}
		};
	});
</script>

<svelte:head>
	<title>Materio Search</title>
	<meta
		name="description"
		content="Search Parul IR (ir.paruluniversity.ac.in), Parul Digital Repository, Parul Digital Spaces, question papers, theses, and Materio PDFs in one minimal PDF viewer."
	/>
	<meta
		name="keywords"
		content="Parul IR, Parul University IR, Parul Digital Repository, Parul Digital Spaces, ir.paruluniversity.ac.in, Parul University question papers PDF, PU institutional repository, DSpace Parul University, Materio search"
	/>
	<link rel="canonical" href="https://getmaterio.app/search" />
	<meta property="og:title" content="Search · Parul IR & Materio PDFs" />
	<meta
		property="og:description"
		content="Minimal PDF search across Parul University Institutional Repository (Parul IR) and Materio study materials."
	/>
	<meta property="og:url" content="https://getmaterio.app/search" />
	<meta property="og:type" content="website" />
	<meta name="twitter:card" content="summary" />
	<meta name="twitter:title" content="Search · Parul IR & Materio PDFs" />
	<meta
		name="twitter:description"
		content="Search Parul IR, Parul Digital Repository, and Materio PDFs directly in the Materio viewer."
	/>
	{@html `<script type="application/ld+json">${seoSchema}<\/script>`}
	<link rel="stylesheet" href="/assets/style/main.css?v=20261010" />
	<link rel="stylesheet" href="/assets/style/landing.css" />
</svelte:head>

<div class="search-shell" class:search-dark={isDark} class:has-results={hasSearched}>
	<header class="search-header">
		<div class="search-header-inner">
			<a href="/" class="search-home-link">
				<img src="/assets/img/nba7z57r.webp" alt="materio" />
			</a>
			<nav class="search-top-nav">
				<a href="/store">Store</a>
				<a href="/connectors">Connectors</a>
				<a href="/home">Web App</a>
				<button
					type="button"
					class="search-theme-btn"
					onclick={toggleDarkMode}
					aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
					title={isDark ? "Light mode" : "Dark mode"}
				>
					<HugeiconsIcon icon={isDark ? Sun02Icon : Moon02Icon} size={19} />
				</button>
			</nav>

			<div class="search-mobile-actions">
				<button
					type="button"
					class="search-theme-btn"
					onclick={toggleDarkMode}
					aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
				>
					<HugeiconsIcon icon={isDark ? Sun02Icon : Moon02Icon} size={19} />
				</button>
				<button
					type="button"
					class="search-menu-btn"
					onclick={() => (mobileMenuOpen = true)}
					aria-label="Open menu"
				>
					<HugeiconsIcon icon={Menu09Icon} size={22} />
				</button>
			</div>
		</div>
	</header>

	{#if mobileMenuOpen}
		<div class="search-mobile-overlay" class:is-dark={isDark}>
			<div class="search-mobile-overlay-head">
				<a href="/" class="search-home-link" onclick={() => (mobileMenuOpen = false)}>
					<img src="/assets/img/nba7z57r.webp" alt="materio" />
				</a>
				<button
					type="button"
					class="search-menu-btn"
					onclick={() => (mobileMenuOpen = false)}
					aria-label="Close menu"
				>
					<HugeiconsIcon icon={Cancel01Icon} size={22} />
				</button>
			</div>
			<nav class="search-mobile-overlay-links">
				<a href="/downloads" onclick={() => (mobileMenuOpen = false)}>Downloads</a>
				<a href="/connectors" onclick={() => (mobileMenuOpen = false)}>Connectors</a>
				<a href="/home" onclick={() => (mobileMenuOpen = false)}>Web App</a>
			</nav>
		</div>
	{/if}

	<main class="search-main {hasSearched ? 'has-results' : ''}">
		<div class="search-center">
			<div class="search-brand-lockup">
				<h1 class="search-brand-text">Search</h1>
			</div>

			<form class="search-form" onsubmit={handleSubmit}>
				<div class="searchbar-slot">
					<div id="quickSearchContainer" class="search-page-qs">
					<div class="quick-search-wrapper" class:ai-mode={aiEnabled}>
						<div class="quick-search-border-glow"></div>
						<div class="pulse-wave" class:active-pulse={pulseActive}></div>
						<span class="quick-search-icon-left search-icon-wrap" aria-hidden="true">
							<HugeiconsIcon icon={Search01Icon} size={18} />
						</span>
						<input
							type="text"
							id="quickSearchInput"
							inputmode="search"
							enterkeyhint="search"
							autocomplete="off"
							spellcheck="false"
							autocapitalize="off"
							placeholder={aiEnabled ? "AI-powered search" : "Finder"}
							bind:value={query}
							oninput={handleInput}
							class:ai-mode={aiEnabled}
							autofocus
						/>
						{#if query}
							<button
								type="button"
								id="clearSearchBtn"
								class="clear-search-btn"
								title="Clear Search"
								aria-label="Clear Search"
								onclick={clearSearch}
								style="display: flex;"
							>
								<HugeiconsIcon icon={Cancel01Icon} size={16} />
							</button>
						{/if}
						<button
							type="button"
							id="aiSearchToggle"
							class="ai-search-toggle"
							class:active={aiEnabled}
							title="Toggle AI Search"
							aria-label="Toggle AI Mode"
							onclick={toggleAiMode}
						>
							AI Mode
						</button>
					</div>
					</div>
				</div>

				{#if loading || hasSearched}
					<div class="search-dropdown">
						{#if loading}
							<div class="search-status-row">
								{aiEnabled ? "Thinking…" : "Searching…"}
							</div>
						{:else if errorMessage}
							<div class="search-status-row search-error">{errorMessage}</div>
						{:else}
							{#if aiAnswer}
								<div class="search-ai-box">{aiAnswer}</div>
							{/if}
							{#if results.length === 0 && !aiAnswer}
								<div class="search-status-row">No PDF results found for “{query.trim()}”.</div>
							{:else}
								{#each results as item (item.id)}
									<div
										class="search-result-row"
										onclick={() => openInMaterioViewer(item)}
										role="button"
										tabindex="0"
										onkeydown={(e) => e.key === "Enter" && openInMaterioViewer(item)}
									>
										<span class="search-result-icon" aria-hidden="true">
											<HugeiconsIcon icon={File02Icon} size={18} />
										</span>

										<div class="search-result-copy">
											<div class="search-result-title">{item.title}</div>
											<div class="search-result-sub">{item.subtitle}</div>
										</div>

										<div class="search-result-actions">
											{#if item.kind === "dspace"}
												<a
													href={item.downloadUrl}
													download
													rel="external"
													onclick={(e) => e.stopPropagation()}
													class="search-download-btn"
													title="Download PDF from Parul IR"
													aria-label="Download PDF"
												>
													<HugeiconsIcon icon={Download01Icon} size={17} />
												</a>
											{/if}
										</div>
									</div>
								{/each}
							{/if}
						{/if}
					</div>
				{/if}
			</form>
		</div>
	</main>
</div>

<style>
	:global(body.landing-active) {
		font-family: "OpenRunde", "Open Runde", -apple-system, BlinkMacSystemFont, sans-serif !important;
		background-color: #fcfcf9;
		color: #1c1917;
		margin: 0;
	}

	.search-shell {
		min-height: 100vh;
		width: 100%;
		background: #fcfcf9;
		display: flex;
		flex-direction: column;
	}
	.search-shell.has-results {
		height: 100dvh;
		min-height: 0;
		overflow: hidden;
	}

	/* Full-width Clean Sticky Header */
	.search-header {
		position: sticky;
		top: 0;
		z-index: 40;
		width: 100%;
		background: rgba(252, 252, 249, 0.88);
		backdrop-filter: blur(14px);
		-webkit-backdrop-filter: blur(14px);
		border-bottom: 1px solid rgba(231, 227, 216, 0.7);
	}
	.search-header-inner {
		width: 100%;
		padding: 0 1.5rem;
		height: 64px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		box-sizing: border-box;
	}
	@media (min-width: 768px) {
		.search-header-inner {
			padding: 0 3rem;
		}
	}
	.search-home-link img {
		height: 28px;
		width: auto;
	}
	@media (min-width: 768px) {
		.search-home-link img {
			height: 32px;
		}
	}
	.search-top-nav {
		display: none;
		align-items: center;
		gap: 1.15rem;
	}
	@media (min-width: 640px) {
		.search-top-nav {
			display: flex;
		}
	}
	.search-top-nav a {
		font-size: 0.86rem;
		font-weight: 600;
		color: #57534e;
		text-decoration: none;
		white-space: nowrap;
	}
	.search-top-nav a:hover {
		color: #121212;
	}
	.search-mobile-actions {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	@media (min-width: 640px) {
		.search-mobile-actions {
			display: none;
		}
	}
	.search-theme-btn,
	.search-menu-btn {
		border: 0;
		background: transparent;
		padding: 0.35rem;
		color: #44403c;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition: opacity 0.15s ease, color 0.15s ease;
	}
	.search-theme-btn:hover,
	.search-menu-btn:hover {
		color: #121212;
		opacity: 0.75;
	}

	/* Landing-style Fullscreen Mobile Menu Overlay */
	.search-mobile-overlay {
		position: fixed;
		inset: 0;
		z-index: 60;
		background: rgba(252, 252, 249, 0.98);
		backdrop-filter: blur(18px);
		-webkit-backdrop-filter: blur(18px);
		display: flex;
		flex-direction: column;
	}
	.search-mobile-overlay.is-dark {
		background: rgba(18, 18, 18, 0.98);
	}
	.search-mobile-overlay-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1.15rem 1.25rem;
	}
	.search-mobile-overlay-links {
		display: flex;
		flex-direction: column;
		margin-top: 0.5rem;
	}
	.search-mobile-overlay-links a {
		padding: 1.15rem 1.5rem;
		border-top: 1px solid rgba(231, 227, 216, 0.7);
		font-family: "Quadrant", "Quadrant Notepad", Georgia, serif;
		font-size: 1.6rem;
		color: #ff5400;
		text-decoration: none;
	}
	.search-mobile-overlay.is-dark .search-mobile-overlay-links a {
		border-top-color: rgba(255, 255, 255, 0.09);
	}

	.search-main {
		flex: 1 0 auto;
		height: auto !important;
		width: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 2rem 1rem 6rem;
		box-sizing: border-box;
		transition: padding-top 0.25s ease;
	}
	.search-main.has-results {
		flex: 1 1 0%;
		min-height: 0;
		justify-content: flex-start;
		padding: 1.25rem 1rem 0;
		overflow: hidden;
	}
	@media (min-width: 640px) {
		.search-main.has-results {
			padding: 2rem 1rem 1.5rem;
		}
	}

	.search-center {
		width: 100%;
		max-width: 660px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.25rem;
	}
	.search-main.has-results .search-center {
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}

	.search-brand-lockup {
		display: inline-flex;
		align-items: flex-end;
		justify-content: center;
		gap: 0.45rem;
		flex-wrap: nowrap;
	}
	.search-brand-img {
		height: 38px;
		width: auto;
		object-fit: contain;
		display: block;
	}
	@media (min-width: 640px) {
		.search-brand-img {
			height: 46px;
		}
	}
	.search-brand-text {
		font-family: "OpenRunde", "Open Runde", -apple-system, BlinkMacSystemFont, sans-serif !important;
		font-size: 2rem;
		line-height: 0.85;
		font-weight: 600;
		color: #121212;
		margin: 0;
		transform: translateY(0px);
		letter-spacing: -0.025em;
		white-space: nowrap;
	}
	@media (min-width: 640px) {
		.search-brand-text {
			font-size: 2.45rem;
			transform: translateY(1px);
		}
	}

	/* App-matched QuickSearch Box + Attached Dropdown Listing */
	.search-form {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}
	.searchbar-slot {
		width: 100%;
		order: 1;
	}
	.search-dropdown {
		order: 2;
	}
	:global(#quickSearchContainer.search-page-qs) {
		position: relative !important;
		order: 0 !important;
		top: auto !important;
		right: auto !important;
		bottom: auto !important;
		left: auto !important;
		transform: none !important;
		width: 100% !important;
		max-width: 100% !important;
		margin: 0 !important;
		padding: 0 !important;
		z-index: 2 !important;
	}
	:global(#quickSearchContainer.search-page-qs .quick-search-wrapper) {
		width: 100% !important;
		max-width: 100% !important;
		margin: 0 !important;
		box-sizing: border-box !important;
	}
	:global(#quickSearchContainer.search-page-qs #quickSearchInput) {
		width: 100% !important;
		min-width: 0 !important;
	}
	.search-icon-wrap {
		display: flex;
		align-items: center;
		pointer-events: none;
	}
	.search-ai-box {
		padding: 0.9rem 1.15rem;
		font-size: 0.88rem;
		line-height: 1.55;
		color: #292524;
		background: #faf7f0;
		border-bottom: 1px solid #f0ece3;
	}

	/* Dropdown Results: flat edge-to-edge list on mobile, card on desktop; only list scrolls */
	.search-dropdown {
		width: 100%;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		-webkit-overflow-scrolling: touch;
		box-sizing: border-box;
		background: transparent;
		border: 0;
		border-radius: 0;
		box-shadow: none;
		padding: 0.25rem 0 1.5rem;
	}
	@media (min-width: 640px) {
		.search-dropdown {
			flex: 0 1 auto;
			background: #ffffff;
			border: 1px solid #e2ddd2;
			border-radius: 20px;
			box-shadow: 0 8px 28px rgba(28, 25, 23, 0.06);
			padding: 0.4rem 0;
			max-height: calc(100dvh - 250px);
			overflow-y: auto;
		}
	}
	.search-status-row {
		padding: 1rem 0.25rem;
		font-size: 0.86rem;
		color: #78716c;
	}
	@media (min-width: 640px) {
		.search-status-row {
			padding: 1rem 1.15rem;
		}
	}
	.search-error {
		color: #dc2626;
	}

	.search-result-row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.78rem 0.2rem;
		border-bottom: 1px solid rgba(226, 221, 210, 0.65);
		cursor: pointer;
		transition: background 0.12s ease;
	}
	.search-result-row:last-child {
		border-bottom: 0;
	}
	@media (min-width: 640px) {
		.search-result-row {
			gap: 0.85rem;
			padding: 0.72rem 1.15rem;
			border-bottom: 0;
		}
	}
	.search-result-row:hover {
		background: #f8f7f2;
	}
	.search-result-icon {
		color: #ff5400;
		display: flex;
		align-items: center;
		flex-shrink: 0;
	}
	.search-result-copy {
		flex: 1;
		min-width: 0;
	}
	.search-result-title {
		font-size: 0.92rem;
		font-weight: 600;
		color: #1c1917;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.search-result-sub {
		font-size: 0.78rem;
		color: #78716c;
		margin-top: 0.1rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.search-result-actions {
		display: flex;
		align-items: center;
		flex-shrink: 0;
	}
	.search-download-btn {
		width: 34px;
		height: 34px;
		border-radius: 999px;
		display: flex;
		align-items: center;
		justify-content: center;
		color: #57534e;
		background: #f3f1eb;
		text-decoration: none;
		transition: background 0.15s ease, color 0.15s ease;
	}
	.search-download-btn:hover {
		background: #ff5400;
		color: #ffffff;
	}

	/* Dark Mode */
	.search-shell.search-dark {
		background: #121212;
		color: #f5f5f4;
	}
	.search-dark .search-header {
		background: rgba(18, 18, 18, 0.88);
		border-bottom-color: rgba(255, 255, 255, 0.08);
	}
	.search-dark .search-top-nav a {
		color: #a8a29e;
	}
	.search-dark .search-top-nav a:hover {
		color: #ffffff;
	}
	.search-dark .search-theme-btn,
	.search-dark .search-menu-btn {
		background: transparent;
		color: #f5f5f4;
	}
	.search-dark .search-theme-btn:hover,
	.search-dark .search-menu-btn:hover {
		color: #ffffff;
	}
	.search-dark .search-brand-text {
		color: #f5f5f4;
	}
	.search-dark .search-status-row,
	.search-dark .search-result-sub {
		color: #a8a29e;
	}
	.search-dark .search-result-row {
		border-bottom-color: rgba(255, 255, 255, 0.08);
	}
	@media (min-width: 640px) {
		.search-dark .search-dropdown {
			background: #1b1b1b;
			border-color: rgba(255, 255, 255, 0.1);
			box-shadow: 0 12px 34px rgba(0, 0, 0, 0.45);
		}
	}
	.search-dark .search-result-row:hover {
		background: rgba(255, 255, 255, 0.05);
	}
	.search-dark .search-result-title {
		color: #f5f5f4;
	}
	.search-dark .search-ai-box {
		background: #222222;
		border-bottom-color: rgba(255, 255, 255, 0.08);
		color: #e7e5e4;
	}
	.search-dark .search-download-btn {
		background: #2a2a2a;
		color: #d6d3d1;
	}
	.search-dark .search-download-btn:hover {
		background: #ff5400;
		color: #ffffff;
	}
</style>
