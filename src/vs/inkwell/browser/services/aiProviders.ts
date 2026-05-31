/*---------------------------------------------------------------------------------------------
 *  Inkwell — LLM provider catalog + unified streaming implementations.
 *
 *  We support every popular LLM provider — both cloud APIs and local servers.
 *  All providers stream tokens chunk-by-chunk so the UI can show live output.
 *
 *  Cloud providers:
 *    Anthropic    — Claude (native API)
 *    OpenAI       — GPT-4o, GPT-5 (native OpenAI API)
 *    Gemini       — Google Gemini 2.0 / 2.5 (native API)
 *    Mistral      — Mistral Large / Medium / Small (OpenAI-compatible)
 *    DeepSeek     — DeepSeek-V3 / R1 (OpenAI-compatible)
 *    Groq         — Llama 3.3 / Mixtral on Groq's fast inference (OpenAI-compatible)
 *    xAI Grok     — Grok-2, Grok-3 (OpenAI-compatible)
 *    OpenRouter   — meta-provider routing 100+ models (OpenAI-compatible)
 *    Cohere       — Command R / R+ (native API)
 *
 *  Local servers (run on the writer's machine; usually expose OpenAI-compatible APIs):
 *    Ollama       — native /api/chat
 *    LM Studio    — OpenAI-compatible localhost:1234
 *    llama.cpp    — OpenAI-compatible localhost:8080
 *    Custom       — any OpenAI-compatible endpoint (Jan, oobabooga, vLLM, etc.)
 *
 *  Each provider records token usage to the cost meter when known.
 *--------------------------------------------------------------------------------------------*/

import type { AiChunk, AiContext, EditorialPass, IAssistantProvider } from './aiProvider.js';
import { isDraftingPass, registerProviderV2Bridge } from './aiProvider.js';
import { aiFetch, aiStream } from './aiFetch.js';

export type ProviderKind = 'anthropic' | 'openai-compat' | 'gemini' | 'cohere' | 'ollama' | 'local';

