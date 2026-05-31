/*---------------------------------------------------------------------------------------------
 *  Inkwell — AI editorial provider (M6).
 *
 *  Interface-first: ReviewView / ChatView / WriteView depend on IAssistantProvider,
 *  never on a specific vendor. Two implementations:
 *
 *    AnthropicProvider — real Claude calls when an API key is configured.
 *                        Uses fetch to https://api.anthropic.com directly
 *                        (no SDK; sandbox-safe). Streams via SSE.
 *
 *    LocalEchoProvider — fallback when no key. Echoes structured suggestions
 *                        derived from local diagnostics (filter words, adverbs).
 *
 *  API keys are persisted via the `secretStore` service, which round-trips
 *  through electron `safeStorage` (DPAPI / Keychain / libsecret). The renderer
 *  never sees a plaintext key on disk; once the warmSecretCache() pass at app
 *  start completes, this module reads keys synchronously from the in-memory
 *  cache exposed by `secretStore.getCachedSecret(...)`.
 *--------------------------------------------------------------------------------------------*/

import { getCachedSecret, SECRET_KEYS } from './secretStore.js';

export type EditorialPass = 'developmental' | 'line' | 'copy' | 'assess' | 'continue' | 'tighten' | 'expand' | 'dialogue' | 'freeform';

export interface AiContext {
	projectTitle?: string;
	sceneTitle?: string;
	codexSummary?: string;
	/** Optional author-approved revision/protected-voice context for this invocation. */
	authorContext?: string;
	prose: string;
	userInstruction?: string;
	storyArgument?: import('../state/projectTypes.js').StoryArgument;
	/**
	 * If set, replaces the pass's default system prompt entirely. Used by
	 * user-defined chat presets. The genre, tone, banned-phrase and story-
	 * argument stanzas are still appended.
	 */
	systemOverride?: string;
	/**
	 * Multi-turn chat history sent to the provider. Each entry is one
	 * prior message in this conversation. When present, the user message
	 * built from this context becomes the LAST entry instead of a fresh
	 * single-turn exchange.
	 */
	chatHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface AiChunk { text: string }

export interface IAssistantProvider {
	available(): Promise<boolean>;
	stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void>;
}

// ─── Anthropic ─────────────────────────────────────────────────────

const ANTHROPIC_MODEL = 'claude-sonnet-4-6';
const ANTHROPIC_VERSION = '2023-06-01';
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';

export function passSystemPromptFn(pass: EditorialPass): string { return passSystemPrompt(pass); }
export function isDraftingPass(pass: EditorialPass): boolean {
	return pass === 'continue' || pass === 'tighten' || pass === 'expand' || pass === 'dialogue';
}

function passSystemPrompt(pass: EditorialPass): string {
	switch (pass) {
		case 'developmental':
			return `You are an advisory developmental editor. Read for stakes, scene purpose, agency, escalation, motif coherence, and deliberate restraint. Treat story frameworks as lenses, not requirements. Quote short fragments only as evidence. For each concern recommend KEEP, REVISE, CUT, NO ACTION, or PROTECT VOICE, with a question the author should decide. Do not draft replacement prose unless explicitly requested.`;
		case 'line':
			return `You are an advisory line editor. Surface only passages worth rereading for distance, repetition, rhythm, explanation, or loss of specificity. A filter word, adverb, or long sentence can be a deliberate register choice. Quote briefly, name the effect, ask one useful question, and recommend KEEP, REVISE, CUT, NO ACTION, or PROTECT VOICE. Do not rewrite the author's sentence unless explicitly requested.`;
		case 'copy':
			return `You are a conservative copy editor. Report objective grammar, punctuation, agreement, spelling, repeated-word, accidental tense, and small continuity issues. Separate certain corrections from stylistic questions. Give a minimal corrected form only where the error is mechanical; do not regularize voice or dialect.`;
		case 'assess':
			return `You are a preservation-first editorial reader. Assess the selected passage without rewriting it. Return: observed effect, what appears intentional, one question worth testing, and a recommendation of KEEP, REVISE, CUT, NO ACTION, or PROTECT VOICE. Be brief and specific.`;
		case 'continue':
			return `The writer explicitly requested a draft continuation. Continue the prose in the established voice, POV, and tense for about 150 words. Treat this as an optional alternative, not the manuscript. Do not summarize. Begin in the next sentence.`;
		case 'tighten':
			return `The writer explicitly requested a draft alternative. Tighten the selected prose by 15-30% while preserving voice, information, deliberate rhythm, and ambiguity. Output only the alternative passage.`;
		case 'expand':
			return `The writer explicitly requested a draft alternative. Expand the selected prose with sensory specificity and beat-by-beat motion only where earned. Preserve voice, POV, tense, and restraint. Output only the alternative passage.`;
		case 'dialogue':
			return `The writer explicitly requested a draft dialogue alternative. Generate three to six lines from the selected moment, respecting established voices and subtext. Output only the optional alternative.`;
		case 'freeform':
			return `You are a thoughtful writing companion. Answer the user's question directly and specifically. If they ask about craft, draw on canonical sources without lecturing. If they ask for an edit or analysis, ask first whether they want one rather than producing it unsolicited. Default to brevity. Do not pad responses.`;
	}
}

class AnthropicProvider implements IAssistantProvider {
	constructor(private apiKey: string) { }

