/*---------------------------------------------------------------------------------------------
 *  Inkwell — AI cost meter.
 *
 *  Tracks token usage per month and estimates dollar cost. Persisted to
 *  ~/.inkwell/usage.json so it follows the user across projects. The provider
 *  pings recordCall() at the end of each stream with token counts; we read
 *  them out of Anthropic's message_start / message_delta events.
 *
 *  Caps live in localStorage (`inkwell.monthlyCapUsd`, default $0 = no cap).
 *  When the running total approaches the cap, the provider can choose to
 *  fall back to LocalEchoProvider via shouldFallback().
 *--------------------------------------------------------------------------------------------*/

import { getDefaultFileAdapter, type InkwellFileAdapter } from './fileAdapter.js';

export interface UsageEntry {
	date: string;           // ISO month YYYY-MM
	inputTokens: number;
	outputTokens: number;
	calls: number;
}

export interface CostMeterState {
	byMonth: Record<string, UsageEntry>;
	lastUpdated: string;
}

// Sonnet 4.6 pricing (per Anthropic, USD per million tokens).
const PRICE_INPUT_PER_M = 3.00;
const PRICE_OUTPUT_PER_M = 15.00;

function thisMonth(): string {
	const d = new Date();
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

async function filePath(fa: InkwellFileAdapter): Promise<string> {
	const dir = fa.join(fa.homedir(), '.inkwell');
	await fa.mkdir(dir);
	return fa.join(dir, 'usage.json');
}

async function load(): Promise<CostMeterState> {
	const fa = getDefaultFileAdapter();
	try {
		const p = await filePath(fa);
		const raw = await fa.readText(p);
		const parsed = JSON.parse(raw) as CostMeterState;
		if (parsed && typeof parsed === 'object' && parsed.byMonth) { return parsed; }
	} catch { /* skip */ }
	return { byMonth: {}, lastUpdated: new Date().toISOString() };
}

async function save(state: CostMeterState): Promise<void> {
	const fa = getDefaultFileAdapter();
	const p = await filePath(fa);
	await fa.writeText(p, JSON.stringify(state, null, 2));
}

export async function recordCall(inputTokens: number, outputTokens: number): Promise<void> {
	const state = await load();
	const m = thisMonth();
	const cur = state.byMonth[m] ?? { date: m, inputTokens: 0, outputTokens: 0, calls: 0 };
	cur.inputTokens += inputTokens;
	cur.outputTokens += outputTokens;
	cur.calls += 1;
	state.byMonth[m] = cur;
	state.lastUpdated = new Date().toISOString();
	await save(state);
}

export function costFor(entry: UsageEntry): number {
	return (entry.inputTokens / 1_000_000) * PRICE_INPUT_PER_M
		+ (entry.outputTokens / 1_000_000) * PRICE_OUTPUT_PER_M;
}

export async function thisMonthCost(): Promise<{ usd: number; tokens: number; calls: number; entry: UsageEntry | null }> {
	const state = await load();
	const m = thisMonth();
	const entry = state.byMonth[m] ?? null;
	if (!entry) { return { usd: 0, tokens: 0, calls: 0, entry: null }; }
	return { usd: costFor(entry), tokens: entry.inputTokens + entry.outputTokens, calls: entry.calls, entry };
}

export async function allMonths(): Promise<UsageEntry[]> {
	const state = await load();
	return Object.values(state.byMonth).sort((a, b) => a.date < b.date ? 1 : -1);
}

export function getMonthlyCap(): number {
	try {
		const raw = localStorage.getItem('inkwell.monthlyCapUsd');
		const v = raw ? parseFloat(raw) : 0;
		return isNaN(v) ? 0 : v;
	} catch { return 0; }
}

export function setMonthlyCap(usd: number): void {
	try { localStorage.setItem('inkwell.monthlyCapUsd', String(Math.max(0, usd))); } catch { /* skip */ }
}

/**
 * True when the user has hit (or exceeded) their monthly cap.
 * Providers consult this before opening a real Anthropic call.
 */
export async function shouldFallback(): Promise<boolean> {
	const cap = getMonthlyCap();
	if (cap <= 0) { return false; }
	const { usd } = await thisMonthCost();
	return usd >= cap;
}
