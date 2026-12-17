<script>
	import { createEventDispatcher, onMount } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Cursor01Icon,
		MinusSignIcon,
		ArrowUpRight01Icon,
		SquareIcon,
		CircleIcon,
		Undo02Icon,
		Redo02Icon,
		Delete02Icon,
		Tick02Icon
	} from '@hugeicons/core-free-icons';

	export let active = false;
	export let objects = []; // Vector drawing objects persisted on the note
	export let dark = false;
	export let containerEl = null; // #notebookEditor or #notebookView for block-anchored positioning

	const dispatch = createEventDispatcher();

	const QUICK_COLORS = [
		'#1f1d1a', // Charcoal Ink
		'#5c4636', // Walnut Sepia
		'#1d5bd6', // Cobalt Blue
		'#237a57', // Forest Green
		'#f5c438', // Sun Yellow
		'#d64545', // Crimson Red
		'#7c5cdb'  // Iris Violet
	];

	// 5 fixed thickness steps ordered thickest -> thinnest
	const THICKNESS_STEPS = {
		pencil: [10, 7, 5, 3, 1.5],
		brush: [26, 18, 12, 7, 4],
		highlighter: [38, 30, 22, 16, 11],
		fountain: [12, 8, 5.5, 3.5, 2]
	};

	let colorInputEl;

	const SHAPE_MODES = [
		{ id: 'select', label: 'Select', icon: Cursor01Icon },
		{ id: 'line', label: 'Line', icon: MinusSignIcon },
		{ id: 'arrow', label: 'Arrow', icon: ArrowUpRight01Icon },
		{ id: 'rect', label: 'Rectangle', icon: SquareIcon },
		{ id: 'circle', label: 'Circle', icon: CircleIcon }
	];

	// Each drawing accessory remembers its own color, thickness & opacity.
	let toolPrefs = {
		pencil: { color: '#4a453e', width: 2, opacity: 0.72 },
		brush: { color: '#ea4335', width: 10, opacity: 0.82 },
		highlighter: { color: '#f4c438', width: 22, opacity: 0.34 },
		fountain: { color: '#2e2a24', width: 3.5, opacity: 0.96 }
	};

	let activeTool = 'highlighter'; // 'pencil' | 'brush' | 'highlighter' | 'fountain' | 'eraser'
	let activeMode = 'draw'; // 'draw' | 'select' | 'line' | 'arrow' | 'rect' | 'circle'
	let showProps = false;       // Per-pen thickness + opacity popover (re-click active pen)
	let showColorPicker = false; // Separate color selector popover (color button on dock)
	let selectedId = null;

	let svgEl;
	let isDrawing = false;
	let draftObj = null;
	let shiftMap = {};
	let resizeTimer = null;
	let prevContainerEl = null;
	let prevObjCount = -1;
	let mutObserver = null;

	$: if (containerEl && containerEl !== prevContainerEl) {
		if (prevContainerEl) prevContainerEl.removeEventListener('input', onContainerInput);
		if (mutObserver) { mutObserver.disconnect(); mutObserver = null; }
		prevContainerEl = containerEl;
		containerEl.addEventListener('input', onContainerInput);
		if (typeof MutationObserver !== 'undefined') {
			mutObserver = new MutationObserver(onContainerInput);
			mutObserver.observe(containerEl, { childList: true, subtree: true, characterData: true });
		}
		setTimeout(recomputeShifts, 30);
	}
	$: if (objects && objects.length !== prevObjCount) {
		prevObjCount = objects.length;
		setTimeout(recomputeShifts, 30);
	}

	function onContainerInput() {
		clearTimeout(resizeTimer);
		resizeTimer = setTimeout(recomputeShifts, 80);
	}

	let undoStack = [];
	let redoStack = [];
	const MAX_HISTORY = 30;

	$: currentPrefs = toolPrefs[activeTool] || toolPrefs.highlighter;
	$: currentSizes = THICKNESS_STEPS[activeTool] || THICKNESS_STEPS.highlighter;
	$: canUndo = undoStack.length > 0;
	$: canRedo = redoStack.length > 0;
	$: selectedObj = objects.find((o) => o.id === selectedId) || null;
	$: selectedBox = selectedObj ? getShiftedBBox(selectedObj, shiftMap) : null;

	function getLineHeightPx() {
		if (typeof window === 'undefined' || !svgEl) return 32;
		const v = parseFloat(getComputedStyle(svgEl).getPropertyValue('--nb-line'));
		return Number.isFinite(v) && v > 0 ? v : 32;
	}

	function getLeafBlocks() {
		if (!containerEl) return [];
		const list = containerEl.querySelectorAll('p, div, h1, h2, h3, li, blockquote, pre');
		return list.length ? Array.from(list) : Array.from(containerEl.children || []);
	}

	function computeAnchorForY(yPos) {
		if (!svgEl) return null;
		const svgRect = svgEl.getBoundingClientRect();
		const svgTop = svgRect.top;
		const colW = Math.round(svgRect.width) || 800;
		const children = getLeafBlocks();
		if (!children.length) return { blockIdx: -1, fromBottom: false, dy: yPos, originY: yPos, linePx: getLineHeightPx(), colW };
		let bestIdx = 0;
		let bestDist = Infinity;
		let bestTop = 0;
		let bestBottom = 0;
		for (let i = 0; i < children.length; i++) {
			const r = children[i].getBoundingClientRect();
			const top = r.top - svgTop;
			const bottom = r.bottom - svgTop;
			if (yPos >= top - 4 && yPos <= bottom + 4) {
				bestIdx = i;
				bestTop = top;
				bestBottom = bottom;
				bestDist = 0;
				break;
			}
			const dist = Math.min(Math.abs(yPos - top), Math.abs(yPos - bottom));
			if (dist < bestDist) {
				bestDist = dist;
				bestIdx = i;
				bestTop = top;
				bestBottom = bottom;
			}
		}
		const fromBottom = yPos > bestBottom + 2;
		const refY = fromBottom ? bestBottom : bestTop;
		const textSnippet = (children[bestIdx]?.textContent || '').trim().slice(0, 48);
		return {
			blockIdx: bestIdx,
			blockText: textSnippet,
			fromBottom,
			dy: Math.round((yPos - refY) * 10) / 10,
			originY: Math.round(yPos * 10) / 10,
			linePx: getLineHeightPx(),
			colW
		};
	}

	function resolveAnchoredBlock(children, anchor) {
		if (!anchor || anchor.blockIdx < 0) return null;
		const atIdx = children[anchor.blockIdx];
		if (!anchor.blockText) return atIdx || null;
		if (atIdx && (atIdx.textContent || '').trim().slice(0, 48) === anchor.blockText) {
			return atIdx;
		}
		const match = children.find((el) => (el.textContent || '').trim().slice(0, 48) === anchor.blockText);
		return match || atIdx || null;
	}

	function recomputeShifts() {
		if (!containerEl || !svgEl || !objects.length) {
			if (Object.keys(shiftMap).length) shiftMap = {};
			return;
		}
		const svgRect = svgEl.getBoundingClientRect();
		const svgTop = svgRect.top;
		const curColW = svgRect.width || 800;
		const children = getLeafBlocks();
		const curLine = getLineHeightPx();
		const next = {};
		for (const obj of objects) {
			let shiftY = 0;
			let scaleX = 1;
			if (obj?.anchor && children.length) {
				const block = resolveAnchoredBlock(children, obj.anchor);
				if (block) {
					const br = block.getBoundingClientRect();
					const currentRefY = (obj.anchor.fromBottom ? br.bottom : br.top) - svgTop;
					const lineScale = curLine / (obj.anchor.linePx || 32);
					shiftY = Math.round((currentRefY + obj.anchor.dy * lineScale - obj.anchor.originY) * 10) / 10;
				}
			}
			// Fit wide diagrams inside narrower mobile screens without clipping
			const box = getObjectBBox(obj);
			if (box && box.x + box.w > curColW - 8) {
				scaleX = Math.max(0.4, Math.min(1, (curColW - 12) / (box.x + box.w)));
			}
			next[obj.id] = { y: shiftY, sx: scaleX };
		}
		shiftMap = next;
	}

	function getShiftedBBox(obj, map = shiftMap) {
		const box = getObjectBBox(obj);
		if (!box) return null;
		const entry = map?.[obj.id] || { y: 0, sx: 1 };
		const shiftY = typeof entry === 'number' ? entry : (entry.y || 0);
		const sx = typeof entry === 'number' ? 1 : (entry.sx || 1);
		return { ...box, x: box.x * sx, w: box.w * sx, y: box.y + shiftY };
	}

	function pushHistory() {
		undoStack = [...undoStack.slice(-(MAX_HISTORY - 1)), objects];
		redoStack = [];
	}

	function commitObjects(next) {
		dispatch('change', { objects: next });
	}

	function undo() {
		if (!canUndo) return;
		const prev = undoStack[undoStack.length - 1];
		undoStack = undoStack.slice(0, -1);
		redoStack = [...redoStack, objects];
		selectedId = null;
		commitObjects(prev);
	}

	function redo() {
		if (!canRedo) return;
		const next = redoStack[redoStack.length - 1];
		redoStack = redoStack.slice(0, -1);
		undoStack = [...undoStack, objects];
		selectedId = null;
		commitObjects(next);
	}

	function clearAll() {
		if (!objects.length) return;
		pushHistory();
		selectedId = null;
		commitObjects([]);
	}

	function deleteSelected() {
		if (!selectedId) return;
		pushHistory();
		const next = objects.filter((o) => o.id !== selectedId);
		selectedId = null;
		commitObjects(next);
	}

	function selectAccessory(tool) {
		showColorPicker = false;
		if (activeTool === tool && activeMode === 'draw' && tool !== 'eraser') {
			showProps = !showProps;
		} else {
			activeTool = tool;
			activeMode = 'draw';
			selectedId = null;
			showProps = false;
		}
	}

	function selectMode(mode) {
		activeMode = mode;
		showProps = false;
		showColorPicker = false;
		if (mode !== 'select') selectedId = null;
		if (mode !== 'select' && activeTool === 'eraser') activeTool = 'fountain';
	}

	function updatePref(key, value) {
		if (!toolPrefs[activeTool]) return;
		toolPrefs = {
			...toolPrefs,
			[activeTool]: { ...toolPrefs[activeTool], [key]: value }
		};
	}

	function getSvgPoint(e) {
		const rect = svgEl.getBoundingClientRect();
		return {
			x: Math.round((e.clientX - rect.left) * 10) / 10,
			y: Math.round((e.clientY - rect.top) * 10) / 10
		};
	}

	function pathFromPoints(pts) {
		if (!pts || !pts.length) return '';
		if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y} L ${pts[0].x + 0.1} ${pts[0].y + 0.1}`;
		let d = `M ${pts[0].x} ${pts[0].y}`;
		for (let i = 1; i < pts.length - 1; i++) {
			const mx = (pts[i].x + pts[i + 1].x) / 2;
			const my = (pts[i].y + pts[i + 1].y) / 2;
			d += ` Q ${pts[i].x} ${pts[i].y} ${mx} ${my}`;
		}
		const last = pts[pts.length - 1];
		d += ` L ${last.x} ${last.y}`;
		return d;
	}

	function arrowHeadPath(from, to, strokeWidth) {
		const angle = Math.atan2(to.y - from.y, to.x - from.x);
		const len = Math.max(10, strokeWidth * 3 + 6);
		const x1 = to.x - len * Math.cos(angle - Math.PI / 6);
		const y1 = to.y - len * Math.sin(angle - Math.PI / 6);
		const x2 = to.x - len * Math.cos(angle + Math.PI / 6);
		const y2 = to.y - len * Math.sin(angle + Math.PI / 6);
		return `M ${x1} ${y1} L ${to.x} ${to.y} L ${x2} ${y2}`;
	}

	function getObjectBBox(obj) {
		if (!obj) return null;
		const pad = Math.max(6, (obj.width || 4) / 2 + 4);
		if (obj.type === 'path' && obj.points?.length) {
			let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
			for (const p of obj.points) {
				if (p.x < minX) minX = p.x;
				if (p.y < minY) minY = p.y;
				if (p.x > maxX) maxX = p.x;
				if (p.y > maxY) maxY = p.y;
			}
			return { x: minX - pad, y: minY - pad, w: Math.max(12, maxX - minX + pad * 2), h: Math.max(12, maxY - minY + pad * 2) };
		}
		if (obj.from && obj.to) {
			const minX = Math.min(obj.from.x, obj.to.x);
			const minY = Math.min(obj.from.y, obj.to.y);
			const maxX = Math.max(obj.from.x, obj.to.x);
			const maxY = Math.max(obj.from.y, obj.to.y);
			return { x: minX - pad, y: minY - pad, w: Math.max(12, maxX - minX + pad * 2), h: Math.max(12, maxY - minY + pad * 2) };
		}
		return null;
	}

	function eraseAtPoint(pt) {
		const hit = objects.find((o) => {
			const box = getShiftedBBox(o);
			if (!box) return false;
			return pt.x >= box.x - 6 && pt.x <= box.x + box.w + 6 && pt.y >= box.y - 6 && pt.y <= box.y + box.h + 6;
		});
		if (hit) {
			if (!isDrawing) pushHistory();
			commitObjects(objects.filter((o) => o.id !== hit.id));
			return true;
		}
		return false;
	}

	function onObjectClick(e, obj) {
		if (!active) return;
		if (activeMode === 'select') {
			e.stopPropagation();
			selectedId = obj.id;
		} else if (activeTool === 'eraser' && activeMode === 'draw') {
			e.stopPropagation();
			pushHistory();
			commitObjects(objects.filter((o) => o.id !== obj.id));
		}
	}

	function onPointerDown(e) {
		if (!active || !svgEl) return;
		if (e.button !== 0 && e.pointerType === 'mouse') return;
		showProps = false;
		showColorPicker = false;

		if (activeMode === 'select') {
			// Clicking empty canvas clears selection
			if (e.target === svgEl) selectedId = null;
			return;
		}

		const pt = getSvgPoint(e);
		if (activeTool === 'eraser' && activeMode === 'draw') {
			pushHistory();
			isDrawing = true;
			svgEl.setPointerCapture?.(e.pointerId);
			eraseAtPoint(pt);
			return;
		}

		const prefs = toolPrefs[activeTool] || toolPrefs.highlighter;
		const id = `d_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
		isDrawing = true;
		svgEl.setPointerCapture?.(e.pointerId);

		if (activeMode === 'draw') {
			draftObj = {
				id,
				type: 'path',
				tool: activeTool,
				color: prefs.color,
				width: prefs.width,
				opacity: prefs.opacity,
				points: [pt]
			};
		} else {
			draftObj = {
				id,
				type: activeMode, // 'line' | 'arrow' | 'rect' | 'circle'
				tool: activeTool,
				color: prefs.color,
				width: Math.min(12, prefs.width),
				opacity: prefs.opacity,
				from: pt,
				to: pt
			};
		}
	}

	function onPointerMove(e) {
		if (!isDrawing || !active) return;
		const pt = getSvgPoint(e);
		if (activeTool === 'eraser' && activeMode === 'draw') {
			eraseAtPoint(pt);
			return;
		}
		if (!draftObj) return;
		if (draftObj.type === 'path') {
			const prev = draftObj.points[draftObj.points.length - 1];
			if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 2) {
				draftObj = { ...draftObj, points: [...draftObj.points, pt] };
			}
		} else {
			draftObj = { ...draftObj, to: pt };
		}
	}

	function onPointerUp() {
		if (!isDrawing) return;
		isDrawing = false;
		if (draftObj) {
			const box = getObjectBBox(draftObj);
			const anchor = box ? computeAnchorForY(box.y + box.h / 2) : null;
			const finalObj = anchor ? { ...draftObj, anchor } : draftObj;
			pushHistory();
			commitObjects([...objects, finalObj]);
			draftObj = null;
		}
	}

	function finishDrawing() {
		selectedId = null;
		showProps = false;
		showColorPicker = false;
		dispatch('close');
	}

	onMount(() => {
		const onKey = (e) => {
			if (!active) return;
			if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
				e.preventDefault();
				deleteSelected();
			} else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
				e.preventDefault();
				if (e.shiftKey) redo();
				else undo();
			} else if (e.key === 'Escape') {
				if (selectedId) {
					selectedId = null;
				} else if (showProps) {
					showProps = false;
				} else {
					finishDrawing();
				}
			}
		};
		const onWinResize = () => {
			clearTimeout(resizeTimer);
			resizeTimer = setTimeout(recomputeShifts, 60);
		};
		window.addEventListener('keydown', onKey, true);
		window.addEventListener('resize', onWinResize);
		const raf = requestAnimationFrame(recomputeShifts);
		return () => {
			window.removeEventListener('keydown', onKey, true);
			window.removeEventListener('resize', onWinResize);
			if (prevContainerEl) prevContainerEl.removeEventListener('input', onContainerInput);
			if (mutObserver) mutObserver.disconnect();
			clearTimeout(resizeTimer);
			cancelAnimationFrame(raf);
		};
	});
