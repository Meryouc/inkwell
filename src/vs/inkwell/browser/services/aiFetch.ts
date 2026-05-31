/*---------------------------------------------------------------------------------------------
 *  Inkwell — main-process proxy for AI provider calls.
 *
 *  Renderer origins (vscode-file://, file://) trip CORS on most AI providers,
 *  especially when custom auth headers are involved (Gemini's x-goog-api-key
 *  triggers a preflight that often fails). Routing the fetch through the
 *  main process bypasses CORS entirely — Node's fetch doesn't enforce it.
 *
 *  Two entry points:
 *    aiFetch  — non-streaming, one-shot request/response (model listing,
 *               connection tests, non-streaming completions)
 *    aiStream — streaming, chunks delivered via callback (chat / pass
 *               streaming over SSE)
 *
 *  Both return Web-platform-shaped data so call-sites that previously used
 *  `fetch()` can swap with minimal changes.
 *--------------------------------------------------------------------------------------------*/

interface NativeBridge {
	ipc: {
		invoke(channel: string, ...args: unknown[]): Promise<unknown>;
		on(channel: string, handler: (payload: unknown) => void): () => void;
	};
}

function native(): NativeBridge | null {
	const w = window as unknown as { inkwellNative?: NativeBridge };
	return w.inkwellNative ?? null;
}

export interface AiFetchResult {
	ok: boolean;
	status: number;
	body: string;
	json<T = unknown>(): T;
}

/**
 * Non-streaming proxied fetch. Returns a result shaped like a tiny Response
 * substitute. On main-process error (host not allow-listed, network failure)
 * `ok` is false and `body` carries the error message.
 */
export async function aiFetch(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<AiFetchResult> {
	const bridge = native();
	if (!bridge) {
		// Fallback: direct browser fetch (will work for localhost endpoints
		// and any provider with permissive CORS). Lets the renderer still
		// function outside of Inkwell shell mode.
		const r = await fetch(url, init);
		const body = await r.text();
		return {
			ok: r.ok, status: r.status, body,
			json<T = unknown>() { return JSON.parse(body) as T; },
		};
	}
	const res = await bridge.ipc.invoke('inkwell:ai-fetch', {
		url,
		method: init?.method ?? 'GET',
		headers: init?.headers ?? {},
		body: init?.body,
	}) as { ok: boolean; status?: number; body?: string; error?: string };
	const body = res.body ?? '';
	return {
		ok: !!res.ok, status: res.status ?? 0, body: res.ok ? body : (res.error ?? body),
		json<T = unknown>() { return JSON.parse(body) as T; },
	};
}

export type AiStreamChunk =
	| { type: 'chunk'; data: string }
	| { type: 'end' }
	| { type: 'error'; status?: number; error: string };

/**
 * Streaming proxied fetch. The `onChunk` callback fires for every chunk
 * arriving from the provider. Promise resolves when the stream ends
 * (cleanly or via error chunk).
 */
export async function aiStream(
	url: string,
	init: { method?: string; headers?: Record<string, string>; body?: string },
	onChunk: (raw: string) => void,
): Promise<void> {
	const bridge = native();
	if (!bridge) {
		// Direct-fetch fallback — uses ReadableStream from the browser.
		const r = await fetch(url, init);
		if (!r.ok || !r.body) {
			const text = await r.text().catch(() => '');
			throw new Error(`HTTP ${r.status}: ${text.slice(0, 400)}`);
		}
		const reader = r.body.getReader();
		const dec = new TextDecoder();
		while (true) {
			const { value, done } = await reader.read();
			if (done) { break; }
			onChunk(dec.decode(value, { stream: true }));
		}
		return;
	}
	const streamId = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
	const subscription: { unsubscribe?: () => void } = {};
	const done = new Promise<void>((resolve, reject) => {
		subscription.unsubscribe = bridge.ipc.on('inkwell:ai-stream-chunk', payload => {
			const p = payload as AiStreamChunk & { streamId: string };
			if (p.streamId !== streamId) { return; }
			if (p.type === 'chunk') { onChunk(p.data); }
			else if (p.type === 'end') { resolve(); }
			else if (p.type === 'error') {
				const status = p.status ? `HTTP ${p.status}: ` : '';
				reject(new Error(status + p.error));
			}
		});
	});
	const ack = await bridge.ipc.invoke('inkwell:ai-stream', {
		url, method: init.method ?? 'POST', headers: init.headers ?? {}, body: init.body, streamId,
	}) as { ok: boolean; status?: number; error?: string };
	if (!ack.ok && !ack.status) {
		// Pre-flight rejection (e.g. host-not-allowed) before any stream
		// chunks could fire. Surface immediately rather than waiting.
		subscription.unsubscribe?.();
		throw new Error(ack.error ?? 'ai-stream rejected');
	}
	try { await done; }
	finally { subscription.unsubscribe?.(); }
}
