/*---------------------------------------------------------------------------------------------
 *  Inkwell — Hunspell-based offline spellcheck.
 *
 *  Uses nspell (pure-JS Hunspell-compatible) so we don't need to ship a WASM
 *  build of Hunspell's C library. nspell reads the same .aff and .dic files
 *  Firefox / LibreOffice / macOS use.
 *
 *  Languages bundled by default: EN, FR, ES (~3 MB total). The build script
 *  copies them to out/vs/inkwell/browser/dictionaries/<lang>/{index.aff, index.dic}.
 *
 *  Additional languages can be downloaded on demand and saved to
 *  ~/.inkwell/dictionaries/<lang>/. The service looks in both locations.
 *--------------------------------------------------------------------------------------------*/

import nspell from 'nspell';
import { getDefaultFileAdapter } from './fileAdapter.js';

export type SpellLang = 'en' | 'fr' | 'es' | 'de' | 'it' | 'pt' | 'nl' | 'pl' | 'ru' | 'sv' | 'da' | 'nb';

export const BUNDLED_LANGS: SpellLang[] = ['en', 'fr', 'es'];

export const ALL_LANGS: Array<{ id: SpellLang; label: string; pkg: string; sizeKB: number }> = [
	{ id: 'en', label: 'English (US)', pkg: 'dictionary-en', sizeKB: 1200 },
	{ id: 'fr', label: 'Français', pkg: 'dictionary-fr', sizeKB: 1100 },
	{ id: 'es', label: 'Español', pkg: 'dictionary-es', sizeKB: 1100 },
	{ id: 'de', label: 'Deutsch', pkg: 'dictionary-de', sizeKB: 1400 },
	{ id: 'it', label: 'Italiano', pkg: 'dictionary-it', sizeKB: 950 },
	{ id: 'pt', label: 'Português', pkg: 'dictionary-pt', sizeKB: 900 },
	{ id: 'nl', label: 'Nederlands', pkg: 'dictionary-nl', sizeKB: 950 },
	{ id: 'pl', label: 'Polski', pkg: 'dictionary-pl', sizeKB: 4500 },
	{ id: 'ru', label: 'Русский', pkg: 'dictionary-ru', sizeKB: 1200 },
	{ id: 'sv', label: 'Svenska', pkg: 'dictionary-sv', sizeKB: 600 },
	{ id: 'da', label: 'Dansk', pkg: 'dictionary-da', sizeKB: 600 },
	{ id: 'nb', label: 'Norsk bokmål', pkg: 'dictionary-nb', sizeKB: 700 },
];

interface Speller {
	correct(word: string): boolean;
	suggest(word: string): string[];
}

const spellerCache = new Map<SpellLang, Speller>();
const loadingCache = new Map<SpellLang, Promise<Speller>>();

/**
 * Load a dictionary's .aff + .dic files. Checks the bundled location first,
 * then ~/.inkwell/dictionaries/<lang>/. Returns null if not available.
 */
async function loadDictFiles(lang: SpellLang): Promise<{ aff: string; dic: string } | null> {
	// 1. Bundled path (vscode-file:// served by Electron from out/)
	try {
		const base = new URL('./dictionaries/' + lang + '/', window.location.href);
		const affRes = await fetch(new URL('index.aff', base).toString());
		const dicRes = await fetch(new URL('index.dic', base).toString());
		if (affRes.ok && dicRes.ok) {
			return { aff: await affRes.text(), dic: await dicRes.text() };
		}
	} catch { /* fall through */ }

	// 2. User-downloaded path (~/.inkwell/dictionaries/<lang>/)
	try {
		const fa = getDefaultFileAdapter();
		const home = fa.homedir();
		const dir = fa.join(home, '.inkwell', 'dictionaries', lang);
		const aff = await fa.readText(fa.join(dir, 'index.aff'));
		const dic = await fa.readText(fa.join(dir, 'index.dic'));
		return { aff, dic };
	} catch { return null; }
}

export async function getSpeller(lang: SpellLang): Promise<Speller | null> {
	const cached = spellerCache.get(lang);
	if (cached) { return cached; }
	const loading = loadingCache.get(lang);
	if (loading) { return loading; }
	const p = (async () => {
		const files = await loadDictFiles(lang);
		if (!files) { return null as unknown as Speller; }
		const sp = nspell({ aff: files.aff, dic: files.dic });
		spellerCache.set(lang, sp);
		return sp;
	})();
	loadingCache.set(lang, p);
	const sp = await p;
	loadingCache.delete(lang);
	return sp ?? null;
}