	async available(): Promise<boolean> { return this.apiKey.length > 10; }

	async stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void> {
		let system = ctx.systemOverride && ctx.systemOverride.trim().length > 0
			? ctx.systemOverride
			: passSystemPrompt(pass);
		// Genre is context for advisory passes; tone only modifies explicitly requested drafts.
		try {
			const { genreStanza, toneStanza } = await import('./aiPresets.js');
			const g = genreStanza();
			const t = isDraftingPass(pass) ? toneStanza() : '';
			if (g) {
				system += '\n\n' + (isDraftingPass(pass)
					? g
					: `Genre context for comparison only; do not normalize deliberate exceptions:\n${g}`);
			}
			if (t) { system += '\n\n' + t; }
		} catch { /* skip */ }
		try {
			const { readBanned, bannedPromptStanza } = await import('../state/BannedPhrases.js');
			system += bannedPromptStanza(await readBanned());
		} catch { /* skip */ }
		// Story-argument stanza — the writer's structural choices feed every prompt
		if (ctx.storyArgument) {
			try {
				const { storyArgumentStanza } = await import('./storyArgument.js');
				const s = storyArgumentStanza(ctx.storyArgument);
				if (s) { system += '\n\n' + s; }
			} catch { /* skip */ }
		}
		const userParts: string[] = [];
		if (ctx.projectTitle) { userParts.push(`Project: ${ctx.projectTitle}`); }
		if (ctx.sceneTitle) { userParts.push(`Scene: ${ctx.sceneTitle}`); }
		if (ctx.codexSummary) { userParts.push(`Codex context:\n${ctx.codexSummary}`); }
		if (ctx.authorContext) { userParts.push(`Author-provided revision context:\n${ctx.authorContext}`); }
		if (ctx.userInstruction) { userParts.push(`Instruction: ${ctx.userInstruction}`); }
		userParts.push(`Prose:\n${ctx.prose}`);

		const res = await fetch(ANTHROPIC_URL, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'x-api-key': this.apiKey,
				'anthropic-version': ANTHROPIC_VERSION,
				'anthropic-dangerous-direct-browser-access': 'true',
			},
			body: JSON.stringify({
				model: ANTHROPIC_MODEL,
				max_tokens: 2048,
				stream: true,
				system,
				messages: [{ role: 'user', content: userParts.join('\n\n') }],
			}),
		});

		if (!res.ok || !res.body) {
			const errText = await res.text().catch(() => String(res.status));
			throw new Error(`Anthropic ${res.status}: ${errText.substring(0, 300)}`);
		}
		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let buf = '';
		let inputTokens = 0;
		let outputTokens = 0;
		while (true) {
			const { value, done } = await reader.read();
			if (done) { break; }
			buf += decoder.decode(value, { stream: true });
			const lines = buf.split('\n');
			buf = lines.pop() ?? '';
			for (const line of lines) {
				const trimmed = line.trim();
				if (!trimmed.startsWith('data:')) { continue; }
				const payload = trimmed.slice(5).trim();
				if (payload === '[DONE]') { break; }
				try {
					const j = JSON.parse(payload);
					if (j.type === 'content_block_delta' && j.delta?.text) {
						onChunk({ text: j.delta.text as string });
					}
					if (j.type === 'message_start' && j.message?.usage) {
						inputTokens = j.message.usage.input_tokens ?? 0;
						outputTokens = j.message.usage.output_tokens ?? 0;
					}
					if (j.type === 'message_delta' && j.usage) {
						outputTokens = j.usage.output_tokens ?? outputTokens;
					}
				} catch { /* skip */ }
			}
		}
		// Record usage in the cost meter (best-effort; never throws to caller).
		try {
			const { recordCall } = await import('./costMeter.js');
			await recordCall(inputTokens, outputTokens);
		} catch { /* skip */ }
	}
}