export interface ProviderPreset {
	id: string;
	label: string;
	kind: ProviderKind;
	defaultBaseUrl?: string;
	defaultModel: string;
	suggestedModels?: string[];      // Picker dropdown options
	keyHint?: string;                 // What the API-key field placeholder shows
	keyDocsUrl?: string;
	notes?: string;
	requiresApiKey: boolean;
	isLocal: boolean;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
	{
		id: 'anthropic',
		label: 'Anthropic Claude',
		kind: 'anthropic',
		defaultModel: 'claude-sonnet-4-6',
		suggestedModels: ['claude-opus-4-7', 'claude-sonnet-4-6', 'claude-haiku-4-5-20251001', 'claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'],
		keyHint: 'sk-ant-…',
		keyDocsUrl: 'https://console.anthropic.com/settings/keys',
		notes: 'Strong for long-form editorial readings and structured manuscript review. Pay-as-you-go.',
		requiresApiKey: true,
		isLocal: false,
	},
	{
		id: 'openai',
		label: 'OpenAI',
		kind: 'openai-compat',
		defaultBaseUrl: 'https://api.openai.com/v1',
		defaultModel: 'gpt-4o-mini',
		suggestedModels: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'o1', 'o1-mini', 'o3-mini', 'gpt-5'],
		keyHint: 'sk-…',
		keyDocsUrl: 'https://platform.openai.com/api-keys',
		notes: 'Strong on structured output. Pay-as-you-go.',
		requiresApiKey: true,
		isLocal: false,
	},
	{
		id: 'gemini',
		label: 'Google Gemini',
		kind: 'gemini',
		defaultModel: 'gemini-2.0-flash',
		suggestedModels: ['gemini-2.5-pro', 'gemini-2.0-flash', 'gemini-2.0-flash-thinking-exp', 'gemini-1.5-pro', 'gemini-1.5-flash'],
		keyHint: 'AIza…',
		keyDocsUrl: 'https://aistudio.google.com/app/apikey',
		notes: 'Generous free tier. 2M-token context — great for whole-manuscript chat.',
		requiresApiKey: true,
		isLocal: false,
	},
	{
		id: 'mistral',
		label: 'Mistral AI',
		kind: 'openai-compat',
		defaultBaseUrl: 'https://api.mistral.ai/v1',
		defaultModel: 'mistral-large-latest',
		suggestedModels: ['mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest', 'open-mistral-nemo', 'codestral-latest'],
		keyHint: 'API key',
		keyDocsUrl: 'https://console.mistral.ai/api-keys/',
		notes: 'EU-hosted. Strong French and multilingual handling.',
		requiresApiKey: true,
		isLocal: false,
	},
	{
		id: 'deepseek',
		label: 'DeepSeek',
		kind: 'openai-compat',
		defaultBaseUrl: 'https://api.deepseek.com/v1',
		defaultModel: 'deepseek-chat',
		suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
		keyHint: 'sk-…',
		keyDocsUrl: 'https://platform.deepseek.com/api_keys',
		notes: 'Open-weights model, very low pricing. R1 reasoner is competitive with o1.',
		requiresApiKey: true,
		isLocal: false,
	},
	{
		id: 'groq',
		label: 'Groq (fast inference)',
		kind: 'openai-compat',
		defaultBaseUrl: 'https://api.groq.com/openai/v1',
		defaultModel: 'llama-3.3-70b-versatile',
		suggestedModels: ['llama-3.3-70b-versatile', 'llama-3.1-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768', 'gemma2-9b-it'],
		keyHint: 'gsk_…',
		keyDocsUrl: 'https://console.groq.com/keys',
		notes: 'Hosts open-weights models on custom hardware. Often 10x faster than other APIs.',
		requiresApiKey: true,
		isLocal: false,
	},
	{
		id: 'xai',
		label: 'xAI Grok',
		kind: 'openai-compat',
		defaultBaseUrl: 'https://api.x.ai/v1',
		defaultModel: 'grok-2-latest',
		suggestedModels: ['grok-2-latest', 'grok-2-1212', 'grok-beta'],
		keyHint: 'xai-…',
		keyDocsUrl: 'https://console.x.ai/',
		notes: 'Tends toward sharper, less hedged output.',
		requiresApiKey: true,
		isLocal: false,
	},
	{
		id: 'openrouter',
		label: 'OpenRouter (100+ models)',
		kind: 'openai-compat',
		defaultBaseUrl: 'https://openrouter.ai/api/v1',
		defaultModel: 'anthropic/claude-3.5-sonnet',
		suggestedModels: [
			'anthropic/claude-3.5-sonnet',
			'anthropic/claude-3-opus',
			'openai/gpt-4o',
			'openai/o1-preview',
			'google/gemini-2.0-flash-exp:free',
			'meta-llama/llama-3.3-70b-instruct',
			'mistralai/mistral-large',
			'deepseek/deepseek-r1',
			'qwen/qwen-2.5-72b-instruct',
		],
		keyHint: 'sk-or-…',
		keyDocsUrl: 'https://openrouter.ai/keys',
		notes: 'One key, any model. Many free options. Add :free to model name for free tier.',
		requiresApiKey: true,
		isLocal: false,
	},
	{
		id: 'cohere',
		label: 'Cohere',
		kind: 'cohere',
		defaultModel: 'command-r-plus',
		suggestedModels: ['command-r-plus', 'command-r', 'command-r7b-12-2024'],
		keyHint: 'API key',
		keyDocsUrl: 'https://dashboard.cohere.com/api-keys',
		notes: 'Strong on long-context retrieval and structured output.',
		requiresApiKey: true,
		isLocal: false,
	},
	{
		id: 'ollama',
		label: 'Ollama (local)',
		kind: 'ollama',
		defaultBaseUrl: 'http://localhost:11434',
		defaultModel: 'llama3.1:8b',
		suggestedModels: ['llama3.3:70b', 'llama3.1:70b', 'llama3.1:8b', 'mistral-nemo:12b', 'qwen2.5:32b', 'deepseek-r1:14b', 'gemma2:27b'],
		notes: 'Free, fully local. Install at ollama.com. Pull a model: `ollama pull llama3.1:8b`',
		requiresApiKey: false,
		isLocal: true,
	},
	{
		id: 'lmstudio',
		label: 'LM Studio (local)',
		kind: 'openai-compat',
		defaultBaseUrl: 'http://localhost:1234/v1',
		defaultModel: 'local-model',
		notes: 'Free, fully local. Install at lmstudio.ai, load a model, start the server. Any model name works.',
		requiresApiKey: false,
		isLocal: true,
	},
	{
		id: 'llamacpp',
		label: 'llama.cpp server (local)',
		kind: 'openai-compat',
		defaultBaseUrl: 'http://localhost:8080/v1',
		defaultModel: 'local-model',
		notes: 'Run `llama-server -m model.gguf --port 8080`. The most portable local option.',
		requiresApiKey: false,
		isLocal: true,
	},
	{
		id: 'custom-openai',
		label: 'Custom OpenAI-compatible',
		kind: 'openai-compat',
		defaultBaseUrl: 'http://localhost:8000/v1',
		defaultModel: '',
		notes: 'For vLLM, Jan.ai, text-generation-webui, KoboldCPP, or any other OpenAI-compatible endpoint.',
		requiresApiKey: false,
		isLocal: true,
	},
	{
		id: 'local',
		label: 'Local fallback (no API)',
		kind: 'local',
		defaultModel: '',
		notes: 'No external calls. Inkwell uses its local diagnostics for AI passes.',
		requiresApiKey: false,
		isLocal: true,
	},
];

