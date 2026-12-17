<script>
	import { onMount, tick } from 'svelte';
	import { page } from '$app/stores';
	import { coverStyle } from '$lib/utils/notebookCover.js';
	import { loadNotebookAssets, renderFormulasAndCode } from '$lib/utils/asset-loader.js';

	const FONT_MAP = {
		default: "'Allo', 'Allo Friendly', 'OpenRunde', 'Open Runde', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
		'ink-free': "'Ink Free', 'Noteworthy', 'Marker Felt', 'Casual', 'Comic Neue', 'Segoe Print', cursive",
		'bradley-hand': "'Bradley Hand', 'Bradley Hand ITC', 'Apple Chancery', 'Caveat', 'Chalkboard SE', 'Casual', 'URW Chancery L', cursive",
		serif: "Georgia, 'New York', 'Times New Roman', 'Liberation Serif', serif",
		mono: "'Cascadia Mono', 'SF Mono', Menlo, Consolas, 'Roboto Mono', 'Liberation Mono', monospace"
	};

	let loading = true;
	let error = '';
	let errorCode = 0;
	let notebook = null;
	let bodyEl;

	$: noteId = $page.params.id;
	$: fontFamily = FONT_MAP[notebook?.font || 'default'] || FONT_MAP.default;
	$: fontSize = notebook?.fontSize || '16px';

	function getAuthToken() {
		if (typeof localStorage !== 'undefined') {
			const t = localStorage.getItem('token') || localStorage.getItem('materio_auth_token');
			if (t) return t;
		}
		if (typeof document !== 'undefined') {
			const m = document.cookie.match(/(?:^|;\s*)(?:materio_auth_token|token)=([^;]+)/);
			if (m) return decodeURIComponent(m[1]);
		}
		return null;
	}

	async function loadSharedNotebook() {
		loading = true;
		error = '';
		errorCode = 0;
		notebook = null;

		try {
			const token = getAuthToken();
			const headers = token ? { Authorization: `Bearer ${token}` } : {};
			const res = await fetch(`/api/v2/features?action=notebooks&subAction=shared&id=${encodeURIComponent(noteId)}`, { headers });
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				errorCode = res.status;
				error = data?.error || (res.status === 401 ? 'Sign in required to view this private notebook.' : 'Notebook could not be loaded.');
				return;
			}
			notebook = data.notebook;
			await tick();
			if (bodyEl && /nb-math-node|math-inline|math-block|\$\$|\\\(|<pre\b|mermaid/i.test(notebook.content || '')) {
				await loadNotebookAssets().catch(() => {});
				if (window.katex?.render) {
					bodyEl.querySelectorAll('.nb-math-node[data-latex]').forEach((node) => {
						try {
							window.katex.render(node.getAttribute('data-latex') || '', node, {
								displayMode: node.getAttribute('data-display') === 'true',
								throwOnError: false
							});
						} catch {}
					});
				}
				renderFormulasAndCode(bodyEl);
			}
		} catch (err) {
			error = 'Network error while loading notebook.';
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		loadSharedNotebook();
	});
</script>

<svelte:head>
	<title>{notebook?.title ? `${notebook.title} — Materio Notebooks` : 'Shared Notebook — Materio'}</title>
	<link rel="stylesheet" href="/assets/style/notebook.css" />
</svelte:head>

