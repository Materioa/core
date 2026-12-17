<script lang="ts">
	import { onMount } from "svelte";
	import { getLoginUrl, getSignupUrl } from "$lib/utils/app-urls.js";
	import { HugeiconsIcon } from "@hugeicons/svelte";
	import {
		ArrowUpRight01Icon,
		Cancel01Icon,
		Copy01Icon,
		Menu09Icon,
		Tick02Icon
	} from "@hugeicons/core-free-icons";

	let copiedBridge = $state(false);
	let copiedNcert = $state(false);
	let mobileMenuOpen = $state(false);

	const BRIDGE_URL = "https://mcp.getmaterio.app/mcp";
	const NCERT_URL = "https://ncert.getmaterio.app/mcp";
	const NCERT_REPO = "https://github.com/jinanshm/ncert-mcp";

	const bridgeFeatures = [
		{
			label: "Course Navigation & Search",
			desc: "Explore all 8 semesters, subjects, chapters, and question banks with fast syllabus topic discovery."
		},
		{
			label: "Textbook & PDF Grounding",
			desc: "Retrieve exact textbook excerpts via keyword and semantic vector search, plus direct PDF text extraction."
		},
		{
			label: "Campus Updates & InsightRoom",
			desc: "Check active exam schedules, student promotions, academic circulars, and read InsightRoom articles."
		},
		{
			label: "Personal Cloud Notebooks & Export",
			desc: "List, create, and update your private cloud notebooks or export study notes to PDF, DOCX, and Markdown."
		}
	];

	const ncertFeatures = [
		{
			title: "Grades 1–12 Curriculum",
			desc: "List NCERT/CBSE textbooks, browse chapter structures, and read full chapter text, metadata, and curriculum maps."
		},
		{
			title: "Semantic & BM25 Search",
			desc: "Hybrid search across textbooks returning highlights, actions, topics, and Bloom’s taxonomy levels."
		},
		{
			title: "AI Study Generation",
			desc: "Streaming explanations with Markdown, LaTeX, and Mermaid diagrams alongside dynamic question and paper generation."
		},
		{
			title: "Knowledge Graphs",
			desc: "Prerequisite topic mappings and structured learning paths across K-12 NCERT subjects."
		}
	];

	function handleLogin() {
		window.location.href = getLoginUrl();
	}

	function handleSignup() {
		window.location.href = getSignupUrl();
	}

	async function copyText(value: string, which: "bridge" | "ncert") {
		try {
			await navigator.clipboard.writeText(value);
			if (which === "bridge") {
				copiedBridge = true;
				setTimeout(() => (copiedBridge = false), 2000);
			} else {
				copiedNcert = true;
				setTimeout(() => (copiedNcert = false), 2000);
			}
		} catch {}
	}

	const faqSchema = JSON.stringify({
		"@context": "https://schema.org",
		"@graph": [
			{
				"@type": "SoftwareApplication",
				"name": "Materio Bridge MCP",
				"applicationCategory": "EducationalApplication",
				"operatingSystem": "Cross-platform",
				"url": "https://getmaterio.app/connectors",
				"description": "Materio Bridge MCP connects Claude, ChatGPT, and Perplexity to your university syllabus, textbook PDF grounding, campus exam schedules, InsightRoom articles, and personal cloud notebooks."
			},
			{
				"@type": "SoftwareApplication",
				"name": "NCERT MCP",
				"applicationCategory": "EducationalApplication",
				"operatingSystem": "Cross-platform",
				"url": "https://github.com/jinanshm/ncert-mcp",
				"description": "Open-source TypeScript and Bun Model Context Protocol (MCP) server and REST API for K-12 NCERT and CBSE textbooks (Grades 1-12) with semantic search, BM25 retrieval, and AI study generation."
			},
			{
				"@type": "FAQPage",
				"mainEntity": [
					{
						"@type": "Question",
						"name": "What is Materio Bridge MCP?",
						"acceptedAnswer": {
							"@type": "Answer",
							"text": "Materio Bridge MCP is the official Model Context Protocol server at mcp.getmaterio.app that gives Claude, ChatGPT, and Perplexity direct access to university course navigation, textbook PDF grounding, exam schedules, InsightRoom articles, and personal cloud notebooks."
						}
					},
					{
						"@type": "Question",
						"name": "What is NCERT MCP?",
						"acceptedAnswer": {
							"@type": "Answer",
							"text": "NCERT MCP (github.com/jinanshm/ncert-mcp) is an open-source Model Context Protocol server and REST API built with TypeScript and Bun that turns the K-12 NCERT and CBSE curriculum (Grades 1-12) into a searchable knowledge base with semantic search, BM25 retrieval, knowledge graphs, and AI study generation."
						}
					},
					{
						"@type": "Question",
						"name": "How do I connect Materio MCP or NCERT MCP to Claude, ChatGPT, or Perplexity?",
						"acceptedAnswer": {
							"@type": "Answer",
							"text": "Copy the Materio Bridge MCP endpoint (https://mcp.getmaterio.app/mcp) into your AI client's custom connector settings, or run NCERT MCP locally with Bun using stdio or SSE transport for Claude Desktop, ChatGPT, or Perplexity."
						}
					}
				]
			}
		]
	});

	onMount(() => {
		if (typeof document !== "undefined") {
			document.body.classList.remove("dark-mode", "coffee-mode", "coffee-dark-mode", "home-tab-active");
			document.body.classList.add("landing-active", "landing-page-active");
		}
		return () => {
			if (typeof document !== "undefined") {
				document.body.classList.remove("landing-active", "landing-page-active");
			}
		};
	});