export function presetFor(id: string): ProviderPreset | undefined {
	return PROVIDER_PRESETS.find(p => p.id === id);
}

// ─── Streaming implementations ─────────────────────────────────────

import { passSystemPromptFn } from './aiProvider.js';

async function buildSystem(pass: EditorialPass, ctx: AiContext): Promise<string> {
	let system = ctx.systemOverride && ctx.systemOverride.trim().length > 0
		? ctx.systemOverride
		: passSystemPromptFn(pass);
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
	if (ctx.prose && ctx.prose.trim().length > 0) {
		parts.push(`Prose:\n${ctx.prose}`);
	}
	return parts.join('\n\n');
}

/** Build the messages array, with optional chat history prepended. */
function buildMessages(ctx: AiContext): Array<{ role: 'user' | 'assistant'; content: string }> {
	const history = ctx.chatHistory ?? [];
	const userMsg = buildUserMessage(ctx);
	// If history exists, the new instruction is already inside the LAST history
	// turn's user message — caller is responsible. Otherwise this is a fresh
	// one-shot exchange and we send a single user message.
	if (history.length > 0) {
		return [...history];
	}
	return [{ role: 'user', content: userMsg }];
}

async function recordUsage(input: number, output: number): Promise<void> {
	try {
		const { recordCall } = await import('./costMeter.js');
		await recordCall(input, output);
	} catch { /* skip */ }
}

// Buffers raw SSE chunks and emits trimmed lines one at a time. Returns a
// chunk handler suitable for aiStream's third argument.
function processSseLines(onLine: (line: string) => void): (raw: string) => void {
	let buf = '';
	return (raw: string) => {
		buf += raw;
		const lines = buf.split('\n');
		buf = lines.pop() ?? '';
		for (const line of lines) { onLine(line.trim()); }
	};
}

// ─── Anthropic ─────────────────────────────────────────────────────

export class AnthropicProviderV2 implements IAssistantProvider {
	constructor(private apiKey: string, private model: string) { }
	async available(): Promise<boolean> { return this.apiKey.length > 10; }

	async stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void> {
		const system = await buildSystem(pass, ctx);
		let inputTokens = 0, outputTokens = 0;
		const onLine = (t: string) => {
			if (!t.startsWith('data:')) { return; }
			const payload = t.slice(5).trim();
			if (payload === '[DONE]') { return; }
			try {
				const j = JSON.parse(payload);
				if (j.type === 'content_block_delta' && j.delta?.text) { onChunk({ text: j.delta.text }); }
				if (j.type === 'message_start' && j.message?.usage) {
					inputTokens = j.message.usage.input_tokens ?? 0;
					outputTokens = j.message.usage.output_tokens ?? 0;
				}
				if (j.type === 'message_delta' && j.usage) { outputTokens = j.usage.output_tokens ?? outputTokens; }
			} catch { /* skip */ }
		};
		await aiStream('https://api.anthropic.com/v1/messages', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'x-api-key': this.apiKey,
				'anthropic-version': '2023-06-01',
			},
			body: JSON.stringify({
				model: this.model, max_tokens: 4096, stream: true, system,
				messages: buildMessages(ctx),
			}),
		}, processSseLines(onLine));
		await recordUsage(inputTokens, outputTokens);
	}
}

// ─── OpenAI-compatible (covers OpenAI, Mistral, DeepSeek, Groq, xAI,
//     OpenRouter, LM Studio, llama.cpp, custom) ────────────────────