/**
 * List which languages are currently available locally (bundled OR
 * downloaded). Returns a status per language.
 */
export async function listInstalledLanguages(): Promise<Record<SpellLang, 'bundled' | 'downloaded' | 'missing'>> {
	const out = {} as Record<SpellLang, 'bundled' | 'downloaded' | 'missing'>;
	for (const meta of ALL_LANGS) {
		out[meta.id] = 'missing';
	}
	// Bundled
	for (const lang of BUNDLED_LANGS) {
		try {
			const r = await fetch(new URL('./dictionaries/' + lang + '/index.dic', window.location.href).toString(),
				{ method: 'HEAD' });
			if (r.ok) { out[lang] = 'bundled'; }
		} catch { /* skip */ }
	}
	// Downloaded
	try {
		const fa = getDefaultFileAdapter();
		const home = fa.homedir();
		const dir = fa.join(home, '.inkwell', 'dictionaries');
		if (await fa.exists(dir)) {
			const entries = await fa.listEntries(dir);
			for (const lang of ALL_LANGS) {
				if (out[lang.id] === 'bundled') { continue; }
				if (entries.includes(lang.id)) {
					if (await fa.exists(fa.join(dir, lang.id, 'index.dic'))) {
						out[lang.id] = 'downloaded';
					}
				}
			}
		}
	} catch { /* skip */ }
	return out;
}

/**
 * Download a language dictionary from the public npm CDN (unpkg.com) and
 * write it to ~/.inkwell/dictionaries/<lang>/. The download is two files:
 * index.aff and index.dic. Total typically 1-5 MB.
 */
export async function downloadLanguage(lang: SpellLang, onProgress?: (msg: string) => void): Promise<void> {
	const meta = ALL_LANGS.find(l => l.id === lang);
	if (!meta) { throw new Error('Unknown language: ' + lang); }
	const fa = getDefaultFileAdapter();
	const home = fa.homedir();
	const dir = fa.join(home, '.inkwell', 'dictionaries', lang);

	onProgress?.('Downloading…');
	// Route through the main process to bypass renderer CORS / web-security and
	// surface a single explicit error code if the CDN doesn't have the package.
	const native = (window as unknown as { inkwellNative?: { ipc: { invoke(channel: string, args: unknown): Promise<{ ok: boolean; bytes?: number; error?: string }> } } }).inkwellNative;
	if (!native) { throw new Error('Native bridge unavailable — cannot download dictionaries.'); }
	const res = await native.ipc.invoke('inkwell:download-dictionary', { lang: meta.id, pkg: meta.pkg, destDir: dir });
	if (!res.ok) {
		const reason = res.error === 'aff-fetch-failed' || res.error === 'dic-fetch-failed'
			? `could not reach the dictionary package "${meta.pkg}" on the npm CDN — check your network connection or try again later`
			: (res.error ?? 'unknown');
		throw new Error(`Could not download ${meta.label}: ${reason}`);
	}

	onProgress?.('Loading dictionary…');
	// Pre-cache the speller so it's ready immediately
	spellerCache.delete(lang);
	await getSpeller(lang);
	onProgress?.('Done.');
}

export async function removeLanguage(lang: SpellLang): Promise<void> {
	const fa = getDefaultFileAdapter();
	const home = fa.homedir();
	const dir = fa.join(home, '.inkwell', 'dictionaries', lang);
	if (await fa.exists(dir)) {
		try { await fa.remove(fa.join(dir, 'index.aff')); } catch { /* skip */ }
		try { await fa.remove(fa.join(dir, 'index.dic')); } catch { /* skip */ }
		try { await fa.remove(dir); } catch { /* skip */ }
	}
	spellerCache.delete(lang);
}

// ─── Spellcheck scan ───────────────────────────────────────────────

export interface SpellHit {
	word: string;
	startLine: number;
	startColumn: number;
	endLine: number;
	endColumn: number;
	suggestions: string[];
}

/**
 * Scan a full document and return every misspelled word with location info
 * suitable for Monaco marker rendering.
 *
 * Skips:
 *   - paragraph-ID markers <!--¶id:…-->
 *   - URLs (http://… or www.…)
 *   - Words that look like proper nouns and appear in the project codex
 *   - All-caps acronyms (3+ letters)
 *   - Numbers, hex codes
 */