</script>

<!-- Crisp vector overlay rendered directly over the notebook page (Edit & Read modes) -->
{#if objects.length > 0 || active}
	<svg
		bind:this={svgEl}
		class="nb-vector-layer"
		class:is-active={active}
		class:is-select={active && activeMode === 'select'}
		class:is-eraser={active && activeTool === 'eraser' && activeMode === 'draw'}
		on:pointerdown={onPointerDown}
		on:pointermove={onPointerMove}
		on:pointerup={onPointerUp}
		on:pointercancel={onPointerUp}
	>
		{#each [...objects, ...(draftObj ? [draftObj] : [])] as obj (obj.id)}
			{@const isSelected = obj.id === selectedId}
			{@const tr = shiftMap[obj.id]}
			{@const shiftY = typeof tr === 'number' ? tr : (tr?.y || 0)}
			{@const sx = typeof tr === 'number' ? 1 : (tr?.sx || 1)}
			{@const tfm = `${shiftY ? `translate(0, ${shiftY}) ` : ''}${sx !== 1 ? `scale(${sx}, 1)` : ''}`.trim()}
			<g
				class="nb-draw-obj"
				class:is-selectable={active && (activeMode === 'select' || activeTool === 'eraser')}
				class:is-selected={isSelected}
				transform={tfm || undefined}
				style="opacity: {obj.opacity ?? 1}; mix-blend-mode: {obj.tool === 'highlighter' ? 'multiply' : 'normal'};"
				on:pointerdown={(e) => onObjectClick(e, obj)}
			>
				{#if obj.type === 'path'}
					<path
						d={pathFromPoints(obj.points)}
						fill="none"
						stroke={obj.color}
						stroke-width={obj.width}
						stroke-linecap={obj.tool === 'highlighter' ? 'butt' : 'round'}
						stroke-linejoin="round"
						stroke-dasharray={obj.tool === 'pencil' ? '0.5 0' : 'none'}
					/>
					{#if active && (activeMode === 'select' || activeTool === 'eraser')}
						<path d={pathFromPoints(obj.points)} fill="none" stroke="transparent" stroke-width={Math.max(14, obj.width + 10)} />
					{/if}
				{:else if obj.type === 'line' && obj.from && obj.to}
					<line x1={obj.from.x} y1={obj.from.y} x2={obj.to.x} y2={obj.to.y} stroke={obj.color} stroke-width={obj.width} stroke-linecap="round" />
					{#if active && (activeMode === 'select' || activeTool === 'eraser')}
						<line x1={obj.from.x} y1={obj.from.y} x2={obj.to.x} y2={obj.to.y} stroke="transparent" stroke-width={Math.max(14, obj.width + 10)} />
					{/if}
				{:else if obj.type === 'arrow' && obj.from && obj.to}
					<line x1={obj.from.x} y1={obj.from.y} x2={obj.to.x} y2={obj.to.y} stroke={obj.color} stroke-width={obj.width} stroke-linecap="round" />
					<path d={arrowHeadPath(obj.from, obj.to, obj.width)} fill="none" stroke={obj.color} stroke-width={obj.width} stroke-linecap="round" stroke-linejoin="round" />
				{:else if obj.type === 'rect' && obj.from && obj.to}
					<rect
						x={Math.min(obj.from.x, obj.to.x)}
						y={Math.min(obj.from.y, obj.to.y)}
						width={Math.abs(obj.to.x - obj.from.x)}
						height={Math.abs(obj.to.y - obj.from.y)}
						fill="none"
						stroke={obj.color}
						stroke-width={obj.width}
						rx="3"
					/>
				{:else if obj.type === 'circle' && obj.from && obj.to}
					<ellipse
						cx={(obj.from.x + obj.to.x) / 2}
						cy={(obj.from.y + obj.to.y) / 2}
						rx={Math.max(1, Math.abs(obj.to.x - obj.from.x) / 2)}
						ry={Math.max(1, Math.abs(obj.to.y - obj.from.y) / 2)}
						fill="none"
						stroke={obj.color}
						stroke-width={obj.width}
					/>
				{/if}
			</g>
		{/each}

		{#if active && selectedBox}
			<rect
				x={selectedBox.x}
				y={selectedBox.y}
				width={selectedBox.w}
				height={selectedBox.h}
				fill="none"
				stroke="var(--notebook-accent, #8a6c52)"
				stroke-width="1.5"
				stroke-dasharray="4 3"
				rx="4"
				pointer-events="none"
			/>
		{/if}
	</svg>

	<!-- Floating delete chip positioned right on the selected object -->
	{#if active && selectedBox}
		<button
			type="button"
			class="nb-obj-delete-chip"
			style="top: calc(var(--nb-line, 32px) + {Math.max(-24, selectedBox.y - 34)}px); left: calc(var(--nb-margin-x, 92px) + 18px + {Math.max(0, selectedBox.x + selectedBox.w - 76)}px);"
			on:click={deleteSelected}
		>
			<HugeiconsIcon icon={Delete02Icon} size="13" />
			<span>Delete</span>
		</button>
	{/if}
{/if}

{#if active}
	<div class="nb-marker-dock-anchor" class:is-dark={dark}>
		<!-- Separate Color Selector (applies to whichever pen is active) -->
		{#if showColorPicker && activeTool !== 'eraser'}
			<div class="nb-color-popover" class:is-dark={dark} role="dialog" aria-label="Color selector">
				{#each QUICK_COLORS as hex (hex)}
					<button
						type="button"
						class="nb-prop-dot"
						class:selected={currentPrefs.color.toLowerCase() === hex.toLowerCase()}
						style="--c: {hex};"
						aria-label="Color {hex}"
						on:click={() => { updatePref('color', hex); showColorPicker = false; }}
					></button>
				{/each}
				<div class="nb-prop-wheel-wrap" title="Custom color">
					<span class="nb-prop-dot nb-prop-wheel" aria-hidden="true"></span>
					<input
						bind:this={colorInputEl}
						type="color"
						class="nb-native-color-overlay"
						aria-label="Custom color"
						value={currentPrefs.color}
						on:input={(e) => updatePref('color', e.target.value)}
						on:change={(e) => updatePref('color', e.target.value)}
					/>
				</div>
			</div>
		{/if}

		<!-- Per-pen Thickness (5 decreasing dots) & Checkered Opacity popover (re-click active pen) -->
		{#if showProps && activeTool !== 'eraser'}
			<div class="nb-tool-props-popover" class:is-dark={dark} role="dialog" aria-label="Pen thickness and opacity">
				<!-- 5 fixed thickness dots: thickest -> thinnest -->
				<div class="nb-thickness-dots" role="radiogroup" aria-label="Stroke thickness">
					{#each currentSizes as sz, idx (sz)}
						{@const visualSize = [22, 17, 13, 9, 6][idx]}
						<button
							type="button"
							class="nb-thickness-btn"
							class:selected={Math.abs(currentPrefs.width - sz) < 0.8}
							title="{sz}px"
							aria-label="Thickness {sz}px"
							aria-checked={Math.abs(currentPrefs.width - sz) < 0.8}
							role="radio"
							on:click={() => updatePref('width', sz)}
						>
							<span
								class="nb-thickness-dot"
								style="width: {visualSize}px; height: {visualSize}px; background: {currentPrefs.color}; opacity: {Math.max(0.45, currentPrefs.opacity)};"
							></span>
						</button>
					{/each}
				</div>

				<div class="nb-props-divider"></div>

				<!-- Thick opacity slider with transparent checkerboard grid track -->
				<div class="nb-opacity-wrap" aria-label="Opacity">
					<div
						class="nb-opacity-track"
						style="--op-color: {currentPrefs.color};"
					>
						<input
							type="range"
							class="nb-opacity-range"
							min="0.1"
							max="1"
							step="0.02"
							value={currentPrefs.opacity}
							on:input={(e) => updatePref('opacity', Number(e.target.value))}
							aria-label="Opacity"
						/>
					</div>
					<span class="nb-opacity-label">{Math.round(currentPrefs.opacity * 100)}%</span>
				</div>
			</div>
		{/if}

		<div class="nb-marker-dock">
			<!-- Inline Select + Shapes strip (no dropdown) -->
			<div class="nb-dock-group">
				{#each SHAPE_MODES as sm (sm.id)}
					<button
						type="button"
						class="nb-dock-btn"
						class:active={activeMode === sm.id}
						title={sm.label}
						aria-label={sm.label}
						on:click={() => selectMode(sm.id)}
					>
						<HugeiconsIcon icon={sm.icon} size="16" />
					</button>
				{/each}
			</div>

			<div class="nb-dock-divider"></div>

			<!-- 5 Upright Realistic Accessories: Pencil, Brush, Highlighter, Fountain Pen, Eraser -->
			<div class="nb-markers-clip">
				<div class="nb-markers-row" role="tablist" aria-label="Drawing instruments">
					<!-- Pencil -->
					<button
						type="button"
						class="nb-marker-btn"
						class:active={activeMode === 'draw' && activeTool === 'pencil'}
						title="Pencil (click again to customize)"
						aria-label="Pencil"
						on:click={() => selectAccessory('pencil')}
					>
						<svg viewBox="0 0 38 110" class="nb-marker-svg" aria-hidden="true">
							<defs>
								<linearGradient id="nbWhiteBody" x1="0" x2="1" y1="0" y2="0">
									<stop offset="0%" stop-color="#e7e4df" />
									<stop offset="36%" stop-color="#ffffff" />
									<stop offset="76%" stop-color="#f2f0ec" />
									<stop offset="100%" stop-color="#d8d4ce" />
								</linearGradient>
							</defs>
							<!-- Graphite tip -->
							<path d="M16 14 L19 5 L22 14 Z" fill={toolPrefs.pencil.color} />
							<!-- Tapered collar -->
							<path d="M10 38 L16 14 L22 14 L28 38 Z" fill="#efe9df" stroke="#d9d2c7" stroke-width="0.6" />
							<!-- Body -->
							<rect x="10" y="38" width="18" height="72" rx="2" fill="url(#nbWhiteBody)" stroke="#dedad3" stroke-width="0.6" />
							<rect x="10" y="48" width="18" height="5" fill={toolPrefs.pencil.color} opacity="0.8" />
						</svg>
					</button>

					<!-- Brush Pen -->
					<button
						type="button"
						class="nb-marker-btn"
						class:active={activeMode === 'draw' && activeTool === 'brush'}
						title="Brush Pen (click again to customize)"
						aria-label="Brush Pen"
						on:click={() => selectAccessory('brush')}
					>
						<svg viewBox="0 0 38 110" class="nb-marker-svg" aria-hidden="true">
							<!-- Tapered brush bristle tip -->
							<path d="M14 34 C14 22 16 10 19 4 C22 10 24 22 24 34 Z" fill={toolPrefs.brush.color} opacity="0.92" />
							<path d="M15 34 C16 24 18 14 19 8 C20 14 21 24 22 34 Z" fill="#fff" opacity="0.22" />
							<!-- Ferrule collar -->
							<rect x="11" y="34" width="16" height="8" rx="1.5" fill="#f3f1ed" stroke="#d4d0c9" stroke-width="0.6" />
							<!-- Body -->
							<rect x="10" y="42" width="18" height="68" rx="3" fill="url(#nbWhiteBody)" stroke="#dedad3" stroke-width="0.6" />
							<circle cx="19" cy="54" r="2.2" fill={toolPrefs.brush.color} />
						</svg>
					</button>

					<!-- Highlighter (Chisel) -->
					<button
						type="button"
						class="nb-marker-btn"
						class:active={activeMode === 'draw' && activeTool === 'highlighter'}
						title="Highlighter (click again to customize)"
						aria-label="Highlighter"
						on:click={() => selectAccessory('highlighter')}
					>
						<svg viewBox="0 0 44 128" class="nb-marker-svg" aria-hidden="true">
							<!-- Chisel nib -->
							<path d="M15 20 L29 12 L29 28 L15 28 Z" fill={toolPrefs.highlighter.color} opacity="0.9" />
							<path d="M15 20 L21 16.5 L21 28 L15 28 Z" fill="#000" opacity="0.16" />
							<!-- Shoulder -->
							<path d="M10 42 L13 28 L31 28 L34 42 Z" fill="url(#nbWhiteBody)" stroke="#d8d4ce" stroke-width="0.6" />
							<!-- Wide flat barrel extending past dock bottom so it never floats -->
							<rect x="7" y="42" width="30" height="86" rx="4" fill="url(#nbWhiteBody)" stroke="#d8d4ce" stroke-width="0.6" />
							<rect x="7" y="54" width="30" height="9" fill={toolPrefs.highlighter.color} opacity="0.85" />
						</svg>
					</button>

					<!-- Fountain Pen -->
					<button
						type="button"
						class="nb-marker-btn"
						class:active={activeMode === 'draw' && activeTool === 'fountain'}
						title="Fountain Pen (click again to customize)"
						aria-label="Fountain Pen"
						on:click={() => selectAccessory('fountain')}
					>
						<svg viewBox="0 0 38 110" class="nb-marker-svg" aria-hidden="true">
							<!-- Metallic nib -->
							<path d="M19 4 L25 22 L22 34 L16 34 L13 22 Z" fill="#e5e3df" stroke="#b9b4ac" stroke-width="0.7" />
							<line x1="19" y1="6" x2="19" y2="23" stroke="#4a4640" stroke-width="0.9" />
							<circle cx="19" cy="23" r="1.4" fill="#4a4640" />
							<!-- Grip collar -->
							<rect x="13" y="34" width="12" height="5" rx="1" fill="#d8d4ce" />
							<!-- Sleek barrel -->
							<rect x="11" y="39" width="16" height="71" rx="3" fill="url(#nbWhiteBody)" stroke="#d8d4ce" stroke-width="0.6" />
							<!-- Ink window -->
							<rect x="16.5" y="49" width="5" height="36" rx="2.5" fill={toolPrefs.fountain.color} />
						</svg>
					</button>

					<!-- Eraser accessory -->
					<button
						type="button"
						class="nb-marker-btn nb-eraser-btn"
						class:active={activeMode === 'draw' && activeTool === 'eraser'}
						title="Eraser"
						aria-label="Eraser"
						on:click={() => selectAccessory('eraser')}
					>
						<svg viewBox="0 0 46 110" class="nb-marker-svg" aria-hidden="true">
							<rect x="7" y="28" width="32" height="82" rx="10" fill="url(#nbWhiteBody)" stroke="#d6d2cc" stroke-width="0.8" />
							<path d="M17 50 q3 -4 6 0 t6 0" fill="none" stroke="#b8b2a8" stroke-width="1.4" stroke-linecap="round" />
							<circle cx="20" cy="40" r="1.2" fill="#b8b2a8" />
							<circle cx="26" cy="40" r="1.2" fill="#b8b2a8" />
						</svg>
					</button>
				</div>
			</div>

			<div class="nb-dock-divider"></div>

			<!-- Separate Color Selector trigger + Actions -->
			<div class="nb-dock-group">
				{#if activeTool !== 'eraser'}
					<button
						type="button"
						class="nb-dock-btn nb-color-btn"
						class:active={showColorPicker}
						title="Pick color for active pen"
						aria-label="Pick color"
						on:click={() => { showColorPicker = !showColorPicker; showProps = false; }}
					>
						<span class="nb-active-swatch" style="background: {currentPrefs.color};"></span>
					</button>
				{/if}

				<button type="button" class="nb-dock-btn" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} on:click={undo}>
					<HugeiconsIcon icon={Undo02Icon} size="16" />
				</button>
				<button type="button" class="nb-dock-btn" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!canRedo} on:click={redo}>
					<HugeiconsIcon icon={Redo02Icon} size="16" />
				</button>
				<button type="button" class="nb-dock-btn nb-dock-danger" title="Clear all drawings" aria-label="Clear all drawings" disabled={!objects.length} on:click={clearAll}>
					<HugeiconsIcon icon={Delete02Icon} size="16" />
				</button>
				<button type="button" class="nb-dock-done-btn" on:click={finishDrawing}>
					<HugeiconsIcon icon={Tick02Icon} size="14" />
					<span>Done</span>
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.nb-vector-layer {
		position: absolute;
		top: var(--nb-line, 32px);
		left: calc(var(--nb-margin-x, 92px) + 18px);
		width: calc(100% - var(--nb-margin-x, 92px) - 18px);
		height: calc(100% - var(--nb-line, 32px));
		z-index: 4;
		pointer-events: none;
		overflow: hidden;
	}

	.nb-vector-layer.is-active {
		z-index: 14;
		pointer-events: auto;
		cursor: crosshair;
		touch-action: none;
	}

	.nb-vector-layer.is-select {
		cursor: default;
	}

	.nb-vector-layer.is-eraser {
		cursor: cell;
	}

	.nb-draw-obj.is-selectable {
		cursor: pointer;
	}

	.nb-obj-delete-chip {
		position: absolute;
		z-index: 22;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 5px 10px;
		border-radius: 999px;
		border: 1px solid rgba(234, 67, 53, 0.35);
		background: var(--notebook-bg, #fff);
		color: #ea4335;
		font-family: inherit;
		font-size: 11.5px;
		font-weight: 600;
		cursor: pointer;
		box-shadow: 0 4px 14px rgba(0, 0, 0, 0.14);
	}

	.nb-marker-dock-anchor {
		position: fixed;
		box-sizing: border-box;
		width: 100%;
		bottom: 18px;
		left: 0;
		right: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		pointer-events: none;
		z-index: 10010;
		padding: 0 16px;
	}

	.nb-color-popover,
	.nb-tool-props-popover {
		box-sizing: border-box;
		pointer-events: auto;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 14px;
		margin-bottom: 10px;
		border-radius: 999px;
		background: rgba(252, 250, 246, 0.98);
		border: 1px solid rgba(0, 0, 0, 0.1);
		box-shadow: 0 10px 28px rgba(0, 0, 0, 0.16);
		backdrop-filter: blur(10px);
	}

	.nb-color-popover.is-dark,
	.nb-tool-props-popover.is-dark {
		background: rgba(34, 31, 28, 0.98);
		border-color: rgba(255, 255, 255, 0.12);
		color: #ece6dc;
	}

	.nb-color-popover {
		gap: 8px;
		padding: 8px 12px;
	}

	.nb-color-btn {
		padding: 0;
	}

	.nb-color-btn .nb-active-swatch {
		width: 18px;
		height: 18px;
		border: 2px solid #fff;
		box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.18);
	}

	.nb-props-colors {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.nb-prop-dot {
		width: 20px;
		height: 20px;
		border-radius: 50%;
		border: none;
		padding: 0;
		background: var(--c);
		cursor: pointer;
		transition: transform 0.12s ease;
	}

	.nb-prop-dot:hover {
		transform: scale(1.12);
	}

	.nb-prop-dot.selected {
		box-shadow: 0 0 0 2px #fff, 0 0 0 3.5px var(--c);
	}

	.nb-prop-wheel-wrap {
		position: relative;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		overflow: hidden;
		flex-shrink: 0;
		cursor: pointer;
	}

	.nb-prop-wheel {
		width: 22px;
		height: 22px;
		background: conic-gradient(from 0deg, #ff4d4d, #ffd24d, #49c164, #35b4f0, #6a5af9, #ff4db8, #ff4d4d);
		display: block;
		border: 1.5px solid rgba(0, 0, 0, 0.14);
		box-sizing: border-box;
		pointer-events: none;
	}

	.nb-native-color-overlay {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		opacity: 0;
		border: 0;
		padding: 0;
		margin: 0;
		cursor: pointer;
		z-index: 2;
		-webkit-appearance: none;
		appearance: none;
	}

	.nb-props-divider {
		width: 1px;
		height: 22px;
		background: rgba(0, 0, 0, 0.1);
		flex-shrink: 0;
	}

	.is-dark .nb-props-divider {
		background: rgba(255, 255, 255, 0.14);
	}

	.nb-thickness-dots {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.nb-thickness-btn {
		width: 28px;
		height: 28px;
		border-radius: 50%;
		border: 1.5px solid transparent;
		background: transparent;
		padding: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition: background 0.12s ease, border-color 0.12s ease;
	}

	.nb-thickness-btn:hover {
		background: rgba(0, 0, 0, 0.06);
	}

	.is-dark .nb-thickness-btn:hover {
		background: rgba(255, 255, 255, 0.08);
	}

	.nb-thickness-btn.selected {
		border-color: var(--notebook-accent, #8a6c52);
		background: rgba(138, 108, 82, 0.12);
	}

	.nb-thickness-dot {
		border-radius: 50%;
		display: block;
		pointer-events: none;
	}

	.nb-opacity-wrap {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.nb-opacity-label {
		font-size: 11px;
		font-weight: 600;
		min-width: 32px;
		text-align: right;
		color: var(--nb-ink-soft, #6b6357);
		font-variant-numeric: tabular-nums;
	}

	.nb-opacity-track {
		position: relative;
		width: 112px;
		height: 16px;
		border-radius: 999px;
		overflow: hidden;
		border: 1px solid rgba(0, 0, 0, 0.14);
		/* Classic transparent checkerboard grid underneath color ramp */
		background-image:
			linear-gradient(to right, transparent, var(--op-color)),
			linear-gradient(45deg, #cfcfcf 25%, transparent 25%),
			linear-gradient(-45deg, #cfcfcf 25%, transparent 25%),
			linear-gradient(45deg, transparent 75%, #cfcfcf 75%),
			linear-gradient(-45deg, transparent 75%, #cfcfcf 75%);
		background-size: 100% 100%, 8px 8px, 8px 8px, 8px 8px, 8px 8px;
		background-position: 0 0, 0 0, 0 4px, 4px -4px, -4px 0;
		background-color: #fff;
	}

	.nb-opacity-range {
		-webkit-appearance: none;
		appearance: none;
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		background: transparent;
		cursor: pointer;
	}

	.nb-opacity-range::-webkit-slider-runnable-track {
		height: 16px;
		background: transparent;
	}

	.nb-opacity-range::-webkit-slider-thumb {
		-webkit-appearance: none;
		appearance: none;
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: #fff;
		border: 2px solid rgba(0, 0, 0, 0.45);
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
		cursor: pointer;
	}

	.nb-opacity-range::-moz-range-thumb {
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: #fff;
		border: 2px solid rgba(0, 0, 0, 0.45);
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
		cursor: pointer;
	}

	.nb-marker-dock {
		box-sizing: border-box;
		pointer-events: auto;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 12px;
		height: 74px;
		max-width: 100%;
		border-radius: 999px;
		background: rgba(252, 250, 246, 0.96);
		border: 1px solid rgba(0, 0, 0, 0.09);
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.16);
		backdrop-filter: blur(10px);
	}

	.is-dark .nb-marker-dock {
		background: rgba(34, 31, 28, 0.96);
		border-color: rgba(255, 255, 255, 0.11);
		box-shadow: 0 14px 36px rgba(0, 0, 0, 0.52);
	}

	.nb-dock-group {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.nb-dock-divider {
		width: 1px;
		height: 28px;
		background: rgba(0, 0, 0, 0.1);
		flex-shrink: 0;
	}

	.is-dark .nb-dock-divider {
		background: rgba(255, 255, 255, 0.12);
	}

	.nb-dock-btn {
		width: 32px;
		height: 32px;
		border-radius: 50%;
		border: 1px solid transparent;
		background: rgba(0, 0, 0, 0.045);
		color: #5a5248;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition: background 0.14s ease, color 0.14s ease;
	}

	.nb-dock-btn:hover:not(:disabled) {
		background: rgba(0, 0, 0, 0.09);
		color: #1f1b16;
	}

	.nb-dock-btn:disabled {
		opacity: 0.35;
		cursor: default;
	}

	.is-dark .nb-dock-btn {
		background: rgba(255, 255, 255, 0.08);
		color: #ddd6c7;
	}

	.nb-dock-btn.active {
		background: var(--notebook-accent, #8a6c52);
		color: #fff;
	}

	.nb-color-trigger {
		width: auto;
		padding: 0 9px;
		gap: 5px;
		border-radius: 999px;
	}

	.nb-active-swatch {
		width: 14px;
		height: 14px;
		border-radius: 50%;
		border: 1px solid rgba(0, 0, 0, 0.18);
	}

	.nb-dock-danger:hover:not(:disabled) {
		color: #ea4335;
		background: rgba(234, 67, 53, 0.12);
	}

	.nb-dock-done-btn {
		height: 32px;
		padding: 0 12px;
		border: none;
		border-radius: 999px;
		background: var(--notebook-accent, #8a6c52);
		color: #fff;
		font-family: inherit;
		font-size: 12px;
		font-weight: 600;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		cursor: pointer;
	}

	.nb-markers-clip {
		height: 108px;
		align-self: flex-end;
		display: flex;
		align-items: flex-end;
		overflow: hidden;
		padding: 0 2px;
	}

	.nb-markers-row {
		display: flex;
		align-items: flex-end;
		gap: 2px;
		height: 100%;
	}

	.nb-marker-btn {
		position: relative;
		width: 34px;
		height: 112px;
		padding: 0;
		border: none;
		background: transparent;
		cursor: pointer;
		transform: translateY(28px);
		transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), filter 0.2s ease;
		filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.12));
	}

	.nb-marker-btn.nb-eraser-btn {
		width: 40px;
	}

	.nb-marker-btn:hover {
		transform: translateY(20px);
	}

	.nb-marker-btn.active {
		transform: translateY(10px);
		filter: drop-shadow(0 5px 10px rgba(0, 0, 0, 0.2));
	}

	.nb-marker-svg {
		width: 100%;
		height: 112px;
		display: block;
	}

	@media (max-width: 820px) {
		.nb-marker-dock-anchor {
			padding: 0 16px 14px;
			bottom: 10px;
		}
		.nb-marker-dock {
			width: 100%;
			max-width: 400px;
			height: auto;
			border-radius: 22px;
			padding: 8px 14px 12px;
			display: grid;
			grid-template-columns: 1fr;
			gap: 8px;
			overflow: visible;
		}
		.nb-dock-divider {
			display: none;
		}
		/* Row 1: All 5 upright pens centered so none are ever clipped */
		.nb-markers-clip {
			order: 1;
			height: 78px;
			justify-content: center;
			align-self: center;
			width: 100%;
		}
		.nb-markers-row {
			justify-content: center;
			gap: 8px;
		}
		.nb-marker-btn {
			width: 34px;
			height: 82px;
			transform: translateY(18px);
		}
		.nb-marker-btn.nb-eraser-btn {
			width: 38px;
		}
		.nb-marker-btn.active {
			transform: translateY(5px);
		}
		.nb-marker-svg {
			height: 82px;
		}
		/* Row 2: Shapes on left, color + undo/redo/clear/done on right */
		.nb-dock-group {
			order: 2;
			justify-content: space-between;
			width: 100%;
			gap: 4px;
			flex-wrap: nowrap;
		}
		.nb-dock-btn {
			width: 30px;
			height: 30px;
			flex-shrink: 0;
		}
		.nb-dock-done-btn {
			height: 30px;
			padding: 0 10px;
			font-size: 11.5px;
			flex-shrink: 0;
		}
		.nb-tool-props-popover,
		.nb-color-popover {
			flex-wrap: wrap;
			justify-content: center;
			max-width: calc(100vw - 24px);
			border-radius: 16px;
		}
		.nb-opacity-track {
			width: 96px;
		}
	}
</style>