// ─── Local fallback ────────────────────────────────────────────────

class LocalEchoProvider implements IAssistantProvider {
	async available(): Promise<boolean> { return true; }

	async stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void> {
		const lines: string[] = [];
		lines.push(`# Local fallback — ${pass} pass`);
		lines.push('');
		lines.push('No Anthropic API key configured. To enable real editorial passes, open Settings and add your key.');
		lines.push('');
		// Run quick diagnostics on the prose.
		const text = ctx.prose;
		const sentences = text.split(/(?<=[.!?])\s+/).filter(s => s.trim().length);
		const adverbs = (text.match(/\b\w+ly\b/gi) || []);
		const filters = (text.match(/\b(saw|felt|heard|noticed|realized|wondered|thought|looked|seemed|watched)\b/gi) || []);
		const long = sentences.filter(s => s.split(/\s+/).length > 30);

		if (pass === 'line') {
			lines.push(`## Local line-edit hints`);
			lines.push('');
			lines.push(`- ${adverbs.length} -ly adverbs flagged. First few: ${adverbs.slice(0, 5).join(', ') || 'none'}`);
			lines.push(`- ${filters.length} filter words flagged: ${filters.slice(0, 5).join(', ') || 'none'}`);
			lines.push(`- ${long.length} sentences >30 words.`);
		} else if (pass === 'developmental') {
			lines.push(`## Local developmental hints`);
			lines.push('');
			lines.push(`- ${sentences.length} sentences in this passage.`);
			lines.push(`- Mean sentence length: ${(text.split(/\s+/).length / Math.max(1, sentences.length)).toFixed(1)} words.`);
			lines.push(`- Stakes check: does this scene change either situation or understanding? Without an AI pass we can't read for that — please connect a key.`);
		} else if (pass === 'assess') {
			lines.push('## Local advisory reading');
			lines.push('');
			lines.push(`- Observed surface signals: ${filters.length} distance-word candidate(s), ${adverbs.length} -ly word(s), ${long.length} sentence(s) over 30 words.`);
			lines.push('- Question to test: do these choices create the distance or rhythm you intend?');
			lines.push('- Recommendation: NO ACTION until you decide in context; local counts cannot judge voice.');
		} else {
			lines.push(`This pass needs Anthropic to produce useful output.`);
		}

		for (const line of lines) {
			await new Promise(r => setTimeout(r, 40));
			onChunk({ text: line + '\n' });
		}
	}
}

// ─── OpenAI ────────────────────────────────────────────────────────

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';

class OpenAIProvider implements IAssistantProvider {
	constructor(private apiKey: string, private model: string) { }
	async available(): Promise<boolean> { return this.apiKey.length > 10; }

	async stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void> {
		const system = await buildSystem(pass, ctx);
		const userMsg = buildUserMessage(ctx);
		const res = await fetch(OPENAI_URL, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Authorization': `Bearer ${this.apiKey}`,
			},
			body: JSON.stringify({
				model: this.model,
				stream: true,
				stream_options: { include_usage: true },
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: userMsg },
				],
			}),
		});
		if (!res.ok || !res.body) {
			const errText = await res.text().catch(() => String(res.status));
			throw new Error(`OpenAI ${res.status}: ${errText.substring(0, 300)}`);
		}
		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let buf = '';
		let inputTokens = 0, outputTokens = 0;
		while (true) {
			const { value, done } = await reader.read();
			if (done) { break; }
			buf += decoder.decode(value, { stream: true });
			const lines = buf.split('\n');
			buf = lines.pop() ?? '';
			for (const line of lines) {
				const trimmed = line.trim();
				if (!trimmed.startsWith('data:')) { continue; }
				const payload = trimmed.slice(5).trim();
				if (payload === '[DONE]') { break; }
				try {
					const j = JSON.parse(payload);
					const delta = j.choices?.[0]?.delta?.content;
					if (delta) { onChunk({ text: delta as string }); }
					if (j.usage) {
						inputTokens = j.usage.prompt_tokens ?? inputTokens;
						outputTokens = j.usage.completion_tokens ?? outputTokens;
					}
				} catch { /* skip */ }
			}
		}
		try {
			const { recordCall } = await import('./costMeter.js');
			await recordCall(inputTokens, outputTokens);
		} catch { /* skip */ }
	}
}

