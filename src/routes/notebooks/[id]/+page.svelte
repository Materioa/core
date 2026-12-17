<script>
	import { onMount, tick } from 'svelte';
	import { page } from '$app/stores';
	import { coverStyle } from '$lib/utils/notebookCover.js';
	import { loadNotebookAssets, renderFormulasAndCode } from '$lib/utils/asset-loader.js';

	const FONT_MAP = {
		default: "'OpenRunde', 'Open Runde', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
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
					<a class="notebook-btn notebook-btn-primary" href="/auth?next=/notebooks/{encodeURIComponent(noteId)}">Sign in</a>
				{/if}
				<a class="notebook-btn notebook-btn-secondary" href="/notebooks">Back to Notebooks</a>
			</div>
		</div>
	{:else if notebook}
		<article class="shared-nb-sheet" style={coverStyle(notebook.cover)}>
			<div class="shared-nb-spine"></div>
			<header class="shared-nb-header">
				<h1 style="font-family: {fontFamily};">{notebook.title || 'Untitled Note'}</h1>
				<div class="shared-nb-meta">
					<span>{notebook.updatedAt ? new Date(notebook.updatedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : ''}</span>
					<span class="shared-nb-badge">{notebook.visibility === 'public' ? 'Public' : 'Private'}</span>
					{#if notebook.linkedPdf?.name}
						<span class="shared-nb-badge">{notebook.linkedPdf.name}</span>
					{/if}
					<button type="button" class="shared-nb-print" on:click={() => window.print()}>Print / PDF</button>
				</div>
			</header>
			<main class="shared-nb-body" bind:this={bodyEl} style="font-family: {fontFamily};">
				{@html notebook.content || ''}
				{#if Array.isArray(notebook.drawingObjects) && notebook.drawingObjects.length > 0}
					{#await import('$lib/components/NotebookDrawLayer.svelte') then mod}
						<svelte:component this={mod.default} active={false} objects={notebook.drawingObjects} />
					{/await}
				{/if}
			</main>
		</article>
	{/if}
</div>

<style>
	.shared-nb-shell {
		min-height: 100dvh;
		padding: 32px 16px;
		background: var(--color-bg-body, #f3efe6);
		display: flex;
		justify-content: center;
		align-items: flex-start;
	}

	.shared-nb-state {
		max-width: 440px;
		width: 100%;
		margin-top: 12vh;
		padding: 32px 28px;
		text-align: center;
		background: var(--notebook-bg, #fff);
		border: 1px solid var(--notebook-border, rgba(0, 0, 0, 0.1));
		border-radius: 16px;
	}

	.shared-nb-state h2 {
		margin: 0 0 8px;
		font-size: 20px;
		color: var(--notebook-text, #222);
	}

	.shared-nb-state p {
		margin: 0 0 18px;
		font-size: 13.5px;
		color: var(--notebook-text-secondary, #666);
	}

	.shared-nb-actions {
		display: flex;
		justify-content: center;
		gap: 8px;
	}

	.shared-nb-sheet {
		position: relative;
		width: min(860px, 100%);
		background: var(--nb-paper, #f6f0e2);
		color: var(--nb-ink, #2e2a24);
		border-radius: 12px;
		border: 1px solid var(--nb-paper-edge, rgba(0, 0, 0, 0.14));
		box-shadow: 0 14px 40px rgba(0, 0, 0, 0.12);
		overflow: hidden;
	}

	.shared-nb-spine {
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		width: 6px;
		background: var(--cover, #5c6470);
	}

	.shared-nb-header {
		padding: 28px 34px 16px 38px;
		border-bottom: 1px solid var(--nb-paper-edge, rgba(0, 0, 0, 0.14));
	}

	.shared-nb-header h1 {
		margin: 0 0 8px;
		font-size: 28px;
		line-height: 1.25;
	}

	.shared-nb-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		font-size: 12px;
		color: var(--nb-ink-soft, #6b6357);
	}

	.shared-nb-badge {
		padding: 2px 9px;
		border-radius: 999px;
		background: rgba(0, 0, 0, 0.06);
		font-weight: 500;
	}

	.shared-nb-print {
		margin-left: auto;
		border: 1px solid var(--nb-paper-edge, rgba(0, 0, 0, 0.16));
		background: transparent;
		color: inherit;
		border-radius: 999px;
		padding: 4px 12px;
		font-family: inherit;
		font-size: 12px;
		cursor: pointer;
	}

	.shared-nb-body {
		position: relative;
		padding: 24px 34px 40px 38px;
		font-size: 15px;
		line-height: 1.75;
		min-height: 360px;
	}

	@media print {
		.shared-nb-shell { background: #fff; padding: 0; }
		.shared-nb-sheet { box-shadow: none; border: none; border-radius: 0; }
		.shared-nb-print, .shared-nb-spine { display: none; }
	}
</style>
