import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

const SYSTEM_PROMPT = `You are a concise, helpful writing assistant embedded inside a student's ruled notebook app (Materio).
Return clean, well-structured HTML fragments suitable for direct insertion into a contenteditable notebook.
Rules:
- If the current note title is empty or "Untitled Note", start your response with a single first line:
  TITLE: <short 3-6 word title without quotes or punctuation>
  followed by a blank line and the HTML content.
- Allowed HTML tags ONLY: <p>, <h3>, <ul>, <ol>, <li>, <strong>, <em>, <code>, <pre>, <blockquote>.
- Do NOT wrap output in markdown code fences (\`\`\`html).
- Do NOT include <html>, <body>, <script>, <style>, or inline style attributes.
- Keep output crisp, well-organized, and directly useful—no filler intros like "Sure! Here is..." or closing pleasantries.`;

function extractSuggestedTitle(raw) {
	const cleaned = stripCodeFences(raw);
	const match = cleaned.match(/^\s*TITLE:\s*([^\r\n]+)\s*(?:\r?\n|$)/i);
	if (!match) return { suggestedTitle: null, body: cleaned };
	const suggestedTitle = match[1].trim().replace(/^["']|["']$/g, '').slice(0, 80);
	const body = cleaned.slice(match[0].length).trim();
	return { suggestedTitle: suggestedTitle || null, body };
}

const NVIDIA_MODELS = [
	'thinkingmachines/inkling-2-mini',
	'thinkingmachines/inkling-2-small',
	'qwen/qwen4-35b-a3b',
	'nvidia/nemotron-3.5-lightning-30b-a3b',
	'z-ai/glm-5.3-flash'
];

const GEMINI_MODELS = [
	'gemini-3.1-flash-lite',
	'gemini-2.5-flash-lite',
	'gemini-2.5-flash',
	'gemini-flash-lite-latest'
];

function stripCodeFences(str) {
	return String(str || '')
		.trim()
		.replace(/^```(?:html|markdown|md)?\s*/i, '')
		.replace(/\s*```$/i, '')
		.trim();
}

function escapeHtml(text) {
	return String(text || '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function markdownToSafeHtml(raw) {
	const text = stripCodeFences(raw);
	if (!text) return '';

	// If the model already returned safe HTML blocks, sanitize lightly and return
	if (/<(p|h[1-3]|ul|ol|li|blockquote|pre)\b/i.test(text)) {
		return text
			.replace(/<script[\s\S]*?<\/script>/gi, '')
			.replace(/<style[\s\S]*?<\/style>/gi, '')
			.replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
			.replace(/\sstyle\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
			.replace(/<h1\b/gi, '<h3')
			.replace(/<\/h1>/gi, '</h3>')
			.replace(/<h2\b/gi, '<h3')
			.replace(/<\/h2>/gi, '</h3>');
	}

	// Otherwise convert simple markdown lines to HTML
	const lines = text.split(/\r?\n/);
	const out = [];
	let inUl = false;
	let inOl = false;

	const closeLists = () => {
		if (inUl) { out.push('</ul>'); inUl = false; }
		if (inOl) { out.push('</ol>'); inOl = false; }
	};

	const inlineFmt = (s) => escapeHtml(s)
		.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
		.replace(/\*(.+?)\*/g, '<em>$1</em>')
		.replace(/`([^`]+)`/g, '<code>$1</code>');

	for (const line of lines) {
		const trimmed = line.trim();
		if (!trimmed) {
			closeLists();
			continue;
		}
		const hMatch = trimmed.match(/^#{1,3}\s+(.*)$/);
		if (hMatch) {
			closeLists();
			out.push(`<h3>${inlineFmt(hMatch[1])}</h3>`);
			continue;
		}
		const ulMatch = trimmed.match(/^[-*•]\s+(.*)$/);
		if (ulMatch) {
			if (inOl) { out.push('</ol>'); inOl = false; }
			if (!inUl) { out.push('<ul>'); inUl = true; }
			out.push(`<li>${inlineFmt(ulMatch[1])}</li>`);
			continue;
		}
		const olMatch = trimmed.match(/^\d+[.)]\s+(.*)$/);
		if (olMatch) {
			if (inUl) { out.push('</ul>'); inUl = false; }
			if (!inOl) { out.push('<ol>'); inOl = true; }
			out.push(`<li>${inlineFmt(olMatch[1])}</li>`);
			continue;
		}
		const qMatch = trimmed.match(/^>\s+(.*)$/);
		if (qMatch) {
			closeLists();
			out.push(`<blockquote>${inlineFmt(qMatch[1])}</blockquote>`);
			continue;
		}
		closeLists();
		out.push(`<p>${inlineFmt(trimmed)}</p>`);
	}
	closeLists();
	return out.join('');
}

async function fetchJsonWithTimeout(url, options, timeoutMs = 20000) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const res = await fetch(url, { ...options, signal: controller.signal });
		if (!res.ok) {
			const body = await res.text().catch(() => '');
			throw new Error(`HTTP ${res.status}: ${body.slice(0, 180)}`);
		}
		return await res.json();
	} finally {
		clearTimeout(timer);
	}
}

async function callHuggingFace(messages) {
	const rawUrl = env.HF_LLM_URL || process.env.HF_LLM_URL;
	if (!rawUrl) throw new Error('HF_LLM_URL is not configured');
	const url = rawUrl.endsWith('/chat') ? rawUrl : `${rawUrl.replace(/\/$/, '')}/chat`;
	const token = env.HF_TOKEN || process.env.HF_TOKEN;

	// CPU float32 Qwen2.5-3B is slow, so keep max_new_tokens modest and allow
	// enough time for cold wake + generation.
	const data = await fetchJsonWithTimeout(
		url,
		{
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				...(token ? { Authorization: `Bearer ${token}` } : {})
			},
			body: JSON.stringify({
				messages,
				max_new_tokens: 256,
				temperature: 0.6
			})
		},
		45000
	);

	const raw =
		typeof data?.response === 'string'
			? data.response
			: data?.choices?.[0]?.message?.content;

	if (!raw || !String(raw).trim()) {
		throw new Error('HF endpoint returned empty response');
	}
	return { text: String(raw), provider: 'hf', model: 'Qwen2.5-3B (HF)' };
}

async function callNvidia(messages, modelList = NVIDIA_MODELS) {
	const key = env.NVIDIA_API_KEY || env.NVIDIA_NIM_KEY || process.env.NVIDIA_API_KEY || process.env.NVIDIA_NIM_KEY;
	if (!key) throw new Error('NVIDIA_API_KEY is not configured');

	let lastErr;
	for (const model of modelList) {
		try {
			const data = await fetchJsonWithTimeout(
				'https://integrate.api.nvidia.com/v1/chat/completions',
				{
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						Authorization: `Bearer ${key}`
					},
					body: JSON.stringify({
						model,
						messages,
						max_tokens: 800,
						temperature: 0.6
					})
				},
				12000
			);
			const content = data?.choices?.[0]?.message?.content;
			if (content && content.trim()) {
				return { text: content, provider: 'nvidia', model };
			}
		} catch (err) {
			lastErr = err;
		}
	}
	throw lastErr || new Error('NVIDIA models failed');
}

async function callGemini(userContent) {
	const key = env.GEMINI_API_KEY || env.GOOGLE_AI_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_KEY;
	if (!key) throw new Error('GEMINI_API_KEY is not configured');

	let lastErr;
	for (const model of GEMINI_MODELS) {
		try {
			const data = await fetchJsonWithTimeout(
				`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
						contents: [{ role: 'user', parts: [{ text: userContent }] }],
						generationConfig: { maxOutputTokens: 900, temperature: 0.6 }
					})
				},
				20000
			);
			const content = data?.candidates?.[0]?.content?.parts?.[0]?.text;
			if (content && content.trim()) {
				return { text: content, provider: 'gemini', model };
			}
		} catch (err) {
			lastErr = err;
		}
	}
	throw lastErr || new Error('Gemini models failed');
}