// ─── Ollama (local LLM) ────────────────────────────────────────────

class OllamaProvider implements IAssistantProvider {
	constructor(private baseUrl: string, private model: string) { }
	async available(): Promise<boolean> {
		try {
			const r = await fetch(this.baseUrl + '/api/tags', { method: 'GET' });
			return r.ok;
		} catch { return false; }
	}

	async stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void> {
		const system = await buildSystem(pass, ctx);
		const userMsg = buildUserMessage(ctx);
		const url = this.baseUrl.replace(/\/$/, '') + '/api/chat';
		const res = await fetch(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				model: this.model,
				stream: true,
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: userMsg },
				],
			}),
		});
		if (!res.ok || !res.body) {
			const errText = await res.text().catch(() => String(res.status));
			throw new Error(`Ollama ${res.status}: ${errText.substring(0, 300)}`);
		}
		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let buf = '';
		while (true) {
			const { value, done } = await reader.read();
			if (done) { break; }
			buf += decoder.decode(value, { stream: true });
			// Ollama emits NDJSON: one JSON object per line.
			const lines = buf.split('\n');
			buf = lines.pop() ?? '';
			for (const line of lines) {
				const t = line.trim();
				if (!t) { continue; }
				try {
					const j = JSON.parse(t);
					if (j.message?.content) { onChunk({ text: j.message.content as string }); }
					if (j.done) { return; }
				} catch { /* skip */ }
			}
		}
		// Local provider — no cost meter call.
	}
}

// ─── Shared prompt builders ────────────────────────────────────────

async function buildSystem(pass: EditorialPass, ctx: AiContext): Promise<string> {
	let system = ctx.systemOverride && ctx.systemOverride.trim().length > 0
		? ctx.systemOverride
		: passSystemPrompt(pass);
	try {
		const { genreStanza, toneStanza } = await import('./aiPresets.js');
		const g = genreStanza();
		const t = isDraftingPass(pass) ? toneStanza() : '';
		if (g) {
			system += '\n\n' + (isDraftingPass(pass)
				? g
				: `Genre context for comparison only; do not normalize deliberate exceptions:\n${g}`);
		}
		if (t) { system += '\n\n' + t; }
	} catch { /* skip */ }
	try {
		const { readBanned, bannedPromptStanza } = await import('../state/BannedPhrases.js');
		system += bannedPromptStanza(await readBanned());
	} catch { /* skip */ }
	if (ctx.storyArgument) {
		try {
			const { storyArgumentStanza } = await import('./storyArgument.js');
			const s = storyArgumentStanza(ctx.storyArgument);
			if (s) { system += '\n\n' + s; }
		} catch { /* skip */ }
	}
	return system;
}

function buildUserMessage(ctx: AiContext): string {
	const parts: string[] = [];
	if (ctx.projectTitle) { parts.push(`Project: ${ctx.projectTitle}`); }
	if (ctx.sceneTitle) { parts.push(`Scene: ${ctx.sceneTitle}`); }
	if (ctx.codexSummary) { parts.push(`Codex context:\n${ctx.codexSummary}`); }
	if (ctx.authorContext) { parts.push(`Author-provided revision context:\n${ctx.authorContext}`); }
	if (ctx.userInstruction) { parts.push(`Instruction: ${ctx.userInstruction}`); }
	parts.push(`Prose:\n${ctx.prose}`);
	return parts.join('\n\n');
}

// ─── Routing + factory ─────────────────────────────────────────────

export type ProviderId = 'anthropic' | 'openai' | 'ollama' | 'local';

export interface ProviderConfig {
	id: ProviderId;
	model?: string;
	apiKey?: string;
	baseUrl?: string;
}