</script>

<svelte:head>
	<title>Materio MCP &amp; NCERT MCP Connectors · Materio</title>
	<meta
		name="description"
		content="Connect Materio Bridge MCP and NCERT MCP (Grades 1–12 CBSE) to Claude, ChatGPT, and Perplexity for syllabus search, textbook PDF grounding, and AI study generation."
	/>
	<meta
		name="keywords"
		content="Materio MCP, NCERT MCP, Materio Bridge MCP, ncert-mcp, CBSE MCP server, Model Context Protocol, Claude MCP, ChatGPT MCP, Perplexity MCP"
	/>
	<link rel="canonical" href="https://getmaterio.app/connectors" />
	<meta property="og:title" content="Materio MCP & NCERT MCP Connectors · Materio" />
	<meta
		property="og:description"
		content="Connect Materio Bridge MCP and NCERT MCP (Grades 1–12 CBSE) to Claude, ChatGPT, and Perplexity."
	/>
	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://getmaterio.app/connectors" />
	<meta property="og:image" content="https://getmaterio.app/assets/img/open-graph-general.png" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content="Materio MCP & NCERT MCP Connectors · Materio" />
	<meta
		name="twitter:description"
		content="Connect Materio Bridge MCP and NCERT MCP (Grades 1–12 CBSE) to Claude, ChatGPT, and Perplexity."
	/>
	{@html `<script type="application/ld+json">${faqSchema}</script>`}
	<link rel="stylesheet" href="/assets/style/landing.css" />
</svelte:head>