const SKIP_RE = /^([A-Z]{2,}|[A-Z][a-z]+[A-Z]\w*|[\d.,]+|\d+[a-z]+|https?:\/\/\S+)$/;
const COMMENT_RE = /<!--[\s\S]*?-->/g;

export async function spellcheckText(
	text: string,
	lang: SpellLang,
	customWords?: Set<string>,
): Promise<SpellHit[]> {
	const speller = await getSpeller(lang);
	if (!speller) { return []; }
	const hits: SpellHit[] = [];
	const lines = text.split(/\n/);
	// Yield to the event loop every YIELD_EVERY lines so the renderer stays
	// interactive while we scan. nspell.correct() is cheap individually but
	// 2000+ calls add up to a multi-hundred-millisecond freeze in a French
	// scene. Yielding turns that into a series of barely-perceptible
	// frame-budget micro-pauses instead of one long stall.
	const YIELD_EVERY = 60;
	for (let i = 0; i < lines.length; i++) {
		let line = lines[i];
		// Mask out HTML comments so paragraph IDs don't get spell-checked
		line = line.replace(COMMENT_RE, m => ' '.repeat(m.length));
		// Match words including apostrophes/hyphens. The regex must NOT use
		// `\b` — that's an ASCII-only word boundary in JavaScript, so the
		// French "é" / "à" / "ô" etc. counted as boundaries and "étiquette"
		// would be chopped to "tiquette" (which then got flagged with
		// nonsense suggestions like "piquette"). Anchoring on `\p{L}+`
		// directly gives us Unicode-correct word matching.
		const wordRe = /[\p{L}](?:[\p{L}'\-]*[\p{L}])?/gu;
		let m: RegExpExecArray | null;
		while ((m = wordRe.exec(line))) {
			const word = m[0];
			if (word.length < 2) { continue; }
			if (SKIP_RE.test(word)) { continue; }
			if (customWords?.has(word.toLowerCase())) { continue; }
			if (speller.correct(word)) { continue; }
			// Try common variants: strip leading apostrophe, smart-apostrophe forms
			const norm = word.replace(/[‘’]/g, "'");
			if (speller.correct(norm)) { continue; }
			hits.push({
				word,
				startLine: i + 1,
				startColumn: m.index + 1,
				endLine: i + 1,
				endColumn: m.index + 1 + word.length,
				// Deferred — suggestions are computed lazily when the user
				// right-clicks a misspelled word. Computing them up-front
				// for every hit ran the Damerau-Levenshtein search hundreds
				// of times per scan, which was the bulk of the freeze.
				suggestions: [],
			});
		}
		if (i > 0 && i % YIELD_EVERY === 0) {
			await yieldToEventLoop();
		}
	}
	return hits;
}

/**
 * Compute suggestion list for one word on demand. Called from the spell-menu
 * right-click handler so the cost is paid only when the writer actually
 * wants alternatives. Cached on the hit object by the caller.
 */
export async function suggestForWord(word: string, lang: SpellLang): Promise<string[]> {
	const speller = await getSpeller(lang);
	if (!speller) { return []; }
	return speller.suggest(word).slice(0, 6);
}

function yieldToEventLoop(): Promise<void> {
	// `requestAnimationFrame` would tie us to the render cadence and could
	// stretch the scan; setTimeout 0 yields the microtask queue plus one
	// macrotask boundary, which is enough for input/paint to run.
	return new Promise<void>(resolve => setTimeout(resolve, 0));
}

// ─── Custom-words dictionary (per project) ─────────────────────────

const CUSTOM_KEY = 'inkwell.customSpellWords';

export function readCustomWords(): Set<string> {
	try {
		const raw = localStorage.getItem(CUSTOM_KEY);
		if (!raw) { return new Set(); }
		return new Set((JSON.parse(raw) as string[]).map(w => w.toLowerCase()));
	} catch { return new Set(); }
}

export function addCustomWord(word: string): void {
	const cur = readCustomWords();
	cur.add(word.toLowerCase());
	try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(Array.from(cur))); } catch { /* skip */ }
}

export function removeCustomWord(word: string): void {
	const cur = readCustomWords();
	cur.delete(word.toLowerCase());
	try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(Array.from(cur))); } catch { /* skip */ }
}