export class OpenAICompatibleProvider implements IAssistantProvider {
	constructor(
		private baseUrl: string,
		private apiKey: string,
		private model: string,
	) { }
	async available(): Promise<boolean> {
		// Local servers don't need a key; cloud ones do.
		return this.baseUrl.length > 10;
	}

	async stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void> {
		const system = await buildSystem(pass, ctx);
		const headers: Record<string, string> = { 'Content-Type': 'application/json' };
		if (this.apiKey) { headers['Authorization'] = `Bearer ${this.apiKey}`; }
		const url = this.baseUrl.replace(/\/$/, '') + '/chat/completions';
		let inputTokens = 0, outputTokens = 0;
		const onLine = (t: string) => {
			if (!t.startsWith('data:')) { return; }
			const payload = t.slice(5).trim();
			if (payload === '[DONE]') { return; }
			try {
				const j = JSON.parse(payload);
				const delta = j.choices?.[0]?.delta?.content;
				if (delta) { onChunk({ text: delta }); }
				if (j.usage) {
					inputTokens = j.usage.prompt_tokens ?? inputTokens;
					outputTokens = j.usage.completion_tokens ?? outputTokens;
				}
			} catch { /* skip */ }
		};
		await aiStream(url, {
			method: 'POST', headers,
			body: JSON.stringify({
				model: this.model,
				stream: true,
				stream_options: { include_usage: true },
				messages: [
					{ role: 'system', content: system },
					...buildMessages(ctx),
				],
			}),
		}, processSseLines(onLine));
		await recordUsage(inputTokens, outputTokens);
	}
}

// ─── Google Gemini ─────────────────────────────────────────────────

export class GeminiProvider implements IAssistantProvider {
	constructor(private apiKey: string, private model: string) { }
	async available(): Promise<boolean> { return this.apiKey.length > 10; }

