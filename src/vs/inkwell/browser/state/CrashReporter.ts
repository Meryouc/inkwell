/*---------------------------------------------------------------------------------------------
 *  Inkwell — local crash reporter (M21).
 *
 *  Opt-in only. When enabled, uncaught renderer exceptions append a JSON line
 *  to ~/.inkwell/crashes.log. No network. Helps writers send a useful bug
 *  report to GitHub later.
 *--------------------------------------------------------------------------------------------*/

import { getDefaultFileAdapter } from '../services/fileAdapter.js';

const KEY = 'inkwell.crashOptIn';

export function isCrashOptIn(): boolean {
	try { return localStorage.getItem(KEY) === 'true'; } catch { return false; }
}

export function setCrashOptIn(v: boolean): void {
	try { localStorage.setItem(KEY, v ? 'true' : 'false'); } catch { /* skip */ }
}

let installed = false;
export function installCrashReporter(): void {
	if (installed) { return; }
	installed = true;
	const report = async (kind: string, message: string, stack?: string) => {
		if (!isCrashOptIn()) { return; }
		try {
			const fa = getDefaultFileAdapter();
			const dir = fa.join(fa.homedir(), '.inkwell');
			await fa.mkdir(dir);
			const log = fa.join(dir, 'crashes.log');
			let existing = '';
			try { existing = await fa.readText(log); } catch { /* skip */ }
			const line = JSON.stringify({
				ts: new Date().toISOString(),
				kind, message, stack: stack?.slice(0, 4000),
				ua: navigator.userAgent,
			}) + '\n';
			await fa.writeText(log, existing + line);
		} catch { /* swallow */ }
	};
	window.addEventListener('error', (e) => {
		report('error', e.message, e.error?.stack);
	});
	window.addEventListener('unhandledrejection', (e) => {
		const reason = e.reason;
		report('rejection', String(reason?.message ?? reason), reason?.stack);
	});
}