async function callOpenRouter(messages) {
	const key = env.OPENROUTER_API_KEY || process.env.OPENROUTER_API_KEY;
	if (!key) throw new Error('OPENROUTER_API_KEY is not configured');

	const data = await fetchJsonWithTimeout(
		'https://openrouter.ai/api/v1/chat/completions',
		{
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${key}`
			},
			body: JSON.stringify({
				model: 'meta-llama/llama-3.2-3b-instruct:free',
				messages,
				max_tokens: 900,
				temperature: 0.6
			})
		},
		20000
	);
	const content = data?.choices?.[0]?.message?.content;
	if (!content || !content.trim()) throw new Error('OpenRouter returned empty response');
	return { text: content, provider: 'openrouter', model: data?.model || 'openrouter-free' };
}

export async function POST({ request }) {
	try {
		const body = await request.json();
		const prompt = String(body?.prompt || '').trim();
		const mode = String(body?.mode || 'basic').toLowerCase(); // 'basic' | 'nvidia-light' | 'nvidia-vision' | 'auto'
		const noteTitle = String(body?.title || '').trim();
		const noteContext = String(body?.context || '').trim().slice(0, 8000);
		const selectedText = String(body?.selectedText || '').trim().slice(0, 3000);
		const linkedPdf = body?.linkedPdf || null;

		if (!prompt) {
			return json({ error: 'Prompt is required.' }, { status: 400 });
		}

		const contextParts = [];
		if (noteTitle) contextParts.push(`Note title: ${noteTitle}`);
		if (linkedPdf?.name) {
			contextParts.push(`Linked PDF: ${linkedPdf.name}${linkedPdf.subject ? ` (${linkedPdf.subject})` : ''}`);
		}
		if (noteContext) contextParts.push(`Current note content:\n${noteContext}`);
		if (selectedText) {
			contextParts.push(
				`USER SELECTED TEXT (act specifically on this excerpt; if rephrasing/rewriting/fixing, return ONLY the replacement text without a TITLE: line or extra commentary):\n"""\n${selectedText}\n"""`
			);
		}

		const userContent = contextParts.length
			? `${contextParts.join('\n')}\n\nRequest: ${prompt}`
			: prompt;

		const messages = [
			{ role: 'system', content: SYSTEM_PROMPT },
			{ role: 'user', content: userContent }
		];

		// Automatic provider cascade — fastest verified hosted models first, self-hosted HF last
		const attempts = [
			() => callGemini(userContent),
			() => callNvidia(messages, NVIDIA_MODELS),
			() => callHuggingFace(messages),
			() => callOpenRouter(messages)
		];

		let result = null;
		const errors = [];
		for (const attempt of attempts) {
			try {
				result = await attempt();
				if (result) break;
			} catch (err) {
				errors.push(err?.message || String(err));
			}
		}

		if (!result) {
			console.error('Notebook AI all providers failed:', errors);
			return json(
				{
					error: 'All AI providers are unavailable right now. Please try again in a moment.',
					details: errors.slice(0, 3)
				},
				{ status: 503 }
			);
		}

		const { suggestedTitle, body: cleanBody } = extractSuggestedTitle(result.text);

		return json({
			html: markdownToSafeHtml(cleanBody),
			text: cleanBody,
			suggestedTitle,
			provider: result.provider,
			model: result.model
		});
	} catch (err) {
		console.error('Notebook AI route error:', err);
		return json({ error: err?.message || 'Failed to generate AI response.' }, { status: 500 });
	}
}

export async function GET() {
	const hasHf = Boolean(env.HF_LLM_URL || process.env.HF_LLM_URL);
	const hasNvidia = Boolean(env.NVIDIA_API_KEY || env.NVIDIA_NIM_KEY || process.env.NVIDIA_API_KEY || process.env.NVIDIA_NIM_KEY);
	const hasGemini = Boolean(env.GEMINI_API_KEY || env.GOOGLE_AI_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_KEY);
	return json({
		available: hasHf || hasNvidia || hasGemini
	});
}