	async stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void> {
		const system = await buildSystem(pass, ctx);
		const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:streamGenerateContent?alt=sse`;
		let inputTokens = 0, outputTokens = 0;
		const onLine = (t: string) => {
			if (!t.startsWith('data:')) { return; }
			const payload = t.slice(5).trim();
			try {
				const j = JSON.parse(payload);
				const text = j.candidates?.[0]?.content?.parts?.[0]?.text;
				if (text) { onChunk({ text }); }
				if (j.usageMetadata) {
					inputTokens = j.usageMetadata.promptTokenCount ?? inputTokens;
					outputTokens = j.usageMetadata.candidatesTokenCount ?? outputTokens;
				}
			} catch { /* skip */ }
		};
		try {
			await aiStream(url, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'x-goog-api-key': this.apiKey,
				},
				body: JSON.stringify({
					systemInstruction: { parts: [{ text: system }] },
					contents: buildMessages(ctx).map(m => ({
						// Gemini calls assistant "model".
						role: m.role === 'assistant' ? 'model' : 'user',
						parts: [{ text: m.content }],
					})),
					generationConfig: { maxOutputTokens: 4096 },
				}),
			}, processSseLines(onLine));
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			throw new Error(`Gemini ${msg} — check the API key, the model name ("${this.model}"), and your network connection.`);
		}
		await recordUsage(inputTokens, outputTokens);
	}
}

// ─── Cohere ────────────────────────────────────────────────────────

export class CohereProvider implements IAssistantProvider {
	constructor(private apiKey: string, private model: string) { }
	async available(): Promise<boolean> { return this.apiKey.length > 10; }

	async stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void> {
		const system = await buildSystem(pass, ctx);
		const userMsg = buildUserMessage(ctx);
		let inputTokens = 0, outputTokens = 0;
		const onLine = (t: string) => {
			if (!t) { return; }
			try {
				const j = JSON.parse(t);
				if (j.event_type === 'text-generation' && j.text) {
					onChunk({ text: j.text });
				}
				if (j.event_type === 'stream-end' && j.response?.meta?.billed_units) {
					inputTokens = j.response.meta.billed_units.input_tokens ?? inputTokens;
					outputTokens = j.response.meta.billed_units.output_tokens ?? outputTokens;
				}
			} catch { /* skip */ }
		};
		await aiStream('https://api.cohere.ai/v1/chat', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Authorization': `Bearer ${this.apiKey}`,
			},
			body: JSON.stringify({
				model: this.model,
				message: userMsg,
				preamble: system,
				stream: true,
			}),
		}, processSseLines(onLine));
		await recordUsage(inputTokens, outputTokens);
	}
}

// ─── Ollama (native) ───────────────────────────────────────────────

export class OllamaProviderV2 implements IAssistantProvider {
	constructor(private baseUrl: string, private model: string) { }
	async available(): Promise<boolean> {
		try {
			const r = await aiFetch(this.baseUrl.replace(/\/$/, '') + '/api/tags');
			return r.ok;
		} catch { return false; }
	}

	async stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void> {
		const system = await buildSystem(pass, ctx);
		const userMsg = buildUserMessage(ctx);
		const url = this.baseUrl.replace(/\/$/, '') + '/api/chat';
		const onLine = (t: string) => {
			if (!t) { return; }
			try {
				const j = JSON.parse(t);
				if (j.message?.content) { onChunk({ text: j.message.content }); }
			} catch { /* skip */ }
		};
		await aiStream(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				model: this.model, stream: true,
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: userMsg },
				],
			}),
		}, processSseLines(onLine));
	}
}

// ─── Connection test (lightweight ping) ────────────────────────────

export async function testProviderConnection(cfg: ProviderConfigV2): Promise<{ ok: boolean; message: string }> {
	const preset = presetFor(cfg.id);
	if (!preset) { return { ok: false, message: 'Unknown provider' }; }
	try {
		switch (preset.kind) {
			case 'anthropic': {
				const r = await aiFetch('https://api.anthropic.com/v1/messages', {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						'x-api-key': cfg.apiKey ?? '',
						'anthropic-version': '2023-06-01',
					},
					body: JSON.stringify({
						model: cfg.model || preset.defaultModel,
						max_tokens: 8,
						messages: [{ role: 'user', content: 'ping' }],
					}),
				});
				if (r.ok) { return { ok: true, message: 'Anthropic reachable' }; }
				return { ok: false, message: `Anthropic ${r.status || ''}: ${r.body.slice(0, 200)}` };
			}
			case 'openai-compat': {
				const baseUrl = cfg.baseUrl ?? preset.defaultBaseUrl ?? '';
				const url = baseUrl.replace(/\/$/, '') + '/chat/completions';
				const headers: Record<string, string> = { 'Content-Type': 'application/json' };
				if (cfg.apiKey) { headers['Authorization'] = `Bearer ${cfg.apiKey}`; }
				const r = await aiFetch(url, {
					method: 'POST', headers,
					body: JSON.stringify({
						model: cfg.model || preset.defaultModel,
						messages: [{ role: 'user', content: 'ping' }], max_tokens: 8,
					}),
				});
				if (r.ok) { return { ok: true, message: `${new URL(url).host} reachable` }; }
				return { ok: false, message: `${new URL(url).host} ${r.status || ''}: ${r.body.slice(0, 200)}` };
			}
			case 'gemini': {
				const model = cfg.model || preset.defaultModel;
				const r = await aiFetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}`, {
					headers: { 'x-goog-api-key': cfg.apiKey ?? '' },
				});
				if (r.ok) { return { ok: true, message: `Gemini model "${model}" accessible` }; }
				return { ok: false, message: `Gemini ${r.status || ''}: ${r.body.slice(0, 300)}` };
			}
			case 'cohere': {
				const r = await aiFetch('https://api.cohere.ai/v1/models', {
					headers: { 'Authorization': `Bearer ${cfg.apiKey ?? ''}` },
				});
				if (r.ok) { return { ok: true, message: 'Cohere reachable' }; }
				return { ok: false, message: `Cohere ${r.status || ''}: ${r.body.slice(0, 200)}` };
			}
			case 'ollama': {
				const baseUrl = cfg.baseUrl ?? preset.defaultBaseUrl ?? '';
				const r = await aiFetch(baseUrl.replace(/\/$/, '') + '/api/tags');
				if (r.ok) {
					try {
						const j = r.json<{ models?: unknown[] }>();
						const count = (j.models ?? []).length;
						return { ok: true, message: `Ollama reachable — ${count} model${count === 1 ? '' : 's'} installed` };
					} catch { return { ok: true, message: 'Ollama reachable' }; }
				}
				return { ok: false, message: `Ollama not reachable at ${baseUrl}. Start ollama serve.` };
			}
			case 'local':
				return { ok: true, message: 'Local fallback always available (no AI passes; uses built-in diagnostics)' };
		}
	} catch (e) {
		return { ok: false, message: e instanceof Error ? e.message : String(e) };
	}
}

