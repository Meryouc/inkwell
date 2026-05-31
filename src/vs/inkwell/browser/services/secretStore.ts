/*---------------------------------------------------------------------------------------------
 *  Inkwell — secret storage (API keys etc).
 *
 *  Backs the renderer's settings with electron `safeStorage` via the
 *  `inkwell:secret-*` IPC channels. Plaintext never lands on disk: the main
 *  process encrypts each value with the OS keystore (DPAPI on Windows,
 *  Keychain on macOS, libsecret/kwallet on Linux) before persisting it under
 *  the user-data dir.
 *
 *  We keep a small in-memory cache so synchronous UI code paths that already
 *  read the key (e.g. provider stream() constructors) can call a cheap accessor
 *  after the one-time async warm-up.
 *--------------------------------------------------------------------------------------------*/

type SecretsBridge = {
	get(key: string): Promise<string | null>;
	set(key: string, value: string): Promise<{ ok: boolean; reason?: string }>;
	delete(key: string): Promise<{ ok: boolean }>;
	available(): Promise<boolean>;
};

function bridge(): SecretsBridge | null {
	const native = (window as unknown as { inkwellNative?: { secrets?: SecretsBridge } }).inkwellNative;
	return native?.secrets ?? null;
}

const cache = new Map<string, string>();
let migrationDone = false;

// Secret keys are namespaced — the regex in main allows [A-Za-z0-9._-].
export const SECRET_KEYS = {
	// Current single-provider config (any provider).
	aiApiKey: 'aiProvider.apiKey',
	// Retained for cleanup / migration only.
	heavyApiKey: 'aiProvider.heavy.apiKey',
	lightApiKey: 'aiProvider.light.apiKey',
	anthropicLegacy: 'anthropicKey',
} as const;

export async function getSecret(key: string): Promise<string> {
	if (cache.has(key)) { return cache.get(key) ?? ''; }
	const b = bridge();
	if (!b) { return ''; }
	const v = await b.get(key).catch(() => null);
	const out = v ?? '';
	cache.set(key, out);
	return out;
}

export async function setSecret(key: string, value: string): Promise<boolean> {
	const b = bridge();
	if (!b) { return false; }
	const res = await b.set(key, value).catch(() => ({ ok: false }));
	if (res.ok) { cache.set(key, value); }
	return res.ok;
}

export async function deleteSecret(key: string): Promise<void> {
	const b = bridge();
	if (b) { await b.delete(key).catch(() => undefined); }
	cache.delete(key);
}

export function getCachedSecret(key: string): string {
	return cache.get(key) ?? '';
}

/**
 * One-time migration: copy keys that earlier builds stored in localStorage
 * into safeStorage, then strip them from localStorage. Idempotent — once the
 * `inkwell.secrets.migrated` sentinel is set, subsequent calls are no-ops.
 *
 * The provider-config JSON blobs (`inkwell.aiProvider.{heavy,light}`) keep
 * their `id` / `model` / `baseUrl` fields in localStorage — only `apiKey` is
 * relocated.
 */
export async function migrateLegacySecrets(): Promise<void> {
	if (migrationDone) { return; }
	migrationDone = true;
	try {
		if (localStorage.getItem('inkwell.secrets.migrated') === '2') { return; }
	} catch { return; }

	const b = bridge();
	if (!b) { return; }
	const available = await b.available().catch(() => false);
	if (!available) { return; }

	// 1. Legacy single-key Anthropic field.
	try {
		const legacy = localStorage.getItem('inkwell.anthropicKey');
		if (legacy && legacy.length > 10) {
			const res = await b.set(SECRET_KEYS.anthropicLegacy, legacy).catch(() => ({ ok: false }));
			if (res.ok) { localStorage.removeItem('inkwell.anthropicKey'); cache.set(SECRET_KEYS.anthropicLegacy, legacy); }
		} else if (legacy !== null) {
			localStorage.removeItem('inkwell.anthropicKey');
		}
	} catch { /* skip */ }

	// 2. Per-slot provider configs.
	for (const slot of ['heavy', 'light'] as const) {
		try {
			const raw = localStorage.getItem(`inkwell.aiProvider.${slot}`);
			if (!raw) { continue; }
			const parsed = JSON.parse(raw) as { id?: string; model?: string; apiKey?: string; baseUrl?: string };
			if (typeof parsed.apiKey === 'string' && parsed.apiKey.length > 0) {
				const secretKey = slot === 'heavy' ? SECRET_KEYS.heavyApiKey : SECRET_KEYS.lightApiKey;
				const res = await b.set(secretKey, parsed.apiKey).catch(() => ({ ok: false }));
				if (res.ok) {
					cache.set(secretKey, parsed.apiKey);
					const stripped = { id: parsed.id, model: parsed.model, baseUrl: parsed.baseUrl };
					localStorage.setItem(`inkwell.aiProvider.${slot}`, JSON.stringify(stripped));
				}
			}
		} catch { /* skip */ }
	}

	try { localStorage.setItem('inkwell.secrets.migrated', '2'); } catch { /* skip */ }
}

/** Warm the cache so synchronous accessors (cost-meter, provider factories) see live values. */
export async function warmSecretCache(): Promise<void> {
	await migrateLegacySecrets();
	const keys = [SECRET_KEYS.aiApiKey, SECRET_KEYS.anthropicLegacy, SECRET_KEYS.heavyApiKey, SECRET_KEYS.lightApiKey];
	const b = bridge();
	if (!b) { return; }
	await Promise.all(keys.map(async k => {
		try { const v = await b.get(k); if (v !== null) { cache.set(k, v); } else { cache.set(k, ''); } }
		catch { /* skip */ }
	}));
}