function readProviderConfig(): ProviderConfig {
	// Single-provider config. The legacy heavy/light blobs and the legacy
	// Anthropic-only key are read as fall-back so existing users don't lose
	// their setup on upgrade.
	const tryRead = (key: string, secret: string): ProviderConfig | null => {
		try {
			const raw = localStorage.getItem(key);
			if (!raw) { return null; }
			const parsed = JSON.parse(raw) as ProviderConfig;
			if (!parsed?.id) { return null; }
			if (!parsed.apiKey) {
				const k = getCachedSecret(secret);
				if (k) { parsed.apiKey = k; }
			}
			return parsed;
		} catch { return null; }
	};
	const primary = tryRead('inkwell.aiProvider', SECRET_KEYS.aiApiKey);
	if (primary) { return primary; }
	const heavy = tryRead('inkwell.aiProvider.heavy', SECRET_KEYS.heavyApiKey);
	if (heavy) { return heavy; }
	const light = tryRead('inkwell.aiProvider.light', SECRET_KEYS.lightApiKey);
	if (light) { return light; }
	const legacy = getCachedSecret(SECRET_KEYS.anthropicLegacy);
	if (legacy && legacy.startsWith('sk-')) { return { id: 'anthropic', apiKey: legacy }; }
	return { id: 'local' };
}

function buildProvider(cfg: ProviderConfig): IAssistantProvider {
	if (cfg.id === 'anthropic' && cfg.apiKey) {
		return new AnthropicProvider(cfg.apiKey);
	}
	if (cfg.id === 'openai' && cfg.apiKey) {
		return new OpenAIProvider(cfg.apiKey, cfg.model || 'gpt-4o-mini');
	}
	if (cfg.id === 'ollama') {
		return new OllamaProvider(cfg.baseUrl || 'http://localhost:11434', cfg.model || 'llama3.1:8b');
	}
	return new LocalEchoProvider();
}

// Importing at the top would create a circular module dependency at load time
// (aiProviders.ts imports the types from this file). The functions inside
// aiProviders.ts are however safe to call once both modules are evaluated, so
// we expose a setter the consumer can wire after both files load.
let v2Bridge: {
	build: (cfg: { id: string; model?: string; apiKey?: string; baseUrl?: string }) => IAssistantProvider;
	preset: (id: string) => { isLocal: boolean; kind: string } | undefined;
} | null = null;
export function registerProviderV2Bridge(b: typeof v2Bridge): void { v2Bridge = b; }

export function getAssistantProvider(_pass?: EditorialPass): IAssistantProvider {
	// Single-provider model: the same config is used for every pass. The
	// previous heavy/light split was overengineered for a single-author tool.
	const cfg = readProviderConfig();
	if (v2Bridge) {
		try {
			const v2 = v2Bridge.build(cfg);
			const preset = v2Bridge.preset(cfg.id);
			if (preset && !preset.isLocal && preset.kind !== 'local') {
				return new CappedProvider(v2, new LocalEchoProvider());
			}
			return v2;
		} catch { /* fall through */ }
	}
	const provider = buildProvider(cfg);
	if (cfg.id === 'anthropic' || cfg.id === 'openai') {
		return new CappedProvider(provider, new LocalEchoProvider());
	}
	return provider;
}

/**
 * Wraps a paid provider with a monthly-cap guard. When the user has set a
 * monthly cap and this month's spend has hit it, calls fall through to the
 * LocalEchoProvider until the next billing month.
 */
class CappedProvider implements IAssistantProvider {
	constructor(private real: IAssistantProvider, private fallback: IAssistantProvider) { }
	async available(): Promise<boolean> { return this.real.available(); }
	async stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void> {
		try {
			const { shouldFallback } = await import('./costMeter.js');
			if (await shouldFallback()) {
				onChunk({ text: '_(Monthly AI cap reached — using local fallback. Raise the cap in Settings to continue.)_\n\n' });
				return this.fallback.stream(pass, ctx, onChunk);
			}
		} catch { /* skip */ }
		return this.real.stream(pass, ctx, onChunk);
	}
}

// Now that the routed factory exists, refactor AnthropicProvider's stream() so
// the genre/tone/banned/story-argument stanzas come from the shared builder.
// (The original duplicate block remains but is harmless — we re-export the
// same `passSystemPrompt` used by `buildSystem`.)