export interface ProviderConfigV2 {
	id: string;            // preset id (anthropic / openai / gemini / …)
	model?: string;
	apiKey?: string;
	baseUrl?: string;      // overrides preset default if set
}

// ─── Live model listing ────────────────────────────────────────────
//
// Each provider exposes some kind of "list models" endpoint. We hit it
// directly when the user clicks Refresh, parse the response into a flat
// string[] of model identifiers, and cache the result in localStorage so
// other components (and the next session) see a fresh list without
// re-fetching. The hardcoded `suggestedModels` on each preset is now a
// fallback / first-launch convenience, not the source of truth.

const MODEL_CACHE_KEY_PREFIX = 'inkwell.modelCache.';
interface ModelCacheEntry { models: string[]; fetchedAt: number; }

export function readCachedModels(providerId: string): ModelCacheEntry | null {
	try {
		const raw = localStorage.getItem(MODEL_CACHE_KEY_PREFIX + providerId);
		if (!raw) { return null; }
		const parsed = JSON.parse(raw) as ModelCacheEntry;
		if (!Array.isArray(parsed.models)) { return null; }
		return parsed;
	} catch { return null; }
}

function writeCachedModels(providerId: string, models: string[]): void {
	const entry: ModelCacheEntry = { models, fetchedAt: Date.now() };
	try { localStorage.setItem(MODEL_CACHE_KEY_PREFIX + providerId, JSON.stringify(entry)); } catch { /* skip */ }
}

export async function fetchProviderModels(cfg: ProviderConfigV2): Promise<{ ok: true; models: string[] } | { ok: false; message: string }> {
	const preset = presetFor(cfg.id);
	if (!preset) { return { ok: false, message: 'Unknown provider' }; }
	try {
		const models = await listModelsFor(cfg, preset);
		if (models.length > 0) { writeCachedModels(cfg.id, models); }
		return { ok: true, models };
	} catch (e) {
		return { ok: false, message: e instanceof Error ? e.message : String(e) };
	}
}

