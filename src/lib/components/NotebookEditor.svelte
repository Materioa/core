<script>
    import { onMount, onDestroy } from 'svelte';
    import { get } from 'svelte/store';
    import { activeModalStore, pdfModalStore, activeTab } from '$lib/stores.js';
    import { pushState, replaceState } from '$app/navigation';
    import { loadNotebookAssets, renderFormulasAndCode } from '$lib/utils/asset-loader.js';
    import HugeIcon from './HugeIcon.svelte';
    import { HugeiconsIcon } from '@hugeicons/svelte';
    import {
        LoaderIcon,
        HighlighterIcon,
        AiSketchIcon,
        TextFontIcon,
        ArrowUp02Icon,
        ArrowMoveDownRightIcon,
        AiEditingIcon,
        AiMagicIcon,
        TextColorIcon,
        TextAlignLeftIcon,
        TextAlignCenterIcon,
        TextAlignRightIcon,
        TextBoldIcon,
        TextItalicIcon,
        TextUnderlineIcon,
        TextSmallcapsIcon,
        ArrowTurnBackwardIcon,
        ArrowTurnForwardIcon
    } from '@hugeicons/core-free-icons';
    import { sfx } from '$lib/sounds/index.js';
    import { NOTEBOOK_COVERS, DEFAULT_COVER, randomCover, getCover, getRibbon, coverStyle } from '$lib/utils/notebookCover.js';
    import { getNotebookAuthToken, readScopedNotebooks, writeScopedNotebooks } from '$lib/utils/notebookStorage.js';

    let DrawLayerComp = null;
    let drawLayerPromise = null;
    function ensureDrawLayer() {
        if (DrawLayerComp) return;
        if (!drawLayerPromise) {
            drawLayerPromise = import('./NotebookDrawLayer.svelte')
                .then((m) => { DrawLayerComp = m.default; })
                .catch(() => { drawLayerPromise = null; });
        }
    }

    // Only load KaTeX, Highlight.js, and Mermaid when Read mode or Formula modal
    // is opened (or on initial note paint via paintEditor/renderView).
    $: if ($activeModalStore === 'notebook' && showMathModal) {
        loadNotebookAssets();
    }
    $: if ($activeModalStore === 'notebook' && (isDrawMode || drawingObjects.length > 0)) {
        ensureDrawLayer();
    }

    // Every open starts in edit mode. Read mode is a deliberate per-session
    // choice, so reopening a note should never drop the user into a view pane
    // they cannot type in.
    $: if ($activeModalStore !== 'notebook') {
        isViewMode = false;
        showCoverPicker = false;
        showBlockMenu = false;
        showFontMenu = false;
        showMoreMenu = false;
        showLinkModal = false;
        showMathModal = false;
        showImageModal = false;
        isDrawMode = false;
        activeLinkPopover = null;
        selectionMenu = null;
    }

    export let noteId = null;

    let title = 'Untitled Note';
    let contentHtml = '';
    let isSaving = false;
    let isLoadingContent = false;
    let saveStatusText = 'Saved locally';
    let wordCount = 0;
    let notebooks = [];
    let currentNotebookId = null;
    let currentLinkedPdf = null;
    // Read mode. The editor and the view pane are mutually exclusive surfaces —
    // the view pane is never mounted alongside a live contenteditable, which
    // is what previously left the editor underneath a read-only overlay.
    let isViewMode = false;
    let viewEl;
    let showLinkPdfModal = false;
    let showExportModal = false;
    let linkedPdfName = '';
    let showAiOverlay = false;
    let aiPrompt = '';
    let aiGenerating = false;
    let aiError = '';
    let aiAbortController = null;
    let aiSlashIdx = 0;
    let aiSelectedContext = null; // { text, range }
    let pendingAiDiff = null; // { prevContentHtml }
    let aiTalkMode = false;
    let aiTalkAnswer = null; // { html, text }
    let aiTalkHistory = []; // { role, content } - lives only for current /talk session
    let aiNotebookMemory = []; // string[] - important facts kept for current notebook session

    const AI_SLASH_COMMANDS = [
        { cmd: '/talk', label: 'Talk to note', desc: 'Answer in chat box without editing page', mode: 'talk', prompt: '' },
        { cmd: '/rewrite', label: 'Rewrite page', desc: 'Rewrite and polish the entire note', intent: 'edit_page', prompt: 'Rewrite and improve the entire note for clarity, flow, and structure while keeping all key information.' },
        { cmd: '/rephrase', label: 'Rephrase', desc: 'Rewrite selected text more clearly', prompt: 'Rephrase the selected text more clearly while preserving its meaning.' },
        { cmd: '/summarize', label: 'Summarize', desc: 'Condense note or linked PDF into key bullets', prompt: 'Summarize the current note and linked PDF into concise bullet points.' },
        { cmd: '/study', label: 'Study guide', desc: 'Structured revision guide with key concepts', prompt: 'Create a clear, structured exam study guide from this topic.' },
        { cmd: '/takeaways', label: 'Key takeaways', desc: 'Top 5 essential points to remember', prompt: 'List the 5 most important key takeaways.' },
        { cmd: '/simplify', label: 'Simplify', desc: 'Explain in plain terms with an example', prompt: 'Explain the concepts in this note in simpler terms with one concrete example.' },
        { cmd: '/outline', label: 'Outline', desc: 'Organize thoughts into clean headings', intent: 'edit_page', prompt: 'Organize this note into a clean structured outline with headings and subpoints.' },
        { cmd: '/fix', label: 'Fix writing', desc: 'Polish grammar, clarity, and flow', intent: 'edit_page', prompt: 'Rewrite and polish the current note text for clarity, grammar, and flow while keeping the meaning.' },
        { cmd: '/quiz', label: 'Practice quiz', desc: '3 quick self-test questions with answers', prompt: 'Generate 3 short practice quiz questions with concise answers based on this note.' }
    ];

    $: aiSlashQuery = aiPrompt.startsWith('/') && !aiPrompt.slice(1).includes(' ') ? aiPrompt.slice(1).trim().toLowerCase() : null;
    $: filteredSlashCommands = aiSlashQuery === null
        ? []
        : AI_SLASH_COMMANDS.filter((c) => c.cmd.slice(1).includes(aiSlashQuery) || c.label.toLowerCase().includes(aiSlashQuery));
    $: if (aiSlashIdx >= filteredSlashCommands.length) aiSlashIdx = 0;

    function runSlashCommand(item) {
        if (!item) return;
        if (item.mode === 'talk') {
            aiTalkMode = true;
            aiPrompt = '';
            aiError = '';
            setTimeout(() => document.getElementById('aiPromptInput')?.focus(), 10);
            return;
        }
        aiTalkMode = false;
        aiTalkAnswer = null;
        aiPrompt = item.prompt;
        submitAi(item.intent || 'auto');
    }

    function handleAiKeydown(e) {
        if (filteredSlashCommands.length > 0) {
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                aiSlashIdx = (aiSlashIdx + 1) % filteredSlashCommands.length;
                return;
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                aiSlashIdx = (aiSlashIdx - 1 + filteredSlashCommands.length) % filteredSlashCommands.length;
                return;
            }
            if (e.key === 'Tab') {
                e.preventDefault();
                const picked = filteredSlashCommands[aiSlashIdx];
                if (picked?.mode === 'talk') {
                    aiTalkMode = true;
                    aiPrompt = '';
                } else if (picked?.prompt) {
                    aiPrompt = picked.prompt;
                }
                return;
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                runSlashCommand(filteredSlashCommands[aiSlashIdx]);
                return;
            }
        }
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submitAi();
        }
    }
    let showDelete = false;

    // --- Custom modals (Link, Formula, Image) ----------------------------
    let savedSelectionRange = null;

    let showLinkModal = false;
    let linkUrlInput = '';
    let linkTextInput = '';
    let editingLinkEl = null;
    let activeLinkPopover = null; // { el, href, text, top, left }

    let showMathModal = false;
    let mathExprInput = '';
    let mathPreviewEl;
    let mathDisplayMode = false;
    let editingMathEl = null;
    let selectionMenu = null; // { text, range, top, left }

    let showImageModal = false;
    let imageUrlInput = '';
    let imageAltInput = '';
    let showShareModal = false;
    let noteVisibility = 'private'; // 'private' | 'public'
    let shareCopied = false;
    let shareSaving = false;
    let shareError = '';
    function getShareBaseUrl() {
        if (typeof window === 'undefined') return 'https://getmaterio.app';
        const host = window.location.hostname || '';
        const proto = window.location.protocol || '';
        // Desktop (Tauri), Mobile (Capacitor), and local dev shells should share
        // the canonical public domain rather than localhost / app schemes.
        if (proto === 'capacitor:' || proto === 'tauri:' || host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost')) {
            return 'https://getmaterio.app';
        }
        return window.location.origin;
    }

    $: shareUrl = currentNotebookId
        ? `${getShareBaseUrl()}/notebooks/shared/${encodeURIComponent(currentNotebookId)}`
        : '';

    async function openShareModal() {
        closeMenus();
        shareError = '';
        shareCopied = false;
        if (!currentNotebookId) {
            saveNote(false);
        }
        showShareModal = true;
    }

    async function setNoteVisibility(nextVis) {
        if (!currentNotebookId || shareSaving) return;
        noteVisibility = nextVis === 'public' ? 'public' : 'private';
        shareError = '';
        shareSaving = true;
        saveNote(false);
        const token = getAuthToken();
        if (token) {
            try {
                const res = await fetch('/api/v2/features?action=notebooks', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        subAction: 'setVisibility',
                        id: currentNotebookId,
                        visibility: noteVisibility
                    })
                });
                if (!res.ok) {
                    const data = await res.json().catch(() => ({}));
                    shareError = data?.error || 'Could not update visibility.';
                }
            } catch {
                shareError = 'Network error while updating visibility.';
            }
        } else {
            shareError = 'Sign in to sync and share this notebook link.';
        }
        shareSaving = false;
    }

    async function copyShareUrl() {
        if (!shareUrl) return;
        try {
            await navigator.clipboard.writeText(shareUrl);
            shareCopied = true;
            setTimeout(() => shareCopied = false, 2000);
        } catch {
            shareError = 'Copy failed — select and copy the URL manually.';
        }
    }
    let isDrawMode = false;
    let drawingObjects = [];
    let showHighlightMenu = false;
    let activeHighlightColor = 'rgba(244, 196, 56, 0.45)';
    const HIGHLIGHT_COLORS = [
        { label: 'Yellow', value: 'rgba(244, 196, 56, 0.45)' },
        { label: 'Green', value: 'rgba(73, 193, 100, 0.38)' },
        { label: 'Blue', value: 'rgba(53, 116, 240, 0.32)' },
        { label: 'Pink', value: 'rgba(234, 67, 133, 0.32)' },
        { label: 'Orange', value: 'rgba(255, 145, 50, 0.38)' }
    ];

    function applyTextHighlight(color) {
        if (!editorEl) return;
        showHighlightMenu = false;
        editorEl.focus();
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        const range = sel.getRangeAt(0);

        if (!color) {
            // Unwrap any highlight <mark> touching the selection
            const node = range.commonAncestorContainer;
            const el = node.nodeType === 3 ? node.parentElement : node;
            const mark = el?.closest?.('mark.nb-hl-mark');
            if (mark && editorEl.contains(mark)) {
                const parent = mark.parentNode;
                while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
                parent.removeChild(mark);
                handleEditorInput();
            } else {
                try {
                    document.execCommand('hiliteColor', false, 'transparent');
                    handleEditorInput();
                } catch {}
            }
            return;
        }

        if (range.collapsed) return;
        activeHighlightColor = color;
        try {
            const mark = document.createElement('mark');
            mark.className = 'nb-hl-mark';
            mark.style.setProperty('--hl-color', color);
            const contents = range.extractContents();
            mark.appendChild(contents);
            range.insertNode(mark);
            sel.removeAllRanges();
            const after = document.createRange();
            after.setStartAfter(mark);
            after.collapse(true);
            sel.addRange(after);
            handleEditorInput();
        } catch {
            // Fallback for cross-block selections
            try {
                document.execCommand('hiliteColor', false, color);
                handleEditorInput();
            } catch {}
        }
    }

    // --- PDF library search (from CDN resource.lib.json) -----------------
    let pdfSearchQuery = '';
    let pdfLibraryItems = [];
    let isLoadingPdfLib = false;
    let pdfLibLoaded = false;
    let pdfLibError = '';

    const SEMESTER_LABELS = { 9: 'Additional Resources', 9999: 'Vault' };

    async function ensurePdfLibraryLoaded() {
        if (pdfLibLoaded || isLoadingPdfLib) return;
        isLoadingPdfLib = true;
        pdfLibError = '';
        try {
            const cdnUrl = 'https://cdn.getmaterio.app/databases/beta/resource.lib.json';
            let res = await fetch(cdnUrl).catch(() => null);
            if (!res || !res.ok) {
                res = await fetch('/assets/data/resource.lib.json').catch(() => null);
            }
            if (!res || !res.ok) {
                throw new Error('Could not load PDF library.');
            }
            const raw = await res.json();
            const items = [];
            for (const [semKey, semVal] of Object.entries(raw || {})) {
                if (semKey === '9999' || !semVal || typeof semVal !== 'object') continue;
                const semesterLabel = SEMESTER_LABELS[semKey] || `Sem ${semKey}`;
                for (const [subject, categories] of Object.entries(semVal)) {
                    if (!Array.isArray(categories)) continue;
                    for (const cat of categories) {
                        const category = cat?.type || '';
                        const list = Array.isArray(cat?.content) ? cat.content : [];
                        for (const entry of list) {
                            if (typeof entry === 'string') {
                                items.push({ name: entry, url: '', subject, semester: semKey, semesterLabel, category });
                            } else if (entry && typeof entry === 'object') {
                                items.push({
                                    name: entry.name || entry.title || 'Untitled PDF',
                                    url: entry.url || '',
                                    subject,
                                    semester: semKey,
                                    semesterLabel,
                                    category
                                });
                            }
                        }
                    }
                }
            }
            pdfLibraryItems = items;
            pdfLibLoaded = true;
        } catch (err) {
            pdfLibError = err?.message || 'Failed to load PDF library.';
        } finally {
            isLoadingPdfLib = false;
        }
    }

    $: filteredPdfItems = (() => {
        const q = pdfSearchQuery.trim().toLowerCase();
        if (!q) return pdfLibraryItems.slice(0, 60);
        const terms = q.split(/\s+/).filter(Boolean);
        return pdfLibraryItems
            .filter((item) => {
                const hay = `${item.name} ${item.subject} ${item.category} ${item.semesterLabel}`.toLowerCase();
                return terms.every((t) => hay.includes(t));
            })
            .slice(0, 60);
    })();

    function openLinkPdfModal() {
        showLinkPdfModal = true;
        pdfSearchQuery = '';
        ensurePdfLibraryLoaded();
    }

    function linkPdfItem(item) {
        currentLinkedPdf = {
            name: item.name,
            url: item.url || '',
            subject: item.subject || '',
            semester: item.semester || '',
            category: item.category || ''
        };
        linkedPdfName = item.name;
        showLinkPdfModal = false;
        sfx('ready', { emphasis: 'subtle' });
        saveNote(false);
    }

    function unlinkPdf() {
        currentLinkedPdf = null;
        linkedPdfName = '';
        sfx('tap', { emphasis: 'subtle' });
        saveNote(false);
    }

    // --- Font options (Windows prebuilt + cross-OS fallbacks) ------------
    const FONT_OPTIONS = [
        {
            id: 'default',
            label: 'Default',
            preview: 'Aa',
            family: "'Allo', 'Allo Friendly', 'OpenRunde', 'Open Runde', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
            meta: 'Clean sans'
        },
        {
            id: 'ink-free',
            label: 'Ink Free',
            preview: 'Aa',
            family: "'Ink Free', 'Noteworthy', 'Marker Felt', 'Casual', 'Comic Neue', 'Segoe Print', cursive",
            meta: 'Handwriting'
        },
        {
            id: 'bradley-hand',
            label: 'Bradley Hand',
            preview: 'Aa',
            family: "'Bradley Hand', 'Bradley Hand ITC', 'Apple Chancery', 'Caveat', 'Chalkboard SE', 'Casual', 'URW Chancery L', cursive",
            meta: 'Handwritten script'
        },
        {
            id: 'serif',
            label: 'Serif',
            preview: 'Aa',
            family: "Georgia, 'New York', 'Times New Roman', 'Liberation Serif', serif",
            meta: 'Editorial'
        },
        {
            id: 'mono',
            label: 'Mono',
            preview: 'Aa',
            family: "'Cascadia Mono', 'SF Mono', Menlo, Consolas, 'Roboto Mono', 'Liberation Mono', monospace",
            meta: 'Code & notes'
        }
    ];
    let currentFont = 'default';
    $: activeFontFamily = (FONT_OPTIONS.find((f) => f.id === currentFont) || FONT_OPTIONS[0]).family;
    $: activeFontLabel = (FONT_OPTIONS.find((f) => f.id === currentFont) || FONT_OPTIONS[0]).label;

    function setNoteFont(fontId) {
        currentFont = fontId;
        showFontMenu = false;
        sfx('toggle', { emphasis: 'subtle' });
        saveNote(false);
    }

    // --- toolbar popovers ------------------------------------------------
    let showBlockMenu = false;
    let showFontMenu = false;
    let showMoreMenu = false;

    const BLOCK_LEVELS = [
        { key: '¶', label: 'Body text', action: 'paragraph' },
        { key: 'H1', label: 'Heading 1', action: 'heading1' },
        { key: 'H2', label: 'Heading 2', action: 'heading2' },
        { key: 'H3', label: 'Heading 3', action: 'heading3' }
    ];

    let showTextColorMenu = false;
    let showFontSizeMenu = false;
    let selectionSubMenu = null; // null | 'color' | 'font' | 'size' | 'align'
    let activeTextColor = '';
    const TEXT_COLORS = [
        { label: 'Default', value: '' },
        { label: 'Ink', value: '#1f1d1a' },
        { label: 'Sepia', value: '#6f5648' },
        { label: 'Blue', value: '#1d5bd6' },
        { label: 'Green', value: '#237a57' },
        { label: 'Red', value: '#d64545' },
        { label: 'Violet', value: '#7c5cdb' }
    ];
    const FONT_SIZES = [
        { label: 'S', px: '13px', title: 'Small' },
        { label: 'M', px: '15px', title: 'Normal' },
        { label: 'L', px: '18px', title: 'Large' },
        { label: 'XL', px: '22px', title: 'Extra Large' }
    ];
    let currentFontSize = '15px';

    function applySelectionFont(family, targetRange = null) {
        if (!editorEl) return;
        selectionSubMenu = null;
        const sel = window.getSelection();
        if (targetRange && sel) {
            sel.removeAllRanges();
            sel.addRange(targetRange);
        }
        if (sel && sel.rangeCount && !sel.isCollapsed && editorEl.contains(sel.anchorNode)) {
            const r = sel.getRangeAt(0);
            try {
                const ancEl = r.commonAncestorContainer.nodeType === 3
                    ? r.commonAncestorContainer.parentElement
                    : r.commonAncestorContainer;
                const existingSpan = ancEl?.closest?.('span[style*="font-family"]');
                if (existingSpan && editorEl.contains(existingSpan) && existingSpan.textContent === r.toString()) {
                    existingSpan.style.fontFamily = family;
                    const nextR = document.createRange();
                    nextR.selectNodeContents(existingSpan);
                    sel.removeAllRanges();
                    sel.addRange(nextR);
                    if (selectionMenu) selectionMenu = { ...selectionMenu, range: nextR.cloneRange() };
                    handleEditorInput();
                    return;
                }
                const frag = r.extractContents();
                frag.querySelectorAll?.('span[style*="font-family"]').forEach((s) => { s.style.fontFamily = ''; });
                const span = document.createElement('span');
                span.style.fontFamily = family;
                span.appendChild(frag);
                r.insertNode(span);
                const nextR = document.createRange();
                nextR.selectNodeContents(span);
                sel.removeAllRanges();
                sel.addRange(nextR);
                if (selectionMenu) selectionMenu = { ...selectionMenu, range: nextR.cloneRange() };
                handleEditorInput();
            } catch {}
        }
    }

    function applyTextColor(color, targetRange = null) {
        if (!editorEl) return;
        showTextColorMenu = false;
        selectionSubMenu = null;
        if (targetRange) {
            const sel = window.getSelection();
            if (sel) { sel.removeAllRanges(); sel.addRange(targetRange); }
        }
        editorEl.focus();
        activeTextColor = color || '';
        try {
            if (!color) {
                document.execCommand('removeFormat', false, null);
            } else {
                document.execCommand('foreColor', false, color);
            }
            handleEditorInput();
        } catch {}
    }

    function applyFontSize(px, targetRange = null) {
        if (!editorEl) return;
        showFontSizeMenu = false;
        selectionSubMenu = null;
        const sel = window.getSelection();
        if (targetRange && sel) {
            sel.removeAllRanges();
            sel.addRange(targetRange);
        }
        if (sel && sel.rangeCount && !sel.isCollapsed && editorEl.contains(sel.anchorNode)) {
            const r = sel.getRangeAt(0);
            try {
                const ancEl = r.commonAncestorContainer.nodeType === 3
                    ? r.commonAncestorContainer.parentElement
                    : r.commonAncestorContainer;
                const existingSpan = ancEl?.closest?.('span[style*="font-size"]');
                if (existingSpan && editorEl.contains(existingSpan) && existingSpan.textContent === r.toString()) {
                    existingSpan.style.fontSize = px;
                    const nextR = document.createRange();
                    nextR.selectNodeContents(existingSpan);
                    sel.removeAllRanges();
                    sel.addRange(nextR);
                    if (selectionMenu) selectionMenu = { ...selectionMenu, range: nextR.cloneRange() };
                    handleEditorInput();
                    return;
                }
                const frag = r.extractContents();
                frag.querySelectorAll?.('span[style*="font-size"]').forEach((s) => { s.style.fontSize = ''; });
                const span = document.createElement('span');
                span.style.fontSize = px;
                span.appendChild(frag);
                r.insertNode(span);
                const nextR = document.createRange();
                nextR.selectNodeContents(span);
                sel.removeAllRanges();
                sel.addRange(nextR);
                if (selectionMenu) selectionMenu = { ...selectionMenu, range: nextR.cloneRange() };
                handleEditorInput();
            } catch {}
        } else {
            currentFontSize = px;
            saveNote(false);
        }
    }

    function applyAlignment(align, targetRange = null) {
        if (!editorEl) return;
        selectionSubMenu = null;
        if (targetRange) {
            const sel = window.getSelection();
            if (sel) { sel.removeAllRanges(); sel.addRange(targetRange); }
        }
        editorEl.focus();
        const cmd = align === 'center' ? 'justifyCenter' : align === 'right' ? 'justifyRight' : 'justifyLeft';
        try {
            document.execCommand(cmd, false, null);
            handleEditorInput();
        } catch {}
    }

    function toggleMenu(which) {
        showBlockMenu = which === 'block' ? !showBlockMenu : false;
        showFontMenu = which === 'font' ? !showFontMenu : false;
        showFontSizeMenu = which === 'size' ? !showFontSizeMenu : false;
        showMoreMenu = which === 'more' ? !showMoreMenu : false;
        showHighlightMenu = which === 'highlight' ? !showHighlightMenu : false;
        showTextColorMenu = which === 'textColor' ? !showTextColorMenu : false;
    }

    function closeMenus() {
        showBlockMenu = false;
        showFontMenu = false;
        showFontSizeMenu = false;
        showMoreMenu = false;
        showHighlightMenu = false;
        showTextColorMenu = false;
    }

    /** Applies a toolbar action and dismisses the menu it came from. */
    function runAndClose(which, action) {
        closeMenus();
        handleToolbar(action);
    }
    let currentCover = DEFAULT_COVER;
    let createdAt = null;
    let updatedAt = null;
    let showCoverPicker = false;

    let editorEl;
    // Named so onDestroy can remove it — it used to be an anonymous listener
    // that accumulated one entry per mount.
    let onNotebookUpdate = null;

    // --- read mode ------------------------------------------------------

    /**
     * Renders the note into the read pane. KaTeX/highlight.js are loaded
     * asynchronously, so this has to run after they resolve — calling it
     * synchronously is why formulas never appeared: the renderers simply were
     * not on `window` yet. The pane deliberately lacks the `notebook-editor`
     * class, which renderMathInElement ignores by design.
     */
    let lastViewRenderKey = '';

    async function renderView() {
        if (!viewEl) return;
        const key = `${currentNotebookId || ''}|${contentHtml || ''}`;
        if (key === lastViewRenderKey && viewEl.childNodes.length > 0) return;
        lastViewRenderKey = key;
        viewEl.innerHTML = contentHtml || '';
        try {
            await loadNotebookAssets();
        } catch {}
        if (!viewEl || !isViewMode) return;
        hydrateMathNodes(viewEl);
        renderFormulasAndCode(viewEl);
    }

    function setViewMode(next) {
        if (isViewMode === next) return;
        if (next) {
            // Commit whatever is in the editor before reading it back.
            if (editorEl) contentHtml = editorEl.innerHTML;
            isViewMode = true;
            updateWordCount();
            // The pane mounts on the next tick; render once it exists.
            tick().then(() => renderView());
        } else {
            isViewMode = false;
            // Returning to edit: put the raw HTML back in a live editor so the
            // caret has something to work with.
            tick().then(() => {
                if (editorEl) {
                    editorEl.innerHTML = contentHtml || '';
                    editorEl.focus();
                }
            });
        }
        sfx(next ? 'open' : 'tap', { emphasis: 'subtle' });
    }

    // svelte 4-compatible tick
    function tick() {
        return new Promise((resolve) => setTimeout(resolve, 0));
    }

    // Renders read mode whenever the pane mounts or its content changes.
    // The `{@html}`-free view is written imperatively because KaTeX swaps raw
    // text for rendered nodes; a reactive `{@html}` would fight that.
    $: if (isViewMode && viewEl && contentHtml !== undefined) {
        renderView();
    } else if (!isViewMode) {
        lastViewRenderKey = '';
    }

    // --- cover / title --------------------------------------------------

    function setCover(coverId) {
        currentCover = coverId;
        showCoverPicker = false;
        sfx('toggle', { emphasis: 'subtle' });
        saveNote(false);
    }

    function formatDate(value) {
        if (!value) return '';
        try {
            return new Date(value).toLocaleDateString(undefined, {
                year: 'numeric', month: 'short', day: 'numeric'
            });
        } catch {
            return '';
        }
    }

    onMount(() => {
        notebooks = readScopedNotebooks();
        if (noteId) {
            loadSpecificNotebook(noteId);
        }
        if (typeof window !== 'undefined') {
            onNotebookUpdate = () => {
                notebooks = readScopedNotebooks();
            };
            window.addEventListener('notebook:update', onNotebookUpdate);

            window.createNewNotebook = (isGeneral) => {
                notebooks = readScopedNotebooks();

                const pdfState = get(pdfModalStore);
                const isPopupOpen = pdfState && pdfState.isOpen && pdfState.pdfUrl;
                if (!isGeneral && isPopupOpen) {
                    const existing = notebooks.find(n => n.linkedPdf && (n.linkedPdf.url === pdfState.pdfUrl || n.linkedPdf.name === (pdfState.topic || pdfState.title)));
                    if (existing) {
                        title = existing.title;
                        contentHtml = existing.content;
                        currentNotebookId = existing.id;
                        currentLinkedPdf = existing.linkedPdf;
                        linkedPdfName = existing.linkedPdf?.name || '';
                        currentCover = existing.cover || DEFAULT_COVER;
                        currentFont = existing.font || 'default';
            currentFontSize = existing.fontSize || '15px';
                        noteVisibility = existing.visibility === 'public' ? 'public' : 'private';
                        drawingObjects = Array.isArray(existing.drawingObjects) ? existing.drawingObjects : [];
                        createdAt = existing.createdAt || null;
                        updatedAt = existing.updatedAt || null;
                        showDelete = true;
                        isViewMode = true;
                        openEditor();
                        return;
                    }
                    title = `Notes on ${pdfState.topic || pdfState.title || 'PDF'}`;
                    contentHtml = '';
                    currentNotebookId = null;
                    currentLinkedPdf = { url: pdfState.pdfUrl, name: pdfState.topic || pdfState.title, subject: pdfState.subject, semester: pdfState.semester, category: pdfState.category };
                    linkedPdfName = currentLinkedPdf.name;
                    currentFont = 'default';
                currentFontSize = '15px';
                    drawingObjects = [];
                    showDelete = false;
                    isViewMode = false;
                    createdAt = null;
                    updatedAt = null;
                    if (editorEl) { editorEl.innerHTML = ''; updateWordCount(); }
                    openEditor();
                    return;
                }
                title = 'Untitled Note';
                contentHtml = '';
                currentNotebookId = null;
                currentLinkedPdf = null;
                linkedPdfName = '';
                currentFont = 'default';
                currentFontSize = '15px';
                drawingObjects = [];
                showDelete = false;
                isViewMode = false;
                createdAt = null;
                updatedAt = null;
                if (editorEl) { editorEl.innerHTML = ''; updateWordCount(); }
                openEditor();
            };
            window.openNotebook = (id) => {
                loadSpecificNotebook(id);
            };
            window.MaterioNotebook = {
                get isOpen() { let v; activeModalStore.subscribe(x=>v=x)(); return v==='notebook'; },
                open: window.openNotebook, close: ()=>activeModalStore.set(null), create: window.createNewNotebook
            };
            // Canonical implementation other shells delegate to (see MainApp).
            window.__materioNotebookCreate = window.createNewNotebook;
        }
        const unsubModal = activeModalStore.subscribe(val => {
            try {
                if (val === 'notebook') {
                    setTimeout(()=> {
                        if (editorEl && !editorEl.innerHTML && contentHtml) editorEl.innerHTML = contentHtml;
                        updateWordCount();
                    }, 50);
                }
            } catch (err) {
                console.error('Notebook open sync failed:', err);
            }
        });

        const onSelChange = () => {
            if (get(activeModalStore) !== 'notebook' || isViewMode || isDrawMode || !editorEl) return;
            const sel = document.getSelection();
            if (!sel || !sel.anchorNode || !editorEl.contains(sel.anchorNode)) {
                if (selectionMenu) { selectionMenu = null; selectionSubMenu = null; }
                return;
            }
            clearTimeout(selectionTimer);
            selectionTimer = setTimeout(updateSelectionMenu, 70);
        };
        if (typeof document !== 'undefined') {
            document.addEventListener('selectionchange', onSelChange);
        }

        return () => {
            try { unsubModal(); } catch {}
            if (typeof window === 'undefined') return;
            if (onNotebookUpdate) window.removeEventListener('notebook:update', onNotebookUpdate);
            if (typeof document !== 'undefined') {
                document.removeEventListener('selectionchange', onSelChange);
            }
        };
    });

    onDestroy(() => {
        clearTimeout(saveTimeout);
        clearTimeout(selectionTimer);
    });

    function getAuthToken() {
        return getNotebookAuthToken();
    }

    function syncNotebookUrl(id = null) {
        if (typeof window === 'undefined') return;
        try {
            if (id) {
                const target = `/notebooks/${encodeURIComponent(id)}`;
                if (window.location.pathname !== target || window.location.hash) {
                    try { replaceState(target, { tab: 'notebooks', noteId: id }); }
                    catch { window.history.replaceState(window.history.state, '', target); }
                }
            } else if (/^\/notebooks\/[^/]+/.test(window.location.pathname) || window.location.hash === '#notebook') {
                try { replaceState('/notebooks', { tab: 'notebooks' }); }
                catch { window.history.replaceState(window.history.state, '', '/notebooks'); }
            }
        } catch {}
    }

    function closeModal() {
        activeModalStore.set(null);
        syncNotebookUrl(null);
        showLinkPdfModal = false;
        showExportModal = false;
        showAiOverlay = false;
        showCoverPicker = false;
        showLinkModal = false;
        showMathModal = false;
        showImageModal = false;
        showFontMenu = false;
        showFontSizeMenu = false;
        showTextColorMenu = false;
        isDrawMode = false;
        activeLinkPopover = null;
        selectionMenu = null;
        selectionSubMenu = null;
        isViewMode = false;
        stopAiGeneration();
    }

    /** Hydrates atomic `.nb-math-node[data-latex]` elements with rendered KaTeX. */
    function hydrateMathNodes(root) {
        if (!root || typeof window === 'undefined' || !window.katex?.render) return;
        root.querySelectorAll('.nb-math-node[data-latex]').forEach((node) => {
            const expr = node.getAttribute('data-latex') || '';
            const displayMode = node.getAttribute('data-display') === 'true';
            try {
                window.katex.render(expr, node, { displayMode, throwOnError: false });
            } catch {}
        });
    }

    /** Writes the current note state into the live contenteditable. */
    function paintEditor() {
        if (isViewMode) { renderView(); updateWordCount(); return; }
        if (editorEl) {
            editorEl.innerHTML = contentHtml || '';
            updateWordCount();
            if (/nb-math-node/.test(contentHtml || '')) {
                loadNotebookAssets().then(() => hydrateMathNodes(editorEl));
            }
        }
    }

    /**
     * Opens the editor, guaranteeing the note actually renders.
     *
     * `activeModalStore.set('notebook')` when the store is ALREADY 'notebook'
     * notifies nobody — writable stores skip equal values — so opening from
     * inside the editor (or reopening the same note) left the PREVIOUS note on
     * screen with the new note's title, and the editor looked stuck. Closing
     * first forces a real null -> 'notebook' transition, then the DOM is
     * repainted once the editor is actually mounted.
     */
    function openEditor() {
        const reopen = () => {
            activeModalStore.set('notebook');
            if (currentNotebookId) syncNotebookUrl(currentNotebookId);
            tick().then(paintEditor);
        };
        if (get(activeModalStore) === 'notebook') {
            activeModalStore.set(null);
            tick().then(reopen);
        } else {
            reopen();
        }
        sfx('open', { emphasis: 'subtle' });
    }

    /**
     * Loads a specific notebook on demand.
     * If content is cached locally, it presents it immediately for zero latency.
     * If content is missing (metadata-only from list) or if the note is synced to cloud,
     * it fetches the full notebook content from the server for this note only.
     */
    async function loadSpecificNotebook(id) {
        if (!id) return;

        notebooks = readScopedNotebooks();

        const existing = notebooks.find(n => n.id === id);
        if (currentNotebookId !== id) {
            aiTalkHistory = [];
            aiNotebookMemory = [];
            aiTalkAnswer = null;
            aiTalkMode = false;
        }
        currentNotebookId = id;
        syncNotebookUrl(id);

        if (existing) {
            title = existing.title || 'Untitled Note';
            currentLinkedPdf = existing.linkedPdf || null;
            linkedPdfName = existing.linkedPdf?.name || '';
            currentCover = existing.cover || DEFAULT_COVER;
            currentFont = existing.font || 'default';
            currentFontSize = existing.fontSize || '15px';
            noteVisibility = existing.visibility === 'public' ? 'public' : 'private';
            drawingObjects = Array.isArray(existing.drawingObjects) ? existing.drawingObjects : [];
            createdAt = existing.createdAt || null;
            updatedAt = existing.updatedAt || null;
            showDelete = true;
            isViewMode = true;

            if (existing.content !== undefined && existing.content !== null) {
                contentHtml = existing.content;
                resetHistory(contentHtml);
                saveStatusText = existing.syncedToCloud ? 'Synced to cloud' : 'Saved locally';
                isLoadingContent = false;
            } else {
                contentHtml = '';
                resetHistory('');
                saveStatusText = 'Loading note...';
                isLoadingContent = true;
            }
        } else {
            // Not in local cache - show loading skeleton and load from cloud
            title = 'Loading...';
            contentHtml = '';
            currentLinkedPdf = null;
            linkedPdfName = '';
            currentCover = DEFAULT_COVER;
            currentFont = 'default';
            drawingObjects = [];
            createdAt = null;
            updatedAt = null;
            showDelete = false;
            isViewMode = true;
            saveStatusText = 'Loading note...';
            isLoadingContent = true;
        }

        openEditor();

        // If content is not present locally, or if the note is synced to cloud,
        // fetch the full document (including content) on-demand for this specific notebook.
        const token = getAuthToken();
        const needsCloudFetch = token && (!existing || existing.content === undefined || existing.syncedToCloud);

        if (needsCloudFetch) {
            try {
                const res = await fetch(`/api/v2/features?action=notebooks&subAction=get&id=${encodeURIComponent(id)}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (res.ok) {
                    const data = await res.json();
                    const note = data.notebook;
                    if (note && currentNotebookId === id) {
                        title = note.title || title;
                        contentHtml = note.content || '';
                        currentCover = note.cover || currentCover;
                        currentFont = note.font || currentFont;
                        currentFontSize = note.fontSize || currentFontSize;
                        noteVisibility = note.visibility === 'public' ? 'public' : 'private';
                        drawingObjects = Array.isArray(note.drawingObjects) ? note.drawingObjects : drawingObjects;
                        currentLinkedPdf = note.linkedPdf || currentLinkedPdf;
                        linkedPdfName = currentLinkedPdf?.name || '';
                        createdAt = note.createdAt || createdAt;
                        updatedAt = note.updatedAt || updatedAt;
                        showDelete = true;
                        saveStatusText = 'Synced to cloud';

                        // Cache in memory and localStorage so subsequent opens have content
                        const idx = notebooks.findIndex(n => n.id === id);
                        if (idx >= 0) {
                            notebooks[idx] = { ...notebooks[idx], ...note, syncedToCloud: true };
                        } else {
                            notebooks.unshift({ ...note, syncedToCloud: true });
                        }
                        writeScopedNotebooks(notebooks);

                        paintEditor();
                    }
                }
            } catch (err) {
                console.error('Failed to load notebook content:', err);
                if (existing && existing.content !== undefined) {
                    saveStatusText = 'Offline (cached)';
                } else {
                    saveStatusText = 'Could not load cloud note';
                }
            } finally {
                if (currentNotebookId === id) {
                    isLoadingContent = false;
                }
            }
        }
    }

    function updateWordCount() {
        // In read mode the live editor is unmounted, so the model HTML is the
        // only source — reading editorEl here reported 0 words the moment the
        // user switched to reading view.
        const text = editorEl ? editorEl.innerText : stripTags(contentHtml || '');
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;
        wordCount = words;
    }

    function stripTags(html) {
        return String(html || '')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/\s+/g, ' ');
    }

    let undoStack = [];
    let redoStack = [];
    let lastSnapshotHtml = '';
    let lastSnapshotTime = 0;
    let isRestoringHistory = false;

    function resetHistory(initialHtml = '') {
        undoStack = [];
        redoStack = [];
        lastSnapshotHtml = initialHtml || '';
        lastSnapshotTime = Date.now();
    }

    function pushUndoSnapshot(htmlToSave, force = false) {
        if (isRestoringHistory) return;
        const now = Date.now();
        if (htmlToSave === undefined || htmlToSave === null) return;
        if (!force && undoStack.length > 0 && now - lastSnapshotTime < 600) {
            return;
        }
        if (undoStack[undoStack.length - 1] !== htmlToSave) {
            undoStack = [...undoStack.slice(-59), htmlToSave];
        }
        lastSnapshotTime = now;
    }

    function undoEdit() {
        if (!editorEl || undoStack.length === 0) return;
        const prev = undoStack[undoStack.length - 1];
        undoStack = undoStack.slice(0, -1);
        redoStack = [...redoStack.slice(-59), editorEl.innerHTML];
        isRestoringHistory = true;
        editorEl.innerHTML = prev;
        contentHtml = prev;
        lastSnapshotHtml = prev;
        pendingAiDiff = null;
        updateWordCount();
        saveStatusText = 'Saving...';
        debouncedSave();
        isRestoringHistory = false;
        sfx('tap', { emphasis: 'subtle' });
    }

    function redoEdit() {
        if (!editorEl || redoStack.length === 0) return;
        const next = redoStack[redoStack.length - 1];
        redoStack = redoStack.slice(0, -1);
        undoStack = [...undoStack.slice(-59), editorEl.innerHTML];
        isRestoringHistory = true;
        editorEl.innerHTML = next;
        contentHtml = next;
        lastSnapshotHtml = next;
        pendingAiDiff = null;
        updateWordCount();
        saveStatusText = 'Saving...';
        debouncedSave();
        isRestoringHistory = false;
        sfx('tap', { emphasis: 'subtle' });
    }

    function handleEditorInput() {
        if (editorEl) {
            const current = editorEl.innerHTML;
            if (!isRestoringHistory && current !== lastSnapshotHtml) {
                pushUndoSnapshot(lastSnapshotHtml);
                lastSnapshotHtml = current;
                redoStack = [];
            }
            contentHtml = current;
        }
        updateWordCount();
        saveStatusText = 'Saving...';
        debouncedSave();
    }

    let saveTimeout;
    function debouncedSave() {
        clearTimeout(saveTimeout);
        saveTimeout = setTimeout(()=> saveNote(false), 800);
    }

    function assignCoverForNewNote() {
        // A brand-new note gets its own colour instead of every blank note
        // sharing the default slate. Only runs when the note has never been
        // saved, so reopening an existing note never reshuffles its cover.
        currentCover = randomCover();
    }

    function saveNote(closeAfter=false) {
        isSaving = true;
        const id = currentNotebookId || `note_${Date.now()}`;
        const now = new Date().toISOString();
        const existsIdx = notebooks.findIndex(n => n.id === id);
        // First save of a new note: give it its own cover.
        if (existsIdx < 0 && (!currentCover || currentCover === DEFAULT_COVER)) assignCoverForNewNote();
        // Prefer currentLinkedPdf (from linked creation) else fallback to linkedPdfName
        let linked = currentLinkedPdf;
        if (!linked && linkedPdfName) linked = { name: linkedPdfName };
        // If we have a new linkedPdf from popup but editing existing, preserve
        const nb = {
            id,
            title: title.trim() || 'Untitled Note',
            // The editor is unmounted in read mode; saving a cover or the title
            // from there must not blank the note's content.
            content: editorEl ? editorEl.innerHTML : contentHtml,
            tag: 'General',
            cover: currentCover || DEFAULT_COVER,
            font: currentFont || 'default',
            fontSize: currentFontSize || '15px',
            visibility: noteVisibility || 'private',
            shareId: id,
            drawingObjects: drawingObjects || [],
            updatedAt: now,
            createdAt: existsIdx>=0 ? notebooks[existsIdx].createdAt : now,
            linkedPdf: linked,
            syncedToCloud: existsIdx>=0 ? !!notebooks[existsIdx].syncedToCloud : false
        };
        if (existsIdx>=0) notebooks[existsIdx]=nb;
        else notebooks.unshift(nb);
        currentNotebookId = id;
        syncNotebookUrl(id);
        createdAt = nb.createdAt;
        updatedAt = now;
        showDelete = true;
        writeScopedNotebooks(notebooks);

        // Notify other components (like NotebooksTab) immediately so it appears without refresh
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('notebook:update', { detail: { notebook: nb, action: 'save' } }));
        }

        const token = getAuthToken();
        if (token) {
            fetch('/api/v2/features?action=notebooks', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    subAction: 'sync',
                    notebook: nb
                })
            }).then(r => r.json()).then(data => {
                if (data.success) {
                    nb.syncedToCloud = true;
                    saveStatusText = 'Synced to cloud';
                    const saved = readScopedNotebooks();
                    const idx = saved.findIndex(n => n.id === nb.id);
                    if (idx >= 0) {
                        saved[idx].syncedToCloud = true;
                        writeScopedNotebooks(saved);
                    }
                    if (typeof window !== 'undefined') {
                        window.dispatchEvent(new CustomEvent('notebook:update', { detail: { notebook: nb, action: 'sync' } }));
                    }
                }
            }).catch(err => {
                console.error('Notebook cloud sync error:', err);
            });
        }

        saveStatusText = token ? 'Saved (syncing...)' : 'Saved locally';
        isSaving = false;
        if (closeAfter) closeModal();
    }

    function saveSelection() {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && editorEl && editorEl.contains(sel.anchorNode)) {
            savedSelectionRange = sel.getRangeAt(0).cloneRange();
        } else {
            savedSelectionRange = null;
        }
    }

    function restoreSelection() {
        if (!editorEl) return;
        editorEl.focus();
        if (savedSelectionRange) {
            const sel = window.getSelection();
            if (sel) {
                sel.removeAllRanges();
                sel.addRange(savedSelectionRange);
            }
        }
    }

    function findClosestAnchor(node) {
        if (!node || !editorEl) return null;
        let cur = node.nodeType === 3 ? node.parentElement : node;
        while (cur && cur !== editorEl) {
            if (cur.tagName === 'A') return cur;
            cur = cur.parentElement;
        }
        return null;
    }

    function openLinkModal(anchor = null) {
        saveSelection();
        activeLinkPopover = null;
        const target = anchor || (savedSelectionRange ? findClosestAnchor(savedSelectionRange.startContainer) : null);
        if (target) {
            editingLinkEl = target;
            linkUrlInput = target.getAttribute('href') || '';
            linkTextInput = target.textContent || '';
        } else {
            editingLinkEl = null;
            linkUrlInput = '';
            linkTextInput = savedSelectionRange ? savedSelectionRange.toString() : '';
        }
        showLinkModal = true;
    }

    function normalizeUrl(raw) {
        const trimmed = String(raw || '').trim();
        if (!trimmed) return '';
        if (/^(https?:\/\/|mailto:|tel:|materio:\/\/|\/|#)/i.test(trimmed)) return trimmed;
        return `https://${trimmed}`;
    }

    function applyLinkModal() {
        const url = normalizeUrl(linkUrlInput);
        if (!url || !editorEl) return;
        const displayText = linkTextInput.trim() || url;
        if (editingLinkEl && editorEl.contains(editingLinkEl)) {
            editingLinkEl.setAttribute('href', url);
            editingLinkEl.setAttribute('target', '_blank');
            editingLinkEl.setAttribute('rel', 'noopener noreferrer');
            editingLinkEl.textContent = displayText;
        } else {
            restoreSelection();
            const safeUrl = url.replace(/"/g, '&quot;');
            const safeText = displayText
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
            document.execCommand('insertHTML', false, `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeText}</a>`);
        }
        showLinkModal = false;
        editingLinkEl = null;
        linkUrlInput = '';
        linkTextInput = '';
        handleEditorInput();
    }

    function removeActiveLink(el = null) {
        const target = el || editingLinkEl || activeLinkPopover?.el;
        if (target && editorEl && editorEl.contains(target)) {
            const parent = target.parentNode;
            while (target.firstChild) parent.insertBefore(target.firstChild, target);
            parent.removeChild(target);
            handleEditorInput();
        }
        showLinkModal = false;
        editingLinkEl = null;
        activeLinkPopover = null;
    }

    function handleEditorClick(e) {
        const mathNode = e.target?.closest?.('.nb-math-node[data-latex]');
        if (mathNode && editorEl && editorEl.contains(mathNode)) {
            e.preventDefault();
            selectionMenu = null;
            editingMathEl = mathNode;
            mathExprInput = mathNode.getAttribute('data-latex') || '';
            mathDisplayMode = mathNode.getAttribute('data-display') === 'true';
            showMathModal = true;
            loadNotebookAssets().then(() => updateMathPreview());
            return;
        }
        const anchor = findClosestAnchor(e.target);
        if (anchor && editorEl && editorEl.contains(anchor)) {
            e.preventDefault();
            selectionMenu = null;
            const rect = anchor.getBoundingClientRect();
            const pageEl = document.getElementById('notebookPage');
            const pageRect = pageEl ? pageEl.getBoundingClientRect() : { top: 0, left: 0 };
            activeLinkPopover = {
                el: anchor,
                href: anchor.getAttribute('href') || '',
                text: anchor.textContent || '',
                top: Math.max(8, rect.bottom - pageRect.top + 6),
                left: Math.max(12, Math.min(rect.left - pageRect.left, (pageRect.width || 600) - 260))
            };
        } else {
            activeLinkPopover = null;
        }
    }

    let selectionTimer = null;

    function updateSelectionMenu() {
        if (!editorEl || isViewMode || isDrawMode) {
            selectionMenu = null;
            selectionSubMenu = null;
            return;
        }
        const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
        if (activeEl && activeEl.closest?.('.nb-sel-menu-wrap')) {
            return;
        }
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount || sel.isCollapsed || !editorEl.contains(sel.anchorNode)) {
            if (selectionSubMenu && activeEl?.closest?.('.nb-sel-menu-wrap')) return;
            selectionMenu = null;
            selectionSubMenu = null;
            return;
        }
        const txt = sel.toString().trim();
        if (!txt) {
            selectionMenu = null;
            selectionSubMenu = null;
            return;
        }
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        const pageEl = document.getElementById('notebookPage');
        if (!pageEl || (!rect.width && !rect.height)) {
            selectionMenu = null;
            return;
        }
        const pageRect = pageEl.getBoundingClientRect();
        const isCoarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches;
        const aboveTop = rect.top - pageRect.top - 48;
        const belowTop = rect.bottom - pageRect.top + 10;
        const top = (isCoarse || aboveTop < 8) ? belowTop : aboveTop;
        selectionMenu = {
            text: txt,
            range: range.cloneRange(),
            top: Math.max(8, top),
            left: Math.max(8, Math.min(rect.left - pageRect.left, Math.max(8, pageRect.width - 310)))
        };
    }

    function askAiFromSelection() {
        if (!selectionMenu) return;
        aiSelectedContext = { text: selectionMenu.text, range: selectionMenu.range };
        selectionMenu = null;
        aiError = '';
        showAiOverlay = true;
    }

    function findMathNodesInRange(range) {
        if (!range || !editorEl) return [];
        const anc = range.commonAncestorContainer;
        const ancEl = anc?.nodeType === 3 ? anc.parentElement : anc;
        const direct = ancEl?.closest?.('.nb-math-node[data-latex]');
        if (direct && editorEl.contains(direct)) return [direct];
        return Array.from(editorEl.querySelectorAll('.nb-math-node[data-latex]')).filter((n) => {
            try { return range.intersectsNode(n); } catch { return false; }
        });
    }

    async function toggleFormulaOnSelection(targetRange = null) {
        if (!editorEl) return;
        const r = targetRange || savedSelectionRange;
        if (!r) return;

        // If selection touches/contains rendered math node(s), unwrap back to raw LaTeX
        const existing = findMathNodesInRange(r);
        if (existing.length > 0) {
            const sel = window.getSelection();
            let lastText = null;
            for (const m of existing) {
                const raw = m.getAttribute('data-latex') || m.textContent || '';
                const tn = document.createTextNode(raw);
                m.replaceWith(tn);
                lastText = tn;
            }
            if (sel && lastText) {
                const nextR = document.createRange();
                nextR.selectNodeContents(lastText);
                sel.removeAllRanges();
                sel.addRange(nextR);
            }
            handleEditorInput();
            updateSelectionMenu();
            return;
        }

        const selText = r.toString().trim();
        if (!selText) return;
        await convertSelectionToFormula(selText, false, r);
        updateSelectionMenu();
    }

    async function convertSelectionToFormula(rawExpr = null, displayMode = false, targetRange = null) {
        const expr = String(rawExpr ?? '').trim().replace(/^\$\$|\$\$$|^\\\(|\\\)$/g, '').trim();
        if (!expr || !editorEl) return;
        await loadNotebookAssets();
        const node = document.createElement('span');
        node.className = displayMode ? 'nb-math-node is-block' : 'nb-math-node';
        node.setAttribute('contenteditable', 'false');
        node.setAttribute('data-latex', expr);
        node.setAttribute('data-display', displayMode ? 'true' : 'false');
        if (window.katex?.render) {
            try {
                window.katex.render(expr, node, { displayMode, throwOnError: false });
            } catch {
                node.textContent = expr;
            }
        } else {
            node.textContent = expr;
        }

        if (editingMathEl && editorEl.contains(editingMathEl)) {
            editingMathEl.replaceWith(node);
            editingMathEl = null;
        } else {
            const sel = window.getSelection();
            const r = targetRange || savedSelectionRange;
            if (sel && r) {
                sel.removeAllRanges();
                sel.addRange(r);
                r.deleteContents();
                r.insertNode(node);
                const after = document.createRange();
                after.selectNode(node);
                sel.removeAllRanges();
                sel.addRange(after);
            } else {
                editorEl.focus();
                document.execCommand('insertHTML', false, node.outerHTML + '&nbsp;');
            }
        }
        handleEditorInput();
    }

    function openMathModal() {
        saveSelection();
        const selText = savedSelectionRange ? savedSelectionRange.toString().trim() : '';
        const hasMath = savedSelectionRange ? findMathNodesInRange(savedSelectionRange).length > 0 : false;
        // Toggle/render selected LaTeX directly inline without a modal when text is selected!
        if (selText || hasMath) {
            selectionMenu = null;
            toggleFormulaOnSelection(savedSelectionRange);
            return;
        }
        editingMathEl = null;
        mathExprInput = '';
        mathDisplayMode = false;
        showMathModal = true;
        loadNotebookAssets().then(() => tick().then(() => updateMathPreview()));
    }

    function updateMathPreview() {
        if (!mathPreviewEl) return;
        const expr = mathExprInput.trim();
        if (!expr) {
            mathPreviewEl.innerHTML = '<span class="nb-math-empty">Preview appears here</span>';
            return;
        }
        if (typeof window !== 'undefined' && window.katex && typeof window.katex.render === 'function') {
            try {
                window.katex.render(expr, mathPreviewEl, {
                    displayMode: mathDisplayMode,
                    throwOnError: false
                });
                return;
            } catch {}
        }
        mathPreviewEl.textContent = mathDisplayMode ? `$$${expr}$$` : `\\(${expr}\\)`;
    }

    $: if (showMathModal && mathPreviewEl) {
        mathExprInput;
        mathDisplayMode;
        updateMathPreview();
    }

    function applyMathModal() {
        const expr = mathExprInput.trim();
        if (!expr || !editorEl) return;
        showMathModal = false;
        mathExprInput = '';
        convertSelectionToFormula(expr, mathDisplayMode, savedSelectionRange);
    }

    function removeEditingMath() {
        if (editingMathEl && editorEl?.contains(editingMathEl)) {
            const raw = editingMathEl.getAttribute('data-latex') || '';
            editingMathEl.replaceWith(document.createTextNode(raw));
            editingMathEl = null;
            handleEditorInput();
        }
        showMathModal = false;
    }

    function openImageModal() {
        saveSelection();
        imageUrlInput = '';
        imageAltInput = '';
        showImageModal = true;
    }

    function applyImageModal() {
        const url = normalizeUrl(imageUrlInput);
        if (!url || !editorEl) return;
        restoreSelection();
        const safeUrl = url.replace(/"/g, '&quot;');
        const safeAlt = imageAltInput.trim().replace(/"/g, '&quot;');
        document.execCommand('insertHTML', false, `<img src="${safeUrl}" alt="${safeAlt}" />`);
        showImageModal = false;
        imageUrlInput = '';
        imageAltInput = '';
        handleEditorInput();
    }

    function handleEditorPaste(e) {
        // Paste as clean plain text so external background colors, font tags,
        // and block padding never corrupt the ruled paper.
        const text = e.clipboardData?.getData('text/plain');
        if (text === undefined || text === null) return;
        e.preventDefault();
        const trimmed = text.trim();
        if (/^(https?:\/\/|materio:\/\/)\S+$/i.test(trimmed)) {
            const safe = trimmed.replace(/"/g, '&quot;');
            const label = trimmed.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            document.execCommand('insertHTML', false, `<a href="${safe}" target="_blank" rel="noopener noreferrer">${label}</a>`);
        } else {
            document.execCommand('insertText', false, text);
        }
        handleEditorInput();
    }

    function exitBlockElement(block) {
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        block.parentNode.insertBefore(p, block.nextSibling);
        const range = document.createRange();
        range.setStart(p, 0);
        range.collapse(true);
        const sel = window.getSelection();
        if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
        }
        handleEditorInput();
    }

    function handleEditorKeydown(e) {
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
            const k = e.key.toLowerCase();
            if (k === 'z' && !e.shiftKey && undoStack.length > 0) {
                e.preventDefault();
                undoEdit();
                return;
            }
            if ((k === 'y' || (k === 'z' && e.shiftKey)) && redoStack.length > 0) {
                e.preventDefault();
                redoEdit();
                return;
            }
        }
        if (e.key !== 'Enter' || !editorEl) return;
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        const node = sel.anchorNode;
        const el = node?.nodeType === 3 ? node.parentElement : node;
        if (!el || !editorEl.contains(el)) return;

        const block = el.closest('blockquote, pre');
        if (!block || !editorEl.contains(block)) return;

        // Ctrl+Enter / Cmd+Enter always exits a blockquote or code block immediately.
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            exitBlockElement(block);
            return;
        }

        // Plain Enter on an empty line inside a blockquote exits it.
        if (block.tagName === 'BLOCKQUOTE') {
            const currentLine = el === block ? (block.textContent || '') : (el.textContent || '');
            if (!currentLine.trim()) {
                e.preventDefault();
                if (el !== block && el.parentNode === block) {
                    el.remove();
                }
                exitBlockElement(block);
            }
        } else if (block.tagName === 'PRE') {
            // Double Enter at end of a code block exits it cleanly.
            const text = block.textContent || '';
            const range = sel.getRangeAt(0);
            const isAtEnd = range.collapsed && !range.endContainer.nextSibling && range.endOffset >= (range.endContainer.length || 0);
            if (isAtEnd && text.endsWith('\n')) {
                e.preventDefault();
                block.textContent = text.replace(/\n$/, '');
                exitBlockElement(block);
            }
        }
    }

    function handleToolbar(action) {
        if (!editorEl) return;
        if (action === 'link') { openLinkModal(); return; }
        if (action === 'math') { openMathModal(); return; }
        if (action === 'image') { openImageModal(); return; }
        if (action === 'draw') {
            isDrawMode = !isDrawMode;
            if (isDrawMode) activeLinkPopover = null;
            return;
        }
        if (action === 'linkPdf') { openLinkPdfModal(); return; }
        if (action === 'aiWrite') {
            saveSelection();
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0 && !sel.isCollapsed && editorEl.contains(sel.anchorNode)) {
                const txt = sel.toString().trim();
                aiSelectedContext = txt ? { text: txt, range: sel.getRangeAt(0).cloneRange() } : null;
            } else {
                aiSelectedContext = null;
            }
            aiError = '';
            showAiOverlay = !showAiOverlay;
            return;
        }
        if (action === 'attachment') {
            document.getElementById('notebookAttachmentInput')?.click();
            return;
        }
        editorEl.focus();
        switch(action) {
            case 'bold': document.execCommand('bold', false, null); break;
            case 'italic': document.execCommand('italic', false, null); break;
            case 'underline': document.execCommand('underline', false, null); break;
            case 'strikethrough': document.execCommand('strikeThrough', false, null); break;
            case 'heading1': document.execCommand('formatBlock', false, '<h1>'); break;
            case 'heading2': document.execCommand('formatBlock', false, '<h2>'); break;
            case 'heading3': document.execCommand('formatBlock', false, '<h3>'); break;
            case 'paragraph': document.execCommand('formatBlock', false, '<p>'); break;
            case 'bulletList': document.execCommand('insertUnorderedList', false, null); break;
            case 'numberedList': document.execCommand('insertOrderedList', false, null); break;
            case 'checkbox': {
                document.execCommand('insertHTML', false, '<div class="checkbox-item"><input type="checkbox"> <span>Task</span></div>');
                break;
            }
            case 'code': document.execCommand('formatBlock', false, '<pre>'); break;
            case 'quote': document.execCommand('formatBlock', false, '<blockquote>'); break;
            case 'divider': document.execCommand('insertHorizontalRule', false, null); break;
        }
        handleEditorInput();
    }

    /**
     * Click-away and Escape for the toolbar popovers and the cover palette.
     */
    function handleDialogPointer(e) {
        if (get(activeModalStore) !== 'notebook') return;
        const t = e.target;
        if (!t || !t.closest) return;
        if (!t.closest('#notebookDialog')) return;
        if (activeLinkPopover && !t.closest('.nb-link-popover') && !findClosestAnchor(t)) {
            activeLinkPopover = null;
        }
        if (t.closest('.nb-menu-wrap')) return;
        if (t.closest('.notebook-cover-picker-wrap')) return;
        closeMenus();
        if (!t.closest('#notebookCoverBtn')) showCoverPicker = false;
    }

    function handleDialogKeydown(e) {
        if (e.key !== 'Escape') return;
        if (get(activeModalStore) !== 'notebook') return;
        if (showBlockMenu || showFontMenu || showMoreMenu) {
            closeMenus();
            return;
        }
        if (showLinkModal) { showLinkModal = false; return; }
        if (showMathModal) { showMathModal = false; return; }
        if (showImageModal) { showImageModal = false; return; }
        if (activeLinkPopover) { activeLinkPopover = null; return; }
        if (showCoverPicker) {
            showCoverPicker = false;
            return;
        }
        if (showAiOverlay) {
            stopAiGeneration();
            showAiOverlay = false;
            return;
        }
        if (showLinkPdfModal) {
            showLinkPdfModal = false;
            return;
        }
        if (showExportModal) {
            showExportModal = false;
            return;
        }
        closeModal();
    }

    function handleAttachment(e) {
        const file = e.target.files?.[0];
        if (!file || !editorEl) return;
        const reader = new FileReader();
        reader.onload = () => {
            editorEl.focus();
            document.execCommand('insertHTML', false, `<div class="file-attachment">${file.name.replace(/</g, '&lt;')}</div>`);
            handleEditorInput();
        };
        reader.readAsDataURL(file);
    }

    function stopAiGeneration() {
        if (aiAbortController) {
            aiAbortController.abort();
            aiAbortController = null;
        }
        aiGenerating = false;
    }

    function buildWordDiffHtml(oldText, newText) {
        const oldWords = String(oldText || '').trim().split(/\s+/).filter(Boolean);
        const newWords = String(newText || '').trim().split(/\s+/).filter(Boolean);
        const oldSet = new Set(oldWords.map((w) => w.toLowerCase()));
        // Group consecutive changed words into a single smooth highlight span
        const parts = [];
        let run = [];
        const flushRun = () => {
            if (run.length) {
                parts.push(`<mark class="nb-ai-diff-added">${run.join(' ')}</mark>`);
                run = [];
            }
        };
        newWords.forEach((w, idx) => {
            const esc = w.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const sameSpot = oldWords[idx] && oldWords[idx].toLowerCase() === w.toLowerCase();
            if (sameSpot || (oldSet.has(w.toLowerCase()) && w.length > 3)) {
                flushRun();
                parts.push(esc);
            } else {
                run.push(esc);
            }
        });
        flushRun();
        return parts.join(' ');
    }

    function acceptAiDiff() {
        if (!editorEl || !pendingAiDiff) return;
        const marks = editorEl.querySelectorAll('mark.nb-ai-diff-added, .nb-ai-diff-pending');
        marks.forEach((el) => {
            const parent = el.parentNode;
            while (el.firstChild) parent.insertBefore(el.firstChild, el);
            parent.removeChild(el);
        });
        pendingAiDiff = null;
        aiSelectedContext = null;
        handleEditorInput();
        sfx('ready', { emphasis: 'subtle' });
    }

    function rejectAiDiff() {
        if (!editorEl || !pendingAiDiff) return;
        editorEl.innerHTML = pendingAiDiff.prevContentHtml;
        contentHtml = pendingAiDiff.prevContentHtml;
        pendingAiDiff = null;
        aiSelectedContext = null;
        updateWordCount();
        saveStatusText = 'Saving...';
        debouncedSave();
        sfx('tap', { emphasis: 'subtle' });
    }

    function focusAppendTarget() {
        if (!editorEl) return;
        const r = savedSelectionRange;
        const hasExplicitMidCursor = Boolean(
            r &&
            editorEl.contains(r.startContainer) &&
            !(r.collapsed && r.startOffset === 0 && (r.startContainer === editorEl || r.startContainer === editorEl.firstChild || r.startContainer === editorEl.firstChild?.firstChild))
        );
        if (hasExplicitMidCursor) {
            restoreSelection();
            editorEl.focus();
            return;
        }
        editorEl.focus();
        const range = document.createRange();
        range.selectNodeContents(editorEl);
        range.collapse(false);
        const sel = window.getSelection();
        if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
        }
    }

    function insertTalkAnswerToPage() {
        if (!editorEl || !aiTalkAnswer?.html) return;
        const prevContentHtml = editorEl.innerHTML;
        pushUndoSnapshot(prevContentHtml, true);
        focusAppendTarget();
        document.execCommand('insertHTML', false, aiTalkAnswer.html);
        lastSnapshotHtml = editorEl.innerHTML;
        contentHtml = editorEl.innerHTML;
        redoStack = [];
        updateWordCount();
        saveStatusText = 'Saving...';
        debouncedSave();
        aiTalkAnswer = null;
        aiTalkMode = false;
        showAiOverlay = false;
        aiPrompt = '';
        sfx('ready', { emphasis: 'subtle' });
    }

    function applyPatchesToEditor(patches) {
        if (!editorEl || !Array.isArray(patches) || patches.length === 0) return 0;
        let html = editorEl.innerHTML;
        let applied = 0;

        for (const p of patches) {
            const find = String(p?.find || '');
            const replace = String(p?.replace || '');
            if (!find.trim()) continue;

            const isBlock = /^\s*<(p|h[1-6]|ul|ol|blockquote|pre)\b/i.test(replace);
            const wrapped = replace
                ? (isBlock
                    ? `<div class="nb-ai-diff-pending">${replace}</div>`
                    : `<span class="nb-ai-diff-pending">${replace}</span>`)
                : '';

            if (html.includes(find)) {
                html = html.replace(find, wrapped);
                applied++;
                continue;
            }

            // Fallback: normalized whitespace match against block elements' text
            const normFind = find.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            if (!normFind) continue;
            const blocks = editorEl.querySelectorAll('p, h1, h2, h3, li, blockquote, pre');
            let matchedBlock = false;
            for (const el of blocks) {
                const normEl = (el.textContent || '').replace(/\s+/g, ' ').trim();
                if (!normEl) continue;
                if (normEl === normFind || normEl.includes(normFind)) {
                    const origOuter = el.outerHTML;
                    if (html.includes(origOuter)) {
                        html = html.replace(origOuter, wrapped || '');
                        applied++;
                        matchedBlock = true;
                        break;
                    }
                }
            }
            if (matchedBlock) continue;
        }

        if (applied > 0) {
            editorEl.innerHTML = html;
        }
        return applied;
    }

    async function submitAi(explicitIntent = 'auto') {
        let prompt = aiPrompt.trim();
        if (!prompt || !editorEl || aiGenerating) return;

        let isTalk = aiTalkMode;
        if (/^\/talk(?:\s+|$)/i.test(prompt)) {
            isTalk = true;
            aiTalkMode = true;
            prompt = prompt.replace(/^\/talk\s*/i, '').trim();
            if (!prompt) {
                aiPrompt = '';
                aiError = '';
                return;
            }
        }

        aiError = '';
        aiGenerating = true;
        aiAbortController = new AbortController();

        const contextText = (editorEl.innerText || stripTags(contentHtml)).slice(0, 8000);
        const htmlContext = (editorEl.innerHTML || '').slice(0, 12000);
        const selCtx = aiSelectedContext;
        const looksLikeEdit = Boolean(!selCtx && contextText.trim() && /\b(rewrite|rephrase|polish|fix|proofread|shorten|condense|reformat|reorganize|clean up|improve|better|edit|update|translate|change|replace|remove|delete|expand|simplify)\b/i.test(prompt));
        if (isTalk && looksLikeEdit) {
            isTalk = false;
        }
        const intent = isTalk
            ? 'talk'
            : (explicitIntent && explicitIntent !== 'auto'
                ? explicitIntent
                : (looksLikeEdit ? 'edit_page' : 'auto'));

        try {
            const res = await fetch('/api/v2/notebooks/ai', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: aiAbortController.signal,
                body: JSON.stringify({
                    prompt,
                    intent,
                    title,
                    context: contextText,
                    htmlContext,
                    selectedText: selCtx?.text || '',
                    linkedPdf: currentLinkedPdf,
                    talkHistory: isTalk ? aiTalkHistory.slice(-8) : [],
                    notebookMemory: aiNotebookMemory.slice(-8)
                })
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data?.error || `Request failed (${res.status})`);
            }

            if ((data?.html || data?.text || (Array.isArray(data?.patches) && data.patches.length > 0)) && editorEl) {
                if ((isTalk || data.action === 'talk') && !(Array.isArray(data?.patches) && data.patches.length > 0)) {
                    const talkHtml = (data.html || '').trim() || (data.text ? `<p>${escapeHtmlAttr(data.text)}</p>` : '');
                    if (!talkHtml) throw new Error('Empty response received from AI.');
                    const answerText = data.text || stripTags(talkHtml);
                    aiTalkAnswer = { html: talkHtml, text: answerText };
                    aiTalkHistory = [
                        ...aiTalkHistory.slice(-8),
                        { role: 'user', content: prompt },
                        { role: 'assistant', content: answerText }
                    ];
                    if (data.memoryItem && !aiNotebookMemory.includes(data.memoryItem)) {
                        aiNotebookMemory = [...aiNotebookMemory.slice(-7), data.memoryItem];
                    }
                    aiPrompt = '';
                    sfx('ready', { emphasis: 'subtle' });
                    return;
                }

                const isDefaultTitle = !title || !title.trim() || title.trim().toLowerCase() === 'untitled note';
                if (data.suggestedTitle && isDefaultTitle && !selCtx) {
                    title = data.suggestedTitle;
                }

                const prevContentHtml = editorEl.innerHTML;

                if (selCtx && selCtx.range) {
                    // Snapshot for rollback, then replace selection with highlighted diff
                    const plainNew = stripTags(data.html).trim();
                    const diffInner = buildWordDiffHtml(selCtx.text, plainNew);
                    const sel = window.getSelection();
                    if (sel) {
                        sel.removeAllRanges();
                        sel.addRange(selCtx.range);
                    }
                    editorEl.focus();
                    document.execCommand('insertHTML', false, `<span class="nb-ai-diff-pending">${diffInner}</span>`);
                    pushUndoSnapshot(prevContentHtml, true);
                    pendingAiDiff = { prevContentHtml };
                    aiSelectedContext = null;
                } else if (data.action === 'patch_page' && Array.isArray(data.patches) && data.patches.length > 0) {
                    const count = applyPatchesToEditor(data.patches);
                    if (count > 0) {
                        pushUndoSnapshot(prevContentHtml, true);
                        pendingAiDiff = { prevContentHtml };
                    } else if (data.fallbackHtml || data.html) {
                        pushUndoSnapshot(prevContentHtml, true);
                        editorEl.innerHTML = `<div class="nb-ai-diff-pending">${data.fallbackHtml || data.html}</div>`;
                        pendingAiDiff = { prevContentHtml };
                    } else {
                        throw new Error('Could not match target section on page to edit.');
                    }
                } else if (data.action === 'replace_page' && editorEl.innerHTML.trim()) {
                    pushUndoSnapshot(prevContentHtml, true);
                    editorEl.innerHTML = `<div class="nb-ai-diff-pending">${data.html}</div>`;
                    pendingAiDiff = { prevContentHtml };
                } else {
                    pushUndoSnapshot(prevContentHtml, true);
                    focusAppendTarget();
                    document.execCommand('insertHTML', false, data.html);
                }
                lastSnapshotHtml = editorEl.innerHTML;
                contentHtml = editorEl.innerHTML;
                redoStack = [];
                updateWordCount();
                saveStatusText = 'Saving...';
                debouncedSave();
                showAiOverlay = false;
                aiTalkMode = false;
                aiTalkAnswer = null;
                aiPrompt = '';
                sfx('ready', { emphasis: 'subtle' });
            } else {
                throw new Error('Empty response received from AI.');
            }
        } catch (err) {
            if (err?.name === 'AbortError') return;
            aiError = err?.message || 'AI generation failed. Try switching model.';
        } finally {
            aiGenerating = false;
            aiAbortController = null;
        }
    }

    async function deleteCurrent() {
        if (!currentNotebookId) { closeModal(); return; }
        const ok = window.materioConfirm ? await window.materioConfirm('Delete this note? This cannot be undone.', { title:'Delete Note', danger:true, confirmText:'Delete' }) : confirm('Delete?');
        if (!ok) return;
        const deletedId = currentNotebookId;
        notebooks = notebooks.filter(n=> n.id !== deletedId);
        writeScopedNotebooks(notebooks);

        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('notebook:update', { detail: { id: deletedId, action: 'delete' } }));
        }

        const token = getAuthToken();
        if (token) {
            fetch('/api/v2/features?action=notebooks', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    subAction: 'delete',
                    id: deletedId
                })
            }).catch(console.error);
        }

        closeModal();
    }

    function escapeHtmlAttr(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function renderDrawingObjectsSvg(objs) {
        if (!Array.isArray(objs) || !objs.length) return '';
        const els = objs.map((obj) => {
            const op = obj.opacity ?? 1;
            const bm = obj.tool === 'highlighter' ? 'mix-blend-mode:multiply;' : '';
            const style = `opacity:${op};${bm}`;
            if (obj.type === 'path' && obj.points?.length) {
                let d = `M ${obj.points[0].x} ${obj.points[0].y}`;
                for (let i = 1; i < obj.points.length; i++) d += ` L ${obj.points[i].x} ${obj.points[i].y}`;
                const cap = obj.tool === 'highlighter' ? 'butt' : 'round';
                return `<path d="${d}" fill="none" stroke="${obj.color}" stroke-width="${obj.width}" stroke-linecap="${cap}" stroke-linejoin="round" style="${style}" />`;
            }
            if (obj.type === 'line' && obj.from && obj.to) {
                return `<line x1="${obj.from.x}" y1="${obj.from.y}" x2="${obj.to.x}" y2="${obj.to.y}" stroke="${obj.color}" stroke-width="${obj.width}" stroke-linecap="round" style="${style}" />`;
            }
            if (obj.type === 'arrow' && obj.from && obj.to) {
                const a = Math.atan2(obj.to.y - obj.from.y, obj.to.x - obj.from.x);
                const len = Math.max(10, (obj.width || 3) * 3 + 6);
                const x1 = obj.to.x - len * Math.cos(a - Math.PI / 6);
                const y1 = obj.to.y - len * Math.sin(a - Math.PI / 6);
                const x2 = obj.to.x - len * Math.cos(a + Math.PI / 6);
                const y2 = obj.to.y - len * Math.sin(a + Math.PI / 6);
                return `<g style="${style}"><line x1="${obj.from.x}" y1="${obj.from.y}" x2="${obj.to.x}" y2="${obj.to.y}" stroke="${obj.color}" stroke-width="${obj.width}" stroke-linecap="round" /><path d="M ${x1} ${y1} L ${obj.to.x} ${obj.to.y} L ${x2} ${y2}" fill="none" stroke="${obj.color}" stroke-width="${obj.width}" stroke-linecap="round" stroke-linejoin="round" /></g>`;
            }
            if (obj.type === 'rect' && obj.from && obj.to) {
                return `<rect x="${Math.min(obj.from.x, obj.to.x)}" y="${Math.min(obj.from.y, obj.to.y)}" width="${Math.abs(obj.to.x - obj.from.x)}" height="${Math.abs(obj.to.y - obj.from.y)}" fill="none" stroke="${obj.color}" stroke-width="${obj.width}" rx="3" style="${style}" />`;
            }
            if (obj.type === 'circle' && obj.from && obj.to) {
                return `<ellipse cx="${(obj.from.x + obj.to.x) / 2}" cy="${(obj.from.y + obj.to.y) / 2}" rx="${Math.max(1, Math.abs(obj.to.x - obj.from.x) / 2)}" ry="${Math.max(1, Math.abs(obj.to.y - obj.from.y) / 2)}" fill="none" stroke="${obj.color}" stroke-width="${obj.width}" style="${style}" />`;
            }
            return '';
        }).join('');
        return `<svg style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;">${els}</svg>`;
    }

    function buildStyledExportHtml(bodyHtml) {
        const safeTitle = escapeHtmlAttr(title || 'Untitled Note');
        const dateStr = escapeHtmlAttr(formatDate(updatedAt || createdAt) || formatDate(new Date().toISOString()));
        const pdfLine = linkedPdfName
            ? `<span class="meta-pill">Linked PDF: ${escapeHtmlAttr(linkedPdfName)}</span>`
            : '';
        const hasMath = /math-inline|math-block|\\\(|\$\$/.test(bodyHtml || '');
        const katexHead = hasMath
            ? `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
               <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"><\/script>
               <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js" onload="renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'\\\\(',right:'\\\\)',display:false}]})"><\/script>`
            : '';

        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeTitle}</title>
${katexHead}
<style>
  @page {
    size: A4;
    margin: 20mm 18mm;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #faf7f0;
    color: #221e1a;
    font-family: ${activeFontFamily};
    font-size: 15px;
    line-height: 1.7;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    max-width: 780px;
    margin: 32px auto;
    padding: 40px 48px;
    background: #fffdf8;
    border: 1px solid #e6dfd0;
    border-radius: 10px;
  }
  .doc-header {
    padding-bottom: 16px;
    margin-bottom: 24px;
    border-bottom: 1px solid #e2dac9;
  }
  .doc-title {
    margin: 0 0 8px;
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 28px;
    font-weight: 700;
    line-height: 1.25;
    color: #1a1612;
  }
  .doc-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 12px;
    color: #706659;
  }
  .meta-pill {
    padding: 2px 8px;
    border-radius: 999px;
    background: #f2ece0;
    color: #5a5043;
    font-weight: 500;
  }
  .doc-body h1 { font-size: 1.55em; margin: 1.2em 0 0.4em; line-height: 1.3; }
  .doc-body h2 { font-size: 1.3em; margin: 1.1em 0 0.35em; line-height: 1.3; }
  .doc-body h3 { font-size: 1.12em; margin: 1em 0 0.3em; line-height: 1.35; }
  .doc-body p { margin: 0 0 0.7em; }
  .doc-body ul, .doc-body ol { margin: 0.4em 0 0.8em; padding-left: 1.5em; }
  .doc-body li { margin: 0.25em 0; }
  .doc-body blockquote {
    margin: 0.9em 0;
    padding: 4px 0 4px 16px;
    border-left: 3px solid #9c6f44;
    color: #5b5247;
    font-style: italic;
  }
  .doc-body pre {
    margin: 0.9em 0;
    padding: 14px 16px;
    background: #1e1e1e;
    color: #e6e1d8;
    border-radius: 8px;
    overflow-x: auto;
    font-family: Consolas, Monaco, 'Cascadia Mono', monospace;
    font-size: 13px;
    line-height: 1.55;
  }
  .doc-body code {
    background: #efe9dc;
    color: #2b251f;
    padding: 1px 5px;
    border-radius: 4px;
    font-family: Consolas, Monaco, 'Cascadia Mono', monospace;
    font-size: 0.9em;
  }
  .doc-body pre code { background: none; color: inherit; padding: 0; }
  .doc-body a { color: #8c5a2b; text-decoration: underline; }
  .doc-body hr { border: 0; border-top: 1px solid #dfd7c7; margin: 1.5em 0; }
  .doc-body img { max-width: 100%; height: auto; border-radius: 6px; margin: 0.8em 0; }
  .doc-body .checkbox-item { display: flex; align-items: flex-start; gap: 8px; margin: 0.35em 0; }
  .doc-body .math-block { margin: 0.8em 0; text-align: center; }
  .doc-footer {
    margin-top: 32px;
    padding-top: 12px;
    border-top: 1px solid #e6dfd0;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 11px;
    color: #8a8072;
  }
  @media print {
    html, body { background: #ffffff; }
    .page {
      max-width: none;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: #ffffff;
    }
    .doc-body pre, .doc-body blockquote, .doc-body img { break-inside: avoid; }
  }
</style>
</head>
<body>
  <article class="page">
    <header class="doc-header">
      <h1 class="doc-title">${safeTitle}</h1>
      <div class="doc-meta">
        <span>${dateStr}</span>
        ${pdfLine}
      </div>
    </header>
    <main class="doc-body" style="position:relative;">${bodyHtml || '<p></p>'}${renderDrawingObjectsSvg(drawingObjects)}</main>
    <footer class="doc-footer">Exported from Materio Notebooks</footer>
  </article>
</body>
</html>`;
    }

    function htmlToMarkdown(rawHtml) {
        const tmp = document.createElement('div');
        tmp.innerHTML = rawHtml || '';
        const walk = (node) => {
            if (node.nodeType === 3) return node.textContent;
            if (node.nodeType !== 1) return '';
            const tag = node.tagName.toLowerCase();
            const inner = Array.from(node.childNodes).map(walk).join('');
            switch (tag) {
                case 'h1': return `# ${inner.trim()}\n\n`;
                case 'h2': return `## ${inner.trim()}\n\n`;
                case 'h3': return `### ${inner.trim()}\n\n`;
                case 'p':
                case 'div': return `${inner.trim()}\n\n`;
                case 'br': return '\n';
                case 'strong':
                case 'b': return `**${inner}**`;
                case 'em':
                case 'i': return `*${inner}*`;
                case 'code': return node.parentElement?.tagName.toLowerCase() === 'pre' ? inner : `\`${inner}\``;
                case 'pre': return `\`\`\`\n${inner.trim()}\n\`\`\`\n\n`;
                case 'blockquote': return inner.trim().split('\n').map((l) => `> ${l}`).join('\n') + '\n\n';
                case 'a': return `[${inner}](${node.getAttribute('href') || ''})`;
                case 'hr': return `---\n\n`;
                case 'li': return `- ${inner.trim()}\n`;
                case 'ul':
                case 'ol': return `${inner}\n`;
                default: return inner;
            }
        };
        const header = `# ${title || 'Untitled Note'}\n\n`;
        return (header + Array.from(tmp.childNodes).map(walk).join('')).replace(/\n{3,}/g, '\n\n').trim() + '\n';
    }

    function exportAsPdf(styledHtml) {
        if (typeof window !== 'undefined' && window.AndroidBridge?.printHtml) {
            window.AndroidBridge.printHtml(styledHtml, title || 'Materio Note');
            return;
        }
        // Print via a hidden iframe so no popup blocker interferes and the
        // browser produces a real styled PDF via Save as PDF / Print.
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        document.body.appendChild(iframe);

        const doc = iframe.contentWindow?.document;
        if (!doc) {
            iframe.remove();
            return;
        }
        doc.open();
        doc.write(styledHtml);
        doc.close();

        const triggerPrint = () => {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } finally {
                setTimeout(() => iframe.remove(), 1500);
            }
        };
        setTimeout(triggerPrint, 350);
    }

    function doExport(format) {
        // Export must read the model, not the live editor: in read mode the
        // editor is unmounted, so `editorEl?.innerHTML` was an empty export.
        const rawHtml = editorEl ? editorEl.innerHTML : contentHtml;
        const safeName = (title || 'note').replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'note';

        if (format === 'pdf') {
            exportAsPdf(buildStyledExportHtml(rawHtml));
            showExportModal = false;
            sfx('ready', { emphasis: 'subtle' });
            return;
        }

        let output = '';
        let mime = 'text/plain';
        let ext = 'txt';

        if (format === 'html') {
            output = buildStyledExportHtml(rawHtml);
            mime = 'text/html;charset=utf-8';
            ext = 'html';
        } else if (format === 'md') {
            output = htmlToMarkdown(rawHtml);
            mime = 'text/markdown;charset=utf-8';
            ext = 'md';
        } else {
            const plain = editorEl ? editorEl.innerText : stripTags(rawHtml);
            output = `${title || 'Untitled Note'}\n${'='.repeat(Math.min(60, (title || 'Untitled Note').length))}\n\n${plain}`;
            mime = 'text/plain;charset=utf-8';
            ext = 'txt';
        }

        if (typeof window !== 'undefined' && window.AndroidBridge?.exportTextFile) {
            window.AndroidBridge.exportTextFile(`${safeName}.${ext}`, mime, output);
            showExportModal = false;
            sfx('ready', { emphasis: 'subtle' });
            return;
        }

        const blob = new Blob([output], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showExportModal = false;
        sfx('ready', { emphasis: 'subtle' });
    }
</script>

<svelte:head>
    {#if $activeModalStore === 'notebook'}
        <link rel="stylesheet" href="/assets/style/notebook.css" />
    {/if}
</svelte:head>

<!-- Both dismiss handlers are on the window, not the dialog. Escape has to
     work when focus is on the board rather than in the editor, and a
     click-away listener on the dialog div would drag an ARIA role and a key
     handler onto a plain container that has no keyboard equivalent to
     declare. Each handler no-ops unless this modal is the open one. -->
<svelte:window on:keydown={handleDialogKeydown} on:click={handleDialogPointer} />

{#if $activeModalStore === 'notebook'}
    <div class="notebook-modal visible" id="notebookModal" role="dialog" aria-modal="true">
        <div class="notebook-backdrop" id="notebookBackdrop" on:click={closeModal}></div>
        <div class="notebook-dialog" id="notebookDialog">
            <!-- A clipboard, not an app window. The board is the dialog, the
                 clip is its top edge, and everything the note actually needs
                 lives on one sheet of cream paper clipped to it. -->
            <div class="notebook-spine" style={coverStyle(currentCover)} aria-hidden="true"></div>
            <div class="notebook-clip" aria-hidden="true"></div>

            <!-- Outside the sheet on purpose. The sheet is position:relative,
                 so a button nested inside it is anchored to the PAPER — a
                 white glyph on cream paper, which is why this read as "no
                 close button at all". On the board it has dark wood behind
                 it and can actually be seen. -->
            <button type="button" class="notebook-close-btn" id="notebookCloseBtn"
                aria-label="Close notebook" title="Close (Esc)"
                data-cuelume-close="close" data-cuelume-emphasis="subtle"
                on:click={closeModal}>
                <HugeIcon name="cancel-01" />
            </button>

            <div class="notebook-sheet">
            <div class="notebook-header">
                <div class="notebook-header-top">
                    <div class="notebook-title-section">
                        <input type="text" id="notebookTitleInput" class="notebook-title-input" placeholder="Untitled Note"
                            style={currentFont !== 'default' ? `font-family: ${activeFontFamily};` : ''}
                            data-cuelume-type
                            bind:value={title} on:blur={()=>saveNote(false)} maxlength="100" autocomplete="off">
                    </div>
                    {#if isViewMode}
                        <div class="notebook-header-actions">
                            <button type="button" class="toolbar-btn" id="notebookModeBtn"
                                data-cuelume-toggle="toggle"
                                aria-pressed={isViewMode}
                                title="Switch to editing" aria-label="Edit note"
                                on:click={()=> setViewMode(false)}>
                                <HugeIcon name="edit-02" />
                            </button>
                            <div class="nb-menu-wrap is-right">
                                <button type="button" class="toolbar-btn" data-action="insertMore"
                                    aria-haspopup="true" aria-expanded={showMoreMenu}
                                    title="More options" aria-label="More options"
                                    on:click={()=> toggleMenu('more')}>
                                    <HugeIcon name="menu-01" />
                                </button>
                                {#if showMoreMenu}
                                    <div class="nb-menu nb-more-menu" role="menu" aria-label="Note options">
                                        <div class="nb-menu-section-label">Cover</div>
                                        <div class="nb-menu-swatches" role="listbox" aria-label="Cover colour">
                                            {#each NOTEBOOK_COVERS as cover (cover.id)}
                                                <button type="button" class="notebook-cover-option"
                                                    class:selected={currentCover === cover.id}
                                                    style={coverStyle(cover.id)}
                                                    role="option" aria-selected={currentCover === cover.id}
                                                    title={cover.label} aria-label={cover.label}
                                                    on:click={()=> setCover(cover.id)}></button>
                                            {/each}
                                        </div>
                                        <div class="nb-menu-divider"></div>
                                        <button type="button" class="nb-menu-item" role="menuitem" on:click={openShareModal}><HugeIcon name="link-01" /><span>Share</span></button>
                                        <button type="button" class="nb-menu-item" role="menuitem" on:click={()=> { closeMenus(); showExportModal = true; }}><HugeIcon name="download-01" /><span>Export</span></button>
                                        <button type="button" class="nb-menu-item" role="menuitem" on:click={()=> { closeMenus(); document.getElementById('notebookManageBtnHidden')?.click(); }}><HugeIcon name="folder-open" /><span>Manage Notebooks</span></button>
                                        {#if showDelete}
                                            <button type="button" class="nb-menu-item nb-menu-danger" role="menuitem" on:click={()=> { closeMenus(); deleteCurrent(); }}><HugeIcon name="delete-02" /><span>Delete note</span></button>
                                        {/if}
                                    </div>
                                {/if}
                            </div>
                        </div>
                    {/if}
                </div>
                <div class="notebook-meta">
                    <span class="notebook-date" id="notebookDate">{formatDate(updatedAt || createdAt) || formatDate(new Date().toISOString())}</span>
                    <span class="nb-meta-sep" aria-hidden="true">·</span>
                    <span class="word-count" id="notebookWordCount">{wordCount} {wordCount === 1 ? 'word' : 'words'}</span>
                    <span class="nb-meta-sep" aria-hidden="true">·</span>
                    <span class="save-status" id="notebookSaveStatus">
                        <span class="status-icon-container" style="display:inline-flex;align-items:center;justify-content:center;width:13px;height:13px;">
                            {#if isSaving || isLoadingContent}<HugeiconsIcon icon={LoaderIcon} size="0.9em" class="hgi spin" />{:else}<HugeIcon name="cloud-check" size="12" />{/if}
                        </span>
                        <span class="save-status-text">{saveStatusText}</span>
                    </span>
                    {#if linkedPdfName}
                        <span class="notebook-link" id="notebookLinkBadge" style="display: inline-flex;">
                            <button type="button" class="notebook-link-open" title="Change linked PDF" on:click={openLinkPdfModal}>
                                <HugeIcon name="link-01" />
                                <span id="notebookLinkText">{linkedPdfName}</span>
                            </button>
                            <button type="button" class="notebook-link-unlink" title="Unlink PDF" aria-label="Unlink PDF" on:click={unlinkPdf}>
                                <HugeIcon name="cancel-01" size="12" />
                            </button>
                        </span>
                    {/if}
                </div>
            </div>

            <!-- Formatting belongs to writing. In read mode the whole strip is
                 replaced by nothing at all rather than left enabled over a pane
                 that cannot be typed into.

                 One row, never wrapped. The tools used while writing are
                 inline; headings and the occasional inserts live in two
                 popovers. The old strip was ~20 buttons and folded onto three
                 rows, which is most of why the editor felt like a toolbar app
                 rather than a page of paper. -->
            {#if !isViewMode}
            <div class="notebook-toolbar" id="notebookToolbar">
                <div class="toolbar-group toolbar-history">
                    <button type="button" class="toolbar-btn" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={undoStack.length === 0} on:click={undoEdit}><HugeiconsIcon icon={ArrowTurnBackwardIcon} size="16" strokeWidth={2} /></button>
                    <button type="button" class="toolbar-btn" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={redoStack.length === 0} on:click={redoEdit}><HugeiconsIcon icon={ArrowTurnForwardIcon} size="16" strokeWidth={2} /></button>
                </div>
                <div class="toolbar-divider"></div>
                <div class="toolbar-group toolbar-formatting">
                    <button type="button" class="toolbar-btn" data-action="bold" title="Bold" aria-label="Bold" on:click={()=>handleToolbar('bold')}><HugeIcon name="text-bold" /></button>
                    <button type="button" class="toolbar-btn" data-action="italic" title="Italic" aria-label="Italic" on:click={()=>handleToolbar('italic')}><HugeIcon name="text-italic" /></button>
                    <button type="button" class="toolbar-btn" data-action="underline" title="Underline" aria-label="Underline" on:click={()=>handleToolbar('underline')}><HugeIcon name="text-underline" /></button>
                    <button type="button" class="toolbar-btn" data-action="strikethrough" title="Strikethrough" aria-label="Strikethrough" on:click={()=>handleToolbar('strikethrough')}><HugeIcon name="text-strikethrough" /></button>
                </div>
                <div class="toolbar-divider"></div>

                <!-- Block style: one trigger instead of three H1/H2/H3 buttons.
                     It does not claim to show the current level — tracking that
                     needs a caret listener to stay honest, and a stale
                     "H2" on a paragraph is worse than no readout at all. -->
                <div class="nb-menu-wrap">
                    <button type="button" class="toolbar-btn nb-tool-wide" data-action="blockStyle"
                        aria-haspopup="true" aria-expanded={showBlockMenu}
                        title="Block style" aria-label="Block style"
                        on:click={()=> toggleMenu('block')}>
                        <HugeIcon name="list-view" />
                        <HugeIcon name="arrow-down-01" class="nb-tool-caret" />
                    </button>
                    {#if showBlockMenu}
                        <div class="nb-menu" role="menu" aria-label="Block style">
                            {#each BLOCK_LEVELS as level (level.action)}
                                <button type="button" class="nb-menu-item" role="menuitem"
                                    on:click={()=> runAndClose('block', level.action)}>
                                    <span class="nb-menu-key">{level.key}</span>
                                    <span>{level.label}</span>
                                </button>
                            {/each}
                        </div>
                    {/if}
                </div>

                <!-- Font selector: Windows prebuilt + cross-OS handwriting fallbacks -->
                <div class="nb-menu-wrap">
                    <button type="button" class="toolbar-btn nb-tool-wide nb-font-trigger" data-action="fontFamily"
                        aria-haspopup="true" aria-expanded={showFontMenu}
                        title="Font style ({activeFontLabel})" aria-label="Font style"
                        on:click={()=> toggleMenu('font')}>
                        <span class="nb-font-trigger-icon" aria-hidden="true"><HugeiconsIcon icon={TextFontIcon} size="16" strokeWidth={2} /></span>
                        <span class="nb-font-trigger-label" style="font-family: {activeFontFamily};">{activeFontLabel}</span>
                        <HugeIcon name="arrow-down-01" class="nb-tool-caret nb-font-caret" />
                    </button>
                    {#if showFontMenu}
                        <div class="nb-menu nb-font-menu" role="menu" aria-label="Font style">
                            {#each FONT_OPTIONS as font (font.id)}
                                <button type="button" class="nb-menu-item nb-font-item"
                                    class:is-active={currentFont === font.id}
                                    role="menuitem"
                                    on:click={()=> setNoteFont(font.id)}>
                                    <span class="nb-font-sample" style="font-family: {font.family};">{font.preview}</span>
                                    <span class="nb-font-info">
                                        <span class="nb-font-name" style="font-family: {font.family};">{font.label}</span>
                                        <span class="nb-font-meta">{font.meta}</span>
                                    </span>
                                </button>
                            {/each}
                        </div>
                    {/if}
                </div>

                <!-- Font size selector -->
                <div class="nb-menu-wrap">
                    <button type="button" class="toolbar-btn" data-action="fontSize"
                        aria-haspopup="true" aria-expanded={showFontSizeMenu}
                        title="Font size" aria-label="Font size"
                        on:click={()=> toggleMenu('size')}>
                        <HugeiconsIcon icon={TextSmallcapsIcon} size="16" strokeWidth={2} />
                    </button>
                    {#if showFontSizeMenu}
                        <div class="nb-menu nb-size-menu" role="menu" aria-label="Font size">
                            {#each FONT_SIZES as sz (sz.px)}
                                <button type="button" class="nb-menu-item" class:is-active={currentFontSize === sz.px} role="menuitem"
                                    on:click={() => applyFontSize(sz.px)}>
                                    <span class="nb-menu-key">{sz.label}</span>
                                    <span>{sz.title}</span>
                                </button>
                            {/each}
                        </div>
                    {/if}
                </div>

                <!-- Text Color -->
                <div class="nb-menu-wrap">
                    <button type="button" class="toolbar-btn" data-action="textColor"
                        aria-haspopup="true" aria-expanded={showTextColorMenu}
                        title="Text color" aria-label="Text color"
                        on:click={()=> toggleMenu('textColor')}>
                        <HugeiconsIcon icon={TextColorIcon} size="16" strokeWidth={2} />
                    </button>
                    {#if showTextColorMenu}
                        <div class="nb-menu nb-hl-menu" role="menu" aria-label="Text color">
                            {#each TEXT_COLORS as tc (tc.label)}
                                {#if tc.value}
                                    <button type="button" class="nb-hl-swatch" title={tc.label} aria-label={tc.label}
                                        style="background: {tc.value};" on:click={() => applyTextColor(tc.value)}></button>
                                {:else}
                                    <button type="button" class="nb-hl-clear" title="Default color" on:click={() => applyTextColor('')}>Auto</button>
                                {/if}
                            {/each}
                        </div>
                    {/if}
                </div>

                <div class="toolbar-divider"></div>
                <div class="toolbar-group toolbar-lists">
                    <button type="button" class="toolbar-btn" data-action="bulletList" title="Bulleted list" aria-label="Bulleted list" on:click={()=>handleToolbar('bulletList')}><HugeIcon name="list-bullet" /></button>
                    <button type="button" class="toolbar-btn" data-action="numberedList" title="Numbered list" aria-label="Numbered list" on:click={()=>handleToolbar('numberedList')}><HugeIcon name="list-number" /></button>
                    <button type="button" class="toolbar-btn" data-action="quote" title="Quote" aria-label="Quote" on:click={()=>handleToolbar('quote')}><HugeIcon name="quote-up" /></button>
                </div>

                <div class="toolbar-divider"></div>
                <div class="toolbar-group toolbar-actions">
                    <button type="button" class="toolbar-btn" data-action="link" title="Link" aria-label="Insert link" on:click={()=>handleToolbar('link')}><HugeIcon name="link-01" /></button>

                    <!-- Normal text highlighter (selection-based) -->
                    <div class="nb-menu-wrap">
                        <button type="button" class="toolbar-btn" data-action="highlightText"
                            aria-haspopup="true" aria-expanded={showHighlightMenu}
                            title="Highlight selected text" aria-label="Highlight text"
                            on:click={()=> toggleMenu('highlight')}>
                            <HugeiconsIcon icon={HighlighterIcon} size="16" strokeWidth={2} />
                        </button>
                        {#if showHighlightMenu}
                            <div class="nb-menu nb-hl-menu" role="menu" aria-label="Text highlight color">
                                {#each HIGHLIGHT_COLORS as hc (hc.label)}
                                    <button type="button" class="nb-hl-swatch" title={hc.label} aria-label={hc.label}
                                        style="background: {hc.value};" on:click={() => applyTextHighlight(hc.value)}></button>
                                {/each}
                                <button type="button" class="nb-hl-clear" title="Remove highlight" on:click={() => applyTextHighlight(null)}>Clear</button>
                            </div>
                        {/if}
                    </div>

                    <button type="button" class="toolbar-btn" class:active={isDrawMode} data-action="draw" title={isDrawMode ? 'Exit draw mode' : 'Draw & annotate directly on note'} aria-label="Draw and annotate" aria-pressed={isDrawMode} on:click={()=>handleToolbar('draw')}>
                        <HugeiconsIcon icon={AiSketchIcon} size="16" strokeWidth={2} />
                    </button>

                    <!-- Read mode icon toggle -->
                    <button type="button" class="toolbar-btn" id="notebookModeBtn"
                        data-cuelume-toggle="toggle"
                        aria-pressed={isViewMode}
                        title="Read mode" aria-label="Read mode"
                        on:click={()=> setViewMode(true)}>
                        <HugeIcon name="eye" />
                    </button>

                    <!-- AI icon-only button -->
                    <button type="button" class="toolbar-btn nb-ai-icon-btn" data-action="aiWrite"
                        data-cuelume-open="open" data-cuelume-emphasis="subtle"
                        aria-pressed={showAiOverlay}
                        title="Write with AI" aria-label="Write with AI"
                        on:click={()=>handleToolbar('aiWrite')}><HugeiconsIcon icon={AiEditingIcon} size="16" strokeWidth={2} /></button>

                    <!-- Save button right beside AI -->
                    <button type="button" class="notebook-btn notebook-btn-primary nb-tb-save-btn" id="notebookSaveBtn" data-cuelume-tap="tap" title="Save note" on:click={()=>saveNote(false)}>
                        <HugeIcon name="disk" />
                        <span>Save</span>
                    </button>
                </div>

                <!-- The occasional tools: checkbox, image, code, math, rule,
                     link a PDF, attach a file. -->
                <!-- is-right: right-aligned, so the menu grows leftwards from
                     the trigger instead of off the right edge of the screen. -->
                <div class="nb-menu-wrap is-right" style="margin-left:auto">
                    <button type="button" class="toolbar-btn" data-action="insertMore"
                        aria-haspopup="true" aria-expanded={showMoreMenu}
                        title="More tools" aria-label="More tools"
                        on:click={()=> toggleMenu('more')}>
                        <HugeIcon name="menu-01" />
                    </button>
                    {#if showMoreMenu}
                        <div class="nb-menu nb-more-menu" role="menu" aria-label="More tools">
                            <button type="button" class="nb-menu-item" role="menuitem" on:click={()=> runAndClose('more', 'checkbox')}><HugeIcon name="checkmark-square-01" /><span>Checklist</span></button>
                            <button type="button" class="nb-menu-item" role="menuitem" on:click={()=> runAndClose('more', 'code')}><HugeIcon name="code-01" /><span>Code block</span></button>
                            <button type="button" class="nb-menu-item" role="menuitem" on:click={()=> runAndClose('more', 'math')}><HugeIcon name="math" /><span>Formula</span></button>
                            <button type="button" class="nb-menu-item" role="menuitem" on:click={()=> runAndClose('more', 'image')}><HugeIcon name="image-01" /><span>Image</span></button>
                            <button type="button" class="nb-menu-item" role="menuitem" on:click={()=> runAndClose('more', 'divider')}><HugeIcon name="minus-sign" /><span>Divider</span></button>
                            <button type="button" class="nb-menu-item" role="menuitem" on:click={()=> runAndClose('more', 'linkPdf')}><HugeIcon name="pdf-01" /><span>Link a PDF</span></button>
                            <button type="button" class="nb-menu-item" role="menuitem" on:click={()=> runAndClose('more', 'attachment')}><HugeIcon name="attachment-01" /><span>Attach a file</span></button>

                            <div class="nb-menu-divider"></div>
                            <div class="nb-menu-section-label">Cover</div>
                            <div class="nb-menu-swatches" role="listbox" aria-label="Cover colour">
                                {#each NOTEBOOK_COVERS as cover (cover.id)}
                                    <button type="button" class="notebook-cover-option"
                                        class:selected={currentCover === cover.id}
                                        style={coverStyle(cover.id)}
                                        role="option" aria-selected={currentCover === cover.id}
                                        title={cover.label} aria-label={cover.label}
                                        on:click={()=> setCover(cover.id)}></button>
                                {/each}
                            </div>

                            <div class="nb-menu-divider"></div>
                            <button type="button" class="nb-menu-item" role="menuitem" on:click={openShareModal}><HugeIcon name="link-01" /><span>Share</span></button>
                            <button type="button" class="nb-menu-item" role="menuitem" on:click={()=> { closeMenus(); showExportModal = true; }}><HugeIcon name="download-01" /><span>Export</span></button>
                            <button type="button" class="nb-menu-item" role="menuitem" on:click={()=> { closeMenus(); document.getElementById('notebookManageBtnHidden')?.click(); }}><HugeIcon name="folder-open" /><span>Manage Notebooks</span></button>
                            {#if showDelete}
                                <button type="button" class="nb-menu-item nb-menu-danger" role="menuitem" on:click={()=> { closeMenus(); deleteCurrent(); }}><HugeIcon name="delete-02" /><span>Delete note</span></button>
                            {/if}
                        </div>
                    {/if}
                </div>
                <input type="file" id="notebookAttachmentInput" style="display:none" on:change={handleAttachment} />
            </div>
            {/if}

            <div class="notebook-editor-container" class:reading={isViewMode}>
                <!-- The page is the ruled paper. It grows with the content, so
                     the rules scroll with the text instead of being pinned to
                     the scroller — which is what makes them read as paper. -->
                <div class="notebook-page" id="notebookPage">
                {#if isViewMode}
                    <!-- Read mode. A separate surface, not an overlay: the
                         contenteditable is not in the DOM while this is up. It
                         also deliberately does NOT carry the `notebook-editor`
                         class, which renderMathInElement ignores — that is what
                         lets KaTeX render here. -->
                    <div class="notebook-view" id="notebookView" bind:this={viewEl} style="font-family: {activeFontFamily}; font-size: {currentFontSize};"></div>
                    {#if drawingObjects.length > 0 && DrawLayerComp}
                        <svelte:component this={DrawLayerComp} active={false} objects={drawingObjects} containerEl={viewEl} />
                    {/if}
                    {#if !contentHtml}
                        <div class="notebook-view-empty">
                            <HugeIcon name="note-01" size="28" />
                            <p>This note is empty.</p>
                        </div>
                    {/if}
                {:else}
                    {#if isLoadingContent && !contentHtml}
                        <div class="notebook-loading" style="padding: 2.5rem 1rem; text-align: center; color: var(--color-text-muted, #888); display: flex; align-items: center; justify-content: center; gap: 8px;">
                            <HugeiconsIcon icon={LoaderIcon} size="1.2em" class="hgi spin" />
                            <span>Loading note content...</span>
                        </div>
                    {/if}
                    <div class="notebook-editor" id="notebookEditor" contenteditable={!isDrawMode} data-placeholder="Start writing your note..." data-cuelume-type bind:this={editorEl} on:input={handleEditorInput} on:keydown={handleEditorKeydown} on:keyup={updateSelectionMenu} on:mouseup={() => setTimeout(updateSelectionMenu, 10)} on:touchend={() => setTimeout(updateSelectionMenu, 90)} on:paste={handleEditorPaste} on:click={handleEditorClick} style="font-family: {activeFontFamily}; font-size: {currentFontSize}; {isLoadingContent && !contentHtml ? 'display: none;' : ''}"></div>

                    {#if selectionMenu && !isDrawMode}
                        <div class="nb-sel-menu-wrap" style="top: {selectionMenu.top}px; left: {selectionMenu.left}px;" on:mousedown|preventDefault on:pointerdown|stopPropagation>
                            <div class="nb-sel-menu" role="toolbar" aria-label="Text formatting">
                                <button type="button" class="nb-sel-icon-btn is-ai" title="Ask AI" aria-label="Ask AI" on:click={askAiFromSelection}>
                                    <HugeiconsIcon icon={AiMagicIcon} size="15" strokeWidth={2} />
                                </button>
                                <span class="nb-sel-sep" aria-hidden="true"></span>
                                <button type="button" class="nb-sel-icon-btn" title="Bold" aria-label="Bold" on:click={() => { handleToolbar('bold'); updateSelectionMenu(); }}>
                                    <HugeiconsIcon icon={TextBoldIcon} size="14" strokeWidth={2} />
                                </button>
                                <button type="button" class="nb-sel-icon-btn" title="Italic" aria-label="Italic" on:click={() => { handleToolbar('italic'); updateSelectionMenu(); }}>
                                    <HugeiconsIcon icon={TextItalicIcon} size="14" strokeWidth={2} />
                                </button>
                                <button type="button" class="nb-sel-icon-btn" title="Underline" aria-label="Underline" on:click={() => { handleToolbar('underline'); updateSelectionMenu(); }}>
                                    <HugeiconsIcon icon={TextUnderlineIcon} size="14" strokeWidth={2} />
                                </button>
                                <button type="button" class="nb-sel-icon-btn" title="Toggle formula" aria-label="Toggle formula" on:click={() => { const r = selectionMenu.range; selectionMenu = null; toggleFormulaOnSelection(r); }}>
                                    <HugeIcon name="math" size="14" />
                                </button>
                                <span class="nb-sel-sep" aria-hidden="true"></span>
                                <button type="button" class="nb-sel-icon-btn" class:active={selectionSubMenu === 'color'} title="Text color" aria-label="Text color" on:click={() => selectionSubMenu = selectionSubMenu === 'color' ? null : 'color'}>
                                    <HugeiconsIcon icon={TextColorIcon} size="14" strokeWidth={2} />
                                </button>
                                <button type="button" class="nb-sel-icon-btn" class:active={selectionSubMenu === 'font'} title="Font" aria-label="Font" on:click={() => selectionSubMenu = selectionSubMenu === 'font' ? null : 'font'}>
                                    <HugeiconsIcon icon={TextFontIcon} size="14" strokeWidth={2} />
                                </button>
                                <button type="button" class="nb-sel-icon-btn" class:active={selectionSubMenu === 'size'} title="Font size" aria-label="Font size" on:click={() => selectionSubMenu = selectionSubMenu === 'size' ? null : 'size'}>
                                    <HugeiconsIcon icon={TextSmallcapsIcon} size="14" strokeWidth={2} />
                                </button>
                                <button type="button" class="nb-sel-icon-btn" class:active={selectionSubMenu === 'align'} title="Alignment" aria-label="Alignment" on:click={() => selectionSubMenu = selectionSubMenu === 'align' ? null : 'align'}>
                                    <HugeiconsIcon icon={TextAlignLeftIcon} size="14" strokeWidth={2} />
                                </button>
                            </div>

                            {#if selectionSubMenu === 'color'}
                                <div class="nb-sel-sub">
                                    {#each TEXT_COLORS as tc (tc.label)}
                                        {#if tc.value}
                                            <button type="button" class="nb-hl-swatch" title={tc.label} style="background: {tc.value};" on:click={() => applyTextColor(tc.value, selectionMenu?.range)}></button>
                                        {:else}
                                            <button type="button" class="nb-hl-clear" on:click={() => applyTextColor('', selectionMenu?.range)}>Auto</button>
                                        {/if}
                                    {/each}
                                </div>
                            {:else if selectionSubMenu === 'font'}
                                <div class="nb-sel-sub">
                                    {#each FONT_OPTIONS as f (f.id)}
                                        <button type="button" class="nb-sel-sub-pill" style="font-family: {f.family};" on:click={() => applySelectionFont(f.family, selectionMenu?.range)}>{f.label}</button>
                                    {/each}
                                </div>
                            {:else if selectionSubMenu === 'size'}
                                <div class="nb-sel-sub">
                                    {#each FONT_SIZES as sz (sz.px)}
                                        <button type="button" class="nb-sel-sub-pill" on:click={() => applyFontSize(sz.px, selectionMenu?.range)}>{sz.label}</button>
                                    {/each}
                                </div>
                            {:else if selectionSubMenu === 'align'}
                                <div class="nb-sel-sub">
                                    <button type="button" class="nb-sel-icon-btn" title="Align left" on:click={() => applyAlignment('left', selectionMenu?.range)}><HugeiconsIcon icon={TextAlignLeftIcon} size="14" strokeWidth={2} /></button>
                                    <button type="button" class="nb-sel-icon-btn" title="Align center" on:click={() => applyAlignment('center', selectionMenu?.range)}><HugeiconsIcon icon={TextAlignCenterIcon} size="14" strokeWidth={2} /></button>
                                    <button type="button" class="nb-sel-icon-btn" title="Align right" on:click={() => applyAlignment('right', selectionMenu?.range)}><HugeiconsIcon icon={TextAlignRightIcon} size="14" strokeWidth={2} /></button>
                                </div>
                            {/if}
                        </div>
                    {/if}

                    {#if (isDrawMode || drawingObjects.length > 0) && DrawLayerComp}
                        <svelte:component
                            this={DrawLayerComp}
                            active={isDrawMode}
                            objects={drawingObjects}
                            containerEl={editorEl}
                            dark={typeof document !== 'undefined' && (document.body.classList.contains('dark-mode') || document.body.classList.contains('amoled-mode') || document.body.classList.contains('coffee-dark-mode'))}
                            on:change={(e) => {
                                drawingObjects = e.detail?.objects || [];
                                saveStatusText = 'Saving...';
                                debouncedSave();
                            }}
                            on:close={() => isDrawMode = false}
                        />
                    {/if}

                    {#if activeLinkPopover}
                        <div class="nb-link-popover" style="top: {activeLinkPopover.top}px; left: {activeLinkPopover.left}px;">
                            <a href={activeLinkPopover.href} target="_blank" rel="noopener noreferrer" class="nb-link-popover-url" title={activeLinkPopover.href}>{activeLinkPopover.href}</a>
                            <div class="nb-link-popover-actions">
                                <button type="button" class="nb-link-popover-btn" title="Edit link" on:click={() => openLinkModal(activeLinkPopover.el)}>Edit</button>
                                <button type="button" class="nb-link-popover-btn is-danger" title="Remove link" on:click={() => removeActiveLink(activeLinkPopover.el)}>Unlink</button>
                            </div>
                        </div>
                    {/if}
                {/if}
                </div>
            </div>

            {#if pendingAiDiff && !isViewMode}
                <div class="nb-ai-diff-bar" role="region" aria-label="Review AI edit">
                    <span>AI edit highlighted — keep changes?</span>
                    <button type="button" class="nb-ai-diff-btn is-reject" on:click={rejectAiDiff}>Reject</button>
                    <button type="button" class="nb-ai-diff-btn is-accept" on:click={acceptAiDiff}>Approve</button>
                </div>
            {/if}

            {#if showAiOverlay && !isViewMode}
                <div class="nb-ai-bottom-dock" id="aiInputOverlay" role="dialog" aria-label="Ask AI">
                    {#if aiGenerating}
                        <div class="nb-ai-thinking-pill" aria-live="polite">
                            <span></span><span></span><span></span>
                        </div>
                    {/if}
                    {#if aiError}
                        <div class="ai-error-msg nb-ai-bottom-err">{aiError}</div>
                    {/if}
                    {#if aiSelectedContext && !aiGenerating}
                        <div class="nb-ai-reply-chip">
                            <span class="nb-ai-reply-icon" aria-hidden="true"><HugeiconsIcon icon={ArrowMoveDownRightIcon} size="14" strokeWidth={2} /></span>
                            <span class="nb-ai-reply-text">{aiSelectedContext.text}</span>
                            <button type="button" class="nb-ai-reply-clear" title="Clear selection context" aria-label="Clear selection context" on:click={() => aiSelectedContext = null}><HugeIcon name="cancel-01" size="12" /></button>
                        </div>
                    {/if}
                    {#if !aiGenerating && filteredSlashCommands.length > 0}
                        <div class="nb-ai-slash-menu" role="listbox" aria-label="AI slash commands">
                            {#each filteredSlashCommands as item, idx (item.cmd)}
                                <button
                                    type="button"
                                    class="nb-ai-slash-item"
                                    class:active={idx === aiSlashIdx}
                                    role="option"
                                    aria-selected={idx === aiSlashIdx}
                                    on:click={() => runSlashCommand(item)}
                                >
                                    <span class="nb-ai-slash-cmd">{item.cmd}</span>
                                    <span class="nb-ai-slash-desc">{item.desc}</span>
                                </button>
                            {/each}
                        </div>
                    {/if}
                    <div class="nb-ai-unified-box" class:is-expanded={Boolean(aiTalkAnswer && !aiGenerating)}>
                        {#if aiTalkAnswer && !aiGenerating}
                            <div class="nb-ai-talk-card" role="region" aria-label="AI answer">
                                <div class="nb-ai-talk-body">
                                    {@html aiTalkAnswer.html}
                                </div>
                                <div class="nb-ai-talk-actions">
                                    <button type="button" class="nb-ai-talk-btn is-insert" on:click={insertTalkAnswerToPage}>Insert to page</button>
                                    <button type="button" class="nb-ai-talk-btn" on:click={() => { aiTalkAnswer = null; }}>Dismiss</button>
                                </div>
                            </div>
                        {/if}
                        <div class="nb-ai-bottom-bar">
                            {#if aiTalkMode}
                                <button type="button" class="nb-ai-talk-badge" title="Exit talk mode" on:click={() => { aiTalkMode = false; aiTalkAnswer = null; aiTalkHistory = []; }}>
                                    Talk <HugeIcon name="cancel-01" size="10" />
                                </button>
                            {/if}
                            <textarea
                                rows="1"
                                id="aiPromptInput"
                                class="nb-ai-bottom-input"
                                autocomplete="off"
                                autocorrect="off"
                                autocapitalize="off"
                                spellcheck="false"
                                placeholder={aiTalkMode ? 'Ask a question about this note...' : 'Ask anything, or type / for commands...'}
                                data-cuelume-type
                                bind:value={aiPrompt}
                                disabled={aiGenerating}
                                on:keydown={handleAiKeydown}
                                autofocus
                            ></textarea>
                            <button
                                type="button"
                                class="nb-ai-close-inline"
                                id="aiCancelBtn"
                                title="Close AI"
                                aria-label="Close AI"
                                on:click={() => { stopAiGeneration(); showAiOverlay = false; aiTalkMode = false; aiTalkAnswer = null; aiTalkHistory = []; }}
                            ><HugeIcon name="cancel-01" size="14" /></button>
                            {#if aiGenerating}
                                <button
                                    type="button"
                                    class="nb-ai-action-circle is-stop"
                                    title="Stop generating"
                                    aria-label="Stop generating"
                                    on:click={stopAiGeneration}
                                ><span class="nb-ai-stop-sq"></span></button>
                            {:else}
                                <button
                                    type="button"
                                    class="nb-ai-action-circle"
                                    id="aiSubmitBtn"
                                    title="Send"
                                    aria-label="Send"
                                    disabled={!aiPrompt.trim()}
                                    on:click={() => submitAi()}
                                ><HugeiconsIcon icon={ArrowUp02Icon} size="16" strokeWidth={2} /></button>
                            {/if}
                        </div>
                    </div>
                </div>
            {/if}

            <a href="/notebooks" id="notebookManageBtnHidden" style="display:none" aria-hidden="true" on:click|preventDefault={() => {
                try { activeModalStore.set(null); } catch {}
                if (typeof window !== 'undefined' && window.__materioSetTab) {
                    try { window.__materioSetTab('notebooks'); } catch {}
                } else {
                    try { activeTab.set('notebooks'); } catch {}
                    if (typeof window !== 'undefined') {
                        try { pushState('/notebooks', { tab: 'notebooks' }); }
                        catch { try { window.history.pushState({ tab: 'notebooks' }, '', '/notebooks'); } catch {} }
                    }
                }
            }}>Manage Notebooks</a>
            </div><!-- /notebook-sheet -->
        </div><!-- /notebook-dialog -->
    </div>

    {#if showLinkModal}
        <div class="notebook-link-pdf-modal" id="nbLinkModal" style="display:flex" on:click|self={()=>showLinkModal=false}>
            <div class="nb-custom-dialog">
                <div class="link-pdf-header">
                    <h3><HugeIcon name="link-01" /> {editingLinkEl ? 'Edit link' : 'Insert link'}</h3>
                    <button type="button" class="link-pdf-close" on:click={()=>showLinkModal=false}><HugeIcon name="cancel-01" /></button>
                </div>
                <form class="nb-custom-form" on:submit|preventDefault={applyLinkModal}>
                    <label class="nb-field">
                        <span>URL</span>
                        <input type="text" class="nb-input" placeholder="https://example.com or materio://docs" bind:value={linkUrlInput} autofocus />
                    </label>
                    <label class="nb-field">
                        <span>Text (optional)</span>
                        <input type="text" class="nb-input" placeholder="Display text" bind:value={linkTextInput} />
                    </label>
                    <div class="nb-custom-actions">
                        {#if editingLinkEl}
                            <button type="button" class="notebook-btn notebook-btn-secondary nb-btn-danger" on:click={() => removeActiveLink(editingLinkEl)}>Unlink</button>
                        {/if}
                        <div style="flex:1"></div>
                        <button type="button" class="notebook-btn notebook-btn-secondary" on:click={()=>showLinkModal=false}>Cancel</button>
                        <button type="submit" class="notebook-btn notebook-btn-primary" disabled={!linkUrlInput.trim()}>{editingLinkEl ? 'Save' : 'Insert'}</button>
                    </div>
                </form>
            </div>
        </div>
    {/if}

    {#if showMathModal}
        <div class="notebook-link-pdf-modal" id="nbMathModal" style="display:flex" on:click|self={()=>showMathModal=false}>
            <div class="nb-custom-dialog">
                <div class="link-pdf-header">
                    <h3><HugeIcon name="math" /> Insert formula</h3>
                    <button type="button" class="link-pdf-close" on:click={()=>showMathModal=false}><HugeIcon name="cancel-01" /></button>
                </div>
                <form class="nb-custom-form" on:submit|preventDefault={applyMathModal}>
                    <label class="nb-field">
                        <span>LaTeX expression</span>
                        <input type="text" class="nb-input nb-input-mono" placeholder="E = mc^2 or \frac&#123;a&#125;&#123;b&#125;" bind:value={mathExprInput} autofocus />
                    </label>
                    <div class="nb-math-chips">
                        {#each ['\\frac{a}{b}', '\\sqrt{x}', '\\sum_{i=1}^{n}', '\\int_{a}^{b}', 'x^{2}', '\\alpha + \\beta'] as snippet}
                            <button type="button" class="nb-math-chip" on:click={() => { mathExprInput = mathExprInput ? `${mathExprInput} ${snippet}` : snippet; }}>{snippet}</button>
                        {/each}
                    </div>
                    <div class="nb-math-preview" bind:this={mathPreviewEl}></div>
                    <label class="nb-checkbox-row">
                        <input type="checkbox" bind:checked={mathDisplayMode} />
                        <span>Display as block equation</span>
                    </label>
                    <div class="nb-custom-actions">
                        {#if editingMathEl}
                            <button type="button" class="notebook-btn notebook-btn-secondary nb-btn-danger" on:click={removeEditingMath}>To plain text</button>
                        {/if}
                        <div style="flex:1"></div>
                        <button type="button" class="notebook-btn notebook-btn-secondary" on:click={()=>showMathModal=false}>Cancel</button>
                        <button type="submit" class="notebook-btn notebook-btn-primary" disabled={!mathExprInput.trim()}>{editingMathEl ? 'Update' : 'Insert'}</button>
                    </div>
                </form>
            </div>
        </div>
    {/if}

    {#if showImageModal}
        <div class="notebook-link-pdf-modal" id="nbImageModal" style="display:flex" on:click|self={()=>showImageModal=false}>
            <div class="nb-custom-dialog">
                <div class="link-pdf-header">
                    <h3><HugeIcon name="image-01" /> Insert image</h3>
                    <button type="button" class="link-pdf-close" on:click={()=>showImageModal=false}><HugeIcon name="cancel-01" /></button>
                </div>
                <form class="nb-custom-form" on:submit|preventDefault={applyImageModal}>
                    <label class="nb-field">
                        <span>Image URL</span>
                        <input type="text" class="nb-input" placeholder="https://..." bind:value={imageUrlInput} autofocus />
                    </label>
                    <label class="nb-field">
                        <span>Alt text (optional)</span>
                        <input type="text" class="nb-input" placeholder="Describe the image" bind:value={imageAltInput} />
                    </label>
                    <div class="nb-custom-actions">
                        <div style="flex:1"></div>
                        <button type="button" class="notebook-btn notebook-btn-secondary" on:click={()=>showImageModal=false}>Cancel</button>
                        <button type="submit" class="notebook-btn notebook-btn-primary" disabled={!imageUrlInput.trim()}>Insert</button>
                    </div>
                </form>
            </div>
        </div>
    {/if}

    {#if showLinkPdfModal}
        <div class="notebook-link-pdf-modal" id="linkPdfModal" style="display:flex" on:click|self={()=>showLinkPdfModal=false}>
            <div class="link-pdf-dialog">
                <div class="link-pdf-header">
                    <h3><HugeIcon name="link-01" /> Link to PDF</h3>
                    <button type="button" class="link-pdf-close" id="linkPdfCloseBtn" on:click={()=>showLinkPdfModal=false}><HugeIcon name="cancel-01" /></button>
                </div>
                <div class="link-pdf-content">
                    {#if linkedPdfName}
                        <div class="link-pdf-current">
                            <div class="link-pdf-info">
                                <span class="link-pdf-current-label">Currently linked</span>
                                <span class="link-pdf-name">{linkedPdfName}</span>
                            </div>
                            <button type="button" class="notebook-btn notebook-btn-secondary nb-btn-danger" on:click={unlinkPdf}>Unlink</button>
                        </div>
                    {/if}
                    <div class="link-pdf-search-container">
                        <input type="text" placeholder="Search library PDFs by topic, subject, or sem..." class="link-pdf-search" bind:value={pdfSearchQuery} autofocus />
                    </div>
                    <div class="link-pdf-list">
                        {#if isLoadingPdfLib}
                            <div class="link-pdf-empty">Loading PDF library from CDN...</div>
                        {:else if pdfLibError}
                            <div class="link-pdf-empty">{pdfLibError}</div>
                        {:else if filteredPdfItems.length === 0}
                            <div class="link-pdf-empty">No matching PDFs found.</div>
                        {:else}
                            {#each filteredPdfItems as item (item.url || `${item.semester}-${item.subject}-${item.category}-${item.name}`)}
                                <div class="link-pdf-option" class:is-linked={linkedPdfName === item.name && (!item.url || currentLinkedPdf?.url === item.url)}>
                                    <HugeIcon name="pdf-01" size="18" />
                                    <div class="link-pdf-info">
                                        <span class="link-pdf-name">{item.name}</span>
                                        <span class="link-pdf-path">{item.subject}{item.category ? ` · ${item.category}` : ''}{item.semesterLabel ? ` · ${item.semesterLabel}` : ''}</span>
                                    </div>
                                    {#if linkedPdfName === item.name && (!item.url || currentLinkedPdf?.url === item.url)}
                                        <button type="button" class="link-pdf-select-btn is-unlink" on:click={unlinkPdf}>Unlink</button>
                                    {:else}
                                        <button type="button" class="link-pdf-select-btn" on:click={() => linkPdfItem(item)}>Link</button>
                                    {/if}
                                </div>
                            {/each}
                        {/if}
                    </div>
                </div>
            </div>
        </div>
    {/if}

    {#if showShareModal}
        <div class="notebook-link-pdf-modal" id="nbShareModal" style="display:flex" on:click|self={()=>showShareModal=false}>
            <div class="nb-custom-dialog">
                <div class="link-pdf-header">
                    <h3><HugeIcon name="link-01" /> Share notebook</h3>
                    <button type="button" class="link-pdf-close" on:click={()=>showShareModal=false}><HugeIcon name="cancel-01" /></button>
                </div>
                <div class="nb-custom-form">
                    <div class="nb-share-options" role="radiogroup" aria-label="Notebook visibility">
                        <button type="button" class="nb-share-opt" class:active={noteVisibility === 'private'} on:click={() => setNoteVisibility('private')}>
                            <strong>Private</strong>
                            <span>Only opens when you are signed into your account</span>
                        </button>
                        <button type="button" class="nb-share-opt" class:active={noteVisibility === 'public'} on:click={() => setNoteVisibility('public')}>
                            <strong>Public</strong>
                            <span>Anyone with this link can view it</span>
                        </button>
                    </div>
                    <div class="nb-share-link-row">
                        <input type="text" class="nb-input" readonly value={shareUrl} on:click={(e) => e.currentTarget.select()} />
                        <button type="button" class="notebook-btn notebook-btn-primary" on:click={copyShareUrl}>
                            {shareCopied ? 'Copied' : 'Copy'}
                        </button>
                    </div>
                    {#if shareError}
                        <div class="ai-error-msg">{shareError}</div>
                    {/if}
                </div>
            </div>
        </div>
    {/if}

    {#if showExportModal}
        <div class="notebook-export-modal" id="notebookExportModal" style="display:flex" on:click|self={()=>showExportModal=false}>
            <div class="notebook-export-dialog">
                <div class="notebook-export-header"><h3><HugeIcon name="download-01" /> Export Note</h3><button type="button" class="notebook-export-close" id="notebookExportCloseBtn" on:click={()=>showExportModal=false}><HugeIcon name="cancel-01" /></button></div>
                <div class="notebook-export-content">
                    <div class="export-option" data-format="markdown" on:click={()=>doExport('md')}><HugeIcon name="file-02" /><span>Markdown (.md)</span></div>
                    <div class="export-option" data-format="html" on:click={()=>doExport('html')}><HugeIcon name="code-01" /><span>HTML (.html)</span></div>
                    <div class="export-option" data-format="txt" on:click={()=>doExport('txt')}><HugeIcon name="file-02" /><span>Plain Text (.txt)</span></div>
                    <div class="export-option" data-format="pdf" on:click={()=>doExport('pdf')}><HugeIcon name="pdf-01" /><span>PDF (.pdf)</span></div>
                </div>
            </div>
        </div>
    {/if}
{/if}