<div class="connectors-shell">
	<!-- Top Header -->
	<header class="conn-header">
		<div class="conn-header-inner">
			<a href="/" class="conn-wordmark">
				<img src="/assets/img/nba7z57r.webp" alt="materio" />
			</a>
			<nav class="conn-nav">
				<a href="/" class="conn-nav-link">Home</a>
				<a href="/store" class="conn-nav-link">Store</a>
				<button type="button" onclick={handleLogin} class="conn-nav-btn">Log in</button>
				<button type="button" onclick={handleSignup} class="btn-dark-hero conn-cta">Get Started</button>
			</nav>
			<div class="conn-mobile-actions">
				<button
					type="button"
					class="conn-menu-btn"
					onclick={() => (mobileMenuOpen = true)}
					aria-label="Open menu"
				>
					<HugeiconsIcon icon={Menu09Icon} size={22} />
				</button>
			</div>
		</div>
	</header>

	{#if mobileMenuOpen}
		<div class="conn-mobile-overlay">
			<div class="conn-mobile-overlay-head">
				<a href="/" class="conn-wordmark" onclick={() => (mobileMenuOpen = false)}>
					<img src="/assets/img/nba7z57r.webp" alt="materio" />
				</a>
				<button
					type="button"
					class="conn-menu-btn"
					onclick={() => (mobileMenuOpen = false)}
					aria-label="Close menu"
				>
					<HugeiconsIcon icon={Cancel01Icon} size={22} />
				</button>
			</div>
			<nav class="conn-mobile-overlay-links">
				<a href="/" onclick={() => (mobileMenuOpen = false)}>Home</a>
				<a href="/store" onclick={() => (mobileMenuOpen = false)}>Store</a>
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

	<main class="conn-main">
		<div class="conn-intro">
			<h1 class="font-heading conn-title">MCP Connectors</h1>
			<p class="conn-subtitle">
				Give Claude, ChatGPT, and Perplexity direct access to your Materio study library and the complete K–12 NCERT curriculum.
			</p>
		</div>

		<!-- Two-Column Cards -->
		<div class="conn-grid">
			<!-- CARD 1: Materio Bridge MCP -->
			<article class="mcp-card">
				<div class="mcp-card-bg" aria-hidden="true">
					<img src="/assets/app-icons/terracotta.png" alt="" />
					<div class="mcp-card-scrim"></div>
				</div>

				<div class="mcp-card-inner">
					<div class="mcp-card-head">
						<img src="/assets/app-icons/terracotta.png" alt="Materio Bridge MCP" class="mcp-card-icon" />
						<div>
							<h2 class="font-heading mcp-card-title">Materio Bridge MCP</h2>
							<p class="mcp-card-sub">University syllabus, PDF grounding, campus updates &amp; cloud notebooks.</p>
						</div>
					</div>

					<div class="mcp-feature-list">
						{#each bridgeFeatures as feat}
							<div class="mcp-feature-block">
								<div class="mcp-feature-head">
									<span class="mcp-tick">
										<HugeiconsIcon icon={Tick02Icon} size={15} />
									</span>
									<span class="mcp-feature-label">{feat.label}</span>
								</div>
								<p class="mcp-feature-desc">{feat.desc}</p>
							</div>
						{/each}
					</div>

					<div class="mcp-card-footer">
						<button type="button" onclick={() => copyText(BRIDGE_URL, "bridge")} class="mcp-btn-primary">
							<HugeiconsIcon icon={copiedBridge ? Tick02Icon : Copy01Icon} size={16} />
							<span>{copiedBridge ? "Copied Endpoint" : "Copy MCP URL"}</span>
						</button>
						<a href="/docs" class="mcp-btn-secondary">
							<span>Setup Docs</span>
							<HugeiconsIcon icon={ArrowUpRight01Icon} size={15} />
						</a>
					</div>
				</div>
			</article>

			<!-- CARD 2: NCERT MCP -->
			<article class="mcp-card">
				<div class="mcp-card-bg" aria-hidden="true">
					<img src="/assets/img/ncert.png" alt="" />
					<div class="mcp-card-scrim"></div>
				</div>

				<div class="mcp-card-inner">
					<div class="mcp-card-head">
						<img src="/assets/img/ncert.png" alt="NCERT MCP" class="mcp-card-icon" />
						<div>
							<h2 class="font-heading mcp-card-title">NCERT MCP</h2>
							<p class="mcp-card-sub">Structured K–12 NCERT/CBSE knowledge base, search &amp; study generation.</p>
						</div>
					</div>

					<div class="mcp-feature-list">
						{#each ncertFeatures as feat}
							<div class="mcp-feature-block">
								<div class="mcp-feature-head">
									<span class="mcp-tick">
										<HugeiconsIcon icon={Tick02Icon} size={15} />
									</span>
									<span class="mcp-feature-label">{feat.title}</span>
								</div>
								<p class="mcp-feature-desc">{feat.desc}</p>
							</div>
						{/each}
					</div>

					<div class="mcp-card-footer">
						<button type="button" onclick={() => copyText(NCERT_URL, "ncert")} class="mcp-btn-primary">
							<HugeiconsIcon icon={copiedNcert ? Tick02Icon : Copy01Icon} size={16} />
							<span>{copiedNcert ? "Copied Endpoint" : "Copy MCP URL"}</span>
						</button>
						<a href={NCERT_REPO} target="_blank" rel="noopener noreferrer" class="mcp-btn-secondary">
							<span>GitHub</span>
							<HugeiconsIcon icon={ArrowUpRight01Icon} size={15} />
						</a>
					</div>
				</div>
			</article>
		</div>
	</main>

	<!-- Full-Width Footer -->
	<footer class="w-full pt-16 pb-0 border-t border-cream-200/60 bg-white relative overflow-hidden">
		<div class="w-full max-w-5xl mx-auto px-6 md:px-12 flex flex-col">
			<div class="grid grid-cols-2 md:grid-cols-4 gap-8 md:gap-12 mb-12 text-left">
				<div class="flex flex-col space-y-3.5">
					<h4 class="text-[14px] font-semibold text-neutral-400 tracking-wide mb-2">Product</h4>
					<a href="https://getmaterio.app" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Materio</a>
					<a href="https://room.getmaterio.app" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Insightroom</a>
					<a href="https://chat.getmaterio.app" target="_blank" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">Thinklet</a>
					<a href="/connectors" class="text-[16px] font-semibold text-cream-dark hover:opacity-75 transition-opacity">MCP Connectors</a>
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

	.connectors-shell {
		width: 100%;
		min-height: 100vh;
		background: #fcfcf9;
		display: flex;
		flex-direction: column;
	}

	/* Top Header */
	.conn-header {
		position: sticky;
		top: 0;
		z-index: 40;
		width: 100%;
		background: rgba(252, 252, 249, 0.88);
		backdrop-filter: blur(14px);
		-webkit-backdrop-filter: blur(14px);
		border-bottom: 1px solid rgba(231, 227, 216, 0.7);
	}
	.conn-header-inner {
		width: 100%;
		padding: 0 1.5rem;
		height: 64px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		box-sizing: border-box;
	}
	@media (min-width: 768px) {
		.conn-header-inner {
			padding: 0 3rem;
		}
	}
	.conn-wordmark img {
		height: 28px;
		width: auto;
	}
	@media (min-width: 768px) {
		.conn-wordmark img {
			height: 32px;
		}
	}
	.conn-nav {
		display: none;
		align-items: center;
		gap: 1.25rem;
	}
	@media (min-width: 640px) {
		.conn-nav {
			display: flex;
		}
	}
	.conn-nav-link,
	.conn-nav-btn {
		font-size: 0.875rem;
		font-weight: 600;
		color: #57534e;
		background: none;
		border: 0;
		text-decoration: none;
		cursor: pointer;
		white-space: nowrap;
	}
	.conn-nav-link:hover,
	.conn-nav-btn:hover {
		color: #121212;
	}
	.conn-cta {
		padding: 0.55rem 1.15rem;
		border-radius: 14px;
		font-size: 0.85rem;
		font-weight: 600;
		color: #ffffff;
		cursor: pointer;
		white-space: nowrap;
	}
	.conn-mobile-actions {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	@media (min-width: 640px) {
		.conn-mobile-actions {
			display: none;
		}
	}
	.conn-menu-btn {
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
	.conn-menu-btn:hover {
		color: #121212;
		opacity: 0.75;
	}

	/* Landing-style Fullscreen Mobile Menu Overlay */
	.conn-mobile-overlay {
		position: fixed;
		inset: 0;
		z-index: 60;
		background: rgba(252, 252, 249, 0.98);
		backdrop-filter: blur(18px);
		-webkit-backdrop-filter: blur(18px);
		display: flex;
		flex-direction: column;
	}
	.conn-mobile-overlay-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1.15rem 1.25rem;
	}
	.conn-mobile-overlay-links {
		display: flex;
		flex-direction: column;
		margin-top: 0.5rem;
	}
	.conn-mobile-overlay-links a,
	.conn-mobile-overlay-links button {
		padding: 1.15rem 1.5rem;
		border: 0;
		border-top: 1px solid rgba(231, 227, 216, 0.7);
		background: transparent;
		text-align: left;
		font-family: "Quadrant", "Quadrant Notepad", Georgia, serif;
		font-size: 1.6rem;
		color: #ff5400;
		text-decoration: none;
		cursor: pointer;
	}

	/* Main */
	.conn-main {
		flex: 1 0 auto;
		height: auto !important;
		width: 100%;
		max-width: 1040px;
		margin: 0 auto;
		padding: 2.75rem 1.25rem 5.5rem;
		box-sizing: border-box;
	}
	.conn-intro {
		text-align: center;
		max-width: 40rem;
		margin: 0 auto 2.75rem;
	}
	.conn-title {
		font-size: 2.35rem;
		line-height: 1.12;
		font-weight: 600;
		color: #121212;
		margin: 0;
	}
	@media (min-width: 640px) {
		.conn-title {
			font-size: 2.85rem;
		}
	}
	.conn-subtitle {
		font-size: 1rem;
		line-height: 1.6;
		color: #57534e;
		margin: 0.75rem 0 0;
	}

	/* Two-Column Cards */
	.conn-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 1.5rem;
		align-items: stretch;
	}
	@media (min-width: 820px) {
		.conn-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	.mcp-card {
		position: relative;
		overflow: hidden;
		border-radius: 26px;
		border: 1px solid rgba(255, 255, 255, 0.2);
		box-shadow: 0 20px 50px -16px rgba(28, 25, 23, 0.25);
		display: flex;
		flex-direction: column;
		color: #ffffff;
	}

	/* Zoomed Icon + Visible Blur Background */
	.mcp-card-bg {
		position: absolute;
		inset: 0;
		overflow: hidden;
		z-index: 0;
		pointer-events: none;
	}
	.mcp-card-bg img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		transform: scale(1.85) translate(18%, -6%);
		filter: blur(24px) saturate(1.25);
	}
	.mcp-card-scrim {
		position: absolute;
		inset: 0;
		background: rgba(18, 14, 12, 0.24);
	}

	.mcp-card-inner {
		position: relative;
		z-index: 1;
		padding: 2rem;
		display: flex;
		flex-direction: column;
		gap: 1.75rem;
		flex: 1;
	}

	.mcp-card-head {
		display: flex;
		align-items: flex-start;
		gap: 1.15rem;
	}
	.mcp-card-icon {
		width: 72px;
		height: 72px;
		flex-shrink: 0;
		object-fit: contain;
		filter: drop-shadow(0 10px 22px rgba(0, 0, 0, 0.35));
	}
	.mcp-card-title {
		font-size: 1.65rem;
		line-height: 1.15;
		font-weight: 600;
		color: #ffffff;
		margin: 0;
	}
	.mcp-card-sub {
		font-size: 0.9rem;
		line-height: 1.45;
		color: rgba(255, 255, 255, 0.82);
		margin: 0.35rem 0 0;
	}

	/* Feature List */
	.mcp-feature-list {
		display: flex;
		flex-direction: column;
		gap: 1.15rem;
		flex: 1;
	}
	.mcp-feature-block {
		padding-top: 1rem;
		border-top: 1px solid rgba(255, 255, 255, 0.14);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.mcp-feature-head {
		display: flex;
		align-items: center;
		gap: 0.45rem;
	}
	.mcp-tick {
		color: #ff9e64;
		display: flex;
		align-items: center;
		flex-shrink: 0;
	}
	.mcp-feature-label {
		font-size: 0.95rem;
		font-weight: 600;
		color: #ffffff;
	}
	.mcp-feature-desc {
		font-size: 0.84rem;
		line-height: 1.5;
		color: rgba(255, 255, 255, 0.78);
		margin: 0;
	}

	/* Footer Actions */
	.mcp-card-footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.65rem;
		padding-top: 0.5rem;
	}
	.mcp-btn-primary {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.65rem 1.2rem;
		border-radius: 999px;
		background: #ffffff;
		color: #121212 !important;
		font-size: 0.86rem;
		font-weight: 700;
		border: 0;
		text-decoration: none;
		cursor: pointer;
		transition: opacity 0.15s ease;
	}
	.mcp-btn-primary:hover {
		opacity: 0.92;
	}
	.mcp-btn-secondary {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.63rem 1.1rem;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.14);
		border: 1px solid rgba(255, 255, 255, 0.22);
		color: #ffffff !important;
		font-size: 0.84rem;
		font-weight: 600;
		text-decoration: none;
		cursor: pointer;
	}
	.mcp-btn-secondary:hover {
		background: rgba(255, 255, 255, 0.24);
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
</style>