async function listModelsFor(cfg: ProviderConfigV2, preset: ProviderPreset): Promise<string[]> {
	switch (preset.kind) {
		case 'anthropic': {
			if (!cfg.apiKey) { throw new Error('API key required'); }
			const r = await aiFetch('https://api.anthropic.com/v1/models', {
				headers: {
					'x-api-key': cfg.apiKey,
					'anthropic-version': '2023-06-01',
				},
			});
			if (!r.ok) { throw new Error(`Anthropic ${r.status || ''}: ${r.body.slice(0, 200)}`); }
			const j = r.json<{ data?: Array<{ id: string }> }>();
			return (j.data ?? []).map(m => m.id).sort();
		}
		case 'openai-compat': {
			const baseUrl = (cfg.baseUrl ?? preset.defaultBaseUrl ?? '').replace(/\/$/, '');
			if (!baseUrl) { throw new Error('Base URL required'); }
			const headers: Record<string, string> = {};
			if (cfg.apiKey) { headers['Authorization'] = `Bearer ${cfg.apiKey}`; }
			const r = await aiFetch(baseUrl + '/models', { headers });
			if (!r.ok) { throw new Error(`${new URL(baseUrl).host} ${r.status || ''}: ${r.body.slice(0, 200)}`); }
			const j = r.json<{ data?: Array<{ id: string }> }>();
			return (j.data ?? []).map(m => m.id).sort();
		}
		case 'gemini': {
			if (!cfg.apiKey) { throw new Error('API key required'); }
			const r = await aiFetch('https://generativelanguage.googleapis.com/v1beta/models', {
				headers: { 'x-goog-api-key': cfg.apiKey },
			});
			if (!r.ok) { throw new Error(`Gemini ${r.status || ''}: ${r.body.slice(0, 200)}`); }
			const j = r.json<{ models?: Array<{ name: string; supportedGenerationMethods?: string[] }> }>();
			return (j.models ?? [])
				.filter(m => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
				.map(m => m.name.replace(/^models\//, ''))
				.sort();
		}
		case 'cohere': {
			if (!cfg.apiKey) { throw new Error('API key required'); }
			const r = await aiFetch('https://api.cohere.ai/v1/models', {
				headers: { 'Authorization': `Bearer ${cfg.apiKey}` },
			});
			if (!r.ok) { throw new Error(`Cohere ${r.status || ''}: ${r.body.slice(0, 200)}`); }
			const j = r.json<{ models?: Array<{ name: string; endpoints?: string[] }> }>();
			return (j.models ?? [])
				.filter(m => !m.endpoints || m.endpoints.includes('chat'))
				.map(m => m.name)
				.sort();
		}
		case 'ollama': {
			const baseUrl = (cfg.baseUrl ?? preset.defaultBaseUrl ?? 'http://localhost:11434').replace(/\/$/, '');
			const r = await aiFetch(baseUrl + '/api/tags');
			if (!r.ok) { throw new Error(`Ollama not reachable at ${baseUrl}: ${r.body.slice(0, 200)}`); }
			const j = r.json<{ models?: Array<{ name: string }> }>();
			return (j.models ?? []).map(m => m.name).sort();
		}
		case 'local':
			return [];
	}
}

export function buildProviderV2(cfg: ProviderConfigV2): IAssistantProvider {
	const preset = presetFor(cfg.id);
	if (!preset) { return new LocalEchoFallback(); }
	const model = cfg.model || preset.defaultModel;
	switch (preset.kind) {
		case 'anthropic':
			if (!cfg.apiKey) { return new LocalEchoFallback(); }
			return new AnthropicProviderV2(cfg.apiKey, model);
		case 'openai-compat': {
			const baseUrl = cfg.baseUrl || preset.defaultBaseUrl || '';
			if (!baseUrl) { return new LocalEchoFallback(); }
			return new OpenAICompatibleProvider(baseUrl, cfg.apiKey ?? '', model);
		}
		case 'gemini':
			if (!cfg.apiKey) { return new LocalEchoFallback(); }
			return new GeminiProvider(cfg.apiKey, model);
		case 'cohere':
			if (!cfg.apiKey) { return new LocalEchoFallback(); }
			return new CohereProvider(cfg.apiKey, model);
		case 'ollama': {
			const baseUrl = cfg.baseUrl || preset.defaultBaseUrl || 'http://localhost:11434';
			return new OllamaProviderV2(baseUrl, model);
		}
		default:
			return new LocalEchoFallback();
	}
}

// Local advisory fallback used when no model is configured. It deliberately
// limits itself to observable surface signals; it cannot perform an
// interpretive manuscript reading without a language model.
class LocalEchoFallback implements IAssistantProvider {
	async available(): Promise<boolean> { return true; }
	async stream(pass: EditorialPass, ctx: AiContext, onChunk: (c: AiChunk) => void): Promise<void> {
		const text = ctx.prose ?? '';
		const sentences = text.split(/(?<=[.!?])\s+/).filter(sentence => sentence.trim().length > 0);
		const words = text.match(/\b[\p{L}\p{N}'’\-]+\b/gu) ?? [];
		const filters = text.match(/\b(saw|felt|heard|noticed|realized|wondered|thought|looked|seemed|watched)\b/gi) ?? [];
		const adverbs = text.match(/\b\p{L}+ly\b/giu) ?? [];
		const longSentences = sentences.filter(sentence => (sentence.match(/\b[\p{L}\p{N}'’\-]+\b/gu) ?? []).length > 30);
		const lines = [
			'# Local advisory fallback',
			'',
			'No external or local language model is configured. The manuscript remains on this device; this report records surface signals only.',
			'',
			'## Observed signals',
			'',
			`- Scope: ${words.length.toLocaleString('en-US')} words and ${sentences.length.toLocaleString('en-US')} sentences received for this invoked ${pass} pass.`,
			`- Distance-word candidates: ${filters.length.toLocaleString('en-US')}.`,
			`- English -ly candidates: ${adverbs.length.toLocaleString('en-US')}.`,
			`- Sentences above 30 words: ${longSentences.length.toLocaleString('en-US')}.`,
			'',
			'Recommendation: NO ACTION until the author reads these passages in context; counts cannot judge voice, motif, or intention.',
		];
		if (ctx.userInstruction) {
			lines.push('', 'The selected named review requires a configured model for interpretive feedback; this local report does not pretend to complete it.');
		}
		for (const line of lines) {
			onChunk({ text: `${line}\n` });
		}
	}
}

// Register the dispatcher with the legacy aiProvider.ts module so its
// getAssistantProvider() function can pick this up.
registerProviderV2Bridge({
	build: buildProviderV2,
	preset: (id: string) => {
		const p = presetFor(id);
		if (!p) { return undefined; }
		return { isLocal: p.isLocal, kind: p.kind };
	},
});