<div class="shared-nb-shell">
	{#if loading}
		<div class="shared-nb-state">Loading notebook...</div>
	{:else if error}
		<div class="shared-nb-state">
			<h2>{errorCode === 401 ? 'Private notebook' : errorCode === 403 ? 'Access denied' : 'Not found'}</h2>
			<p>{error}</p>
			<div class="shared-nb-actions">
				{#if errorCode === 401}
					<a class="notebook-btn notebook-btn-primary" href="/auth?next=/notebooks/shared/{encodeURIComponent(noteId)}">Sign in</a>
				{/if}
				<a class="notebook-btn notebook-btn-secondary" href="/notebooks">Back to Notebooks</a>
			</div>
		</div>
	{:else if notebook}
		<div class="shared-nb-top">
			<a class="shared-nb-brand" href="/" aria-label="Materio">
				<img src="/assets/img/nba7z57r.webp" alt="Materio" />
			</a>
			<div class="shared-nb-top-actions">
				<button type="button" class="shared-nb-pill-btn" on:click={() => window.print()}>Print / PDF</button>
				<a class="shared-nb-pill-btn" href="/notebooks">Notebooks</a>
			</div>
		</div>
		<article class="shared-nb-sheet" style={coverStyle(notebook.cover)}>
			<div class="shared-nb-spine"></div>
			<div class="shared-nb-title-block">
				<h1 style="font-family: {fontFamily};">{notebook.title || 'Untitled Note'}</h1>
				<div class="shared-nb-meta">
					{#if notebook.updatedAt}
						<span>{new Date(notebook.updatedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</span>
						<span aria-hidden="true">·</span>
					{/if}
					<span class="shared-nb-badge">{notebook.visibility === 'public' ? 'Public' : 'Private'}</span>
					{#if notebook.linkedPdf?.name}
						<span class="shared-nb-badge">{notebook.linkedPdf.name}</span>
					{/if}
				</div>
			</div>
			<div class="notebook-editor-container shared-nb-paper-wrap">
				<div class="notebook-page">
					<main class="notebook-view shared-nb-body" bind:this={bodyEl} style="font-family: {fontFamily}; font-size: {fontSize};">
						{@html notebook.content || ''}
					</main>
					{#if Array.isArray(notebook.drawingObjects) && notebook.drawingObjects.length > 0}
						{#await import('$lib/components/NotebookDrawLayer.svelte') then mod}
							<svelte:component this={mod.default} active={false} objects={notebook.drawingObjects} containerEl={bodyEl} />
						{/await}
					{/if}
				</div>
			</div>
		</article>
	{/if}
</div>

<style>
	/* Isolated full-viewport canvas so app headers/wallpapers never bleed or overlap */
	.shared-nb-shell {
		position: fixed;
		inset: 0;
		z-index: 10000;
		overflow-y: auto;
		box-sizing: border-box;
		padding: 24px 24px 56px;
		background: var(--nb-board-shade, #e9e2d3);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 16px;
	}

	.shared-nb-top {
		width: min(980px, 100%);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-shrink: 0;
	}

	.shared-nb-brand {
		display: inline-flex;
		align-items: center;
		text-decoration: none;
	}

	.shared-nb-brand img {
		height: 28px;
		width: auto;
		display: block;
		object-fit: contain;
	}

	.shared-nb-top-actions {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-shrink: 0;
	}

	:global(body.dark-mode) .shared-nb-shell,
	:global(body.amoled-mode) .shared-nb-shell,
	:global(body.coffee-dark-mode) .shared-nb-shell {
		background: var(--nb-board-shade, #161412);
	}

	.shared-nb-state {
		box-sizing: border-box;
		max-width: 420px;
		width: 100%;
		margin-top: 14vh;
		padding: 28px 24px;
		text-align: center;
		background: var(--nb-paper, #f6f0e2);
		color: var(--nb-ink, #2e2a24);
		border: 1px solid var(--nb-paper-edge, rgba(0, 0, 0, 0.14));
		border-radius: 14px;
		box-shadow: 0 14px 40px rgba(0, 0, 0, 0.14);
	}

	.shared-nb-state h2 {
		margin: 0 0 8px;
		font-size: 19px;
	}

	.shared-nb-state p {
		margin: 0 0 18px;
		font-size: 13.5px;
		color: var(--nb-ink-soft, #6b6357);
	}

	.shared-nb-actions {
		display: flex;
		justify-content: center;
		gap: 8px;
	}

	.shared-nb-sheet {
		position: relative;
		box-sizing: border-box;
		flex-shrink: 0;
		width: min(980px, 100%);
		background: var(--nb-paper, #f6f0e2);
		color: var(--nb-ink, #2e2a24);
		border-radius: 12px;
		border: 1px solid var(--nb-paper-edge, rgba(0, 0, 0, 0.14));
		box-shadow: 0 18px 48px rgba(0, 0, 0, 0.18);
		overflow: hidden;
	}

	.shared-nb-spine {
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		width: 6px;
		background: var(--cover, #5c6470);
		z-index: 3;
	}

	.shared-nb-title-block {
		padding: 24px 28px 14px 32px;
		border-bottom: 1px solid var(--nb-paper-edge, rgba(0, 0, 0, 0.14));
	}

	.shared-nb-title-block h1 {
		margin: 0;
		font-size: clamp(22px, 3vw, 28px);
		line-height: 1.25;
		min-width: 0;
		word-break: break-word;
	}

	.shared-nb-pill-btn {
		border: 1px solid rgba(255, 255, 255, 0.22);
		background: rgba(255, 255, 255, 0.1);
		color: rgba(255, 255, 255, 0.9);
		border-radius: 999px;
		padding: 5px 12px;
		font-family: inherit;
		font-size: 12px;
		font-weight: 500;
		text-decoration: none;
		cursor: pointer;
		white-space: nowrap;
	}

	.shared-nb-pill-btn:hover {
		color: #fff;
		background: rgba(255, 255, 255, 0.18);
	}

	.shared-nb-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-top: 8px;
		font-size: 12px;
		color: var(--nb-ink-soft, #6b6357);
	}

	.shared-nb-badge {
		padding: 2px 9px;
		border-radius: 999px;
		background: rgba(0, 0, 0, 0.06);
		font-weight: 500;
	}

	.shared-nb-paper-wrap {
		overflow: visible;
	}

	.shared-nb-body {
		min-height: 420px;
	}

	@media (max-width: 640px) {
		.shared-nb-shell {
			padding: 14px 0 0;
			gap: 12px;
		}
		.shared-nb-top {
			padding: 0 14px;
			box-sizing: border-box;
		}
		.shared-nb-sheet {
			border-radius: 0;
			border: none;
			min-height: calc(100dvh - 54px);
		}
		.shared-nb-title-block {
			padding: 18px 16px 12px 22px;
		}
	}

	@media print {
		.shared-nb-shell {
			position: static;
			background: #fff;
			padding: 0;
			overflow: visible;
		}
		.shared-nb-sheet {
			box-shadow: none;
			border: none;
			border-radius: 0;
			width: 100%;
		}
		.shared-nb-top,
		.shared-nb-spine {
			display: none;
		}
	}
</style>
