/*---------------------------------------------------------------------------------------------
 *  Inkwell — smart-quote preservation + auto-curl.
 *
 *  Two responsibilities:
 *
 *   1. Preserve smart quotes through round-trips. The contentEditable + markdown
 *      pipeline can mangle curly quotes if any transformation step assumes
 *      ASCII. Provide a normalize-on-load that DOES NOT downgrade curlies, and
 *      a serialize-on-save that preserves the exact code points.
 *
 *   2. Optionally auto-curl: turn straight apostrophes and quote marks into
 *      typographic ones at sentence/word boundaries. Off by default; toggle in
 *      Settings → Typography. When on, applied on save so the writer can still
 *      paste ASCII and have it cleaned up.
 *
 *  English rules — French uses chevrons; see frenchTypography.ts for that.
 *--------------------------------------------------------------------------------------------*/

const STRAIGHT_DQ = '"';
const LEFT_DQ = '“';
const RIGHT_DQ = '”';
const STRAIGHT_SQ = "'";
const LEFT_SQ = '‘';
const RIGHT_SQ = '’';
const APOS = '’';

const SMART_QUOTE_KEY = 'inkwell.smartQuotesEnabled';

export function isSmartQuotesEnabled(): boolean {
	try { return localStorage.getItem(SMART_QUOTE_KEY) !== '0'; }
	catch { return true; }
}
export function setSmartQuotesEnabled(on: boolean): void {
	try { localStorage.setItem(SMART_QUOTE_KEY, on ? '1' : '0'); } catch { /* skip */ }
}

/**
 * Curl straight quotes to typographic. Conservative:
 *   - Curl a straight " to LEFT_DQ when preceded by start/whitespace/open-punct.
 *     Curl to RIGHT_DQ when preceded by letter or close-punct.
 *   - Curl a straight ' to LEFT_SQ in similar conditions; otherwise to APOS.
 */
export function curlQuotes(text: string): string {
	let out = '';
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		const prev = i > 0 ? text[i - 1] : '';
		const isOpener = !prev || /[\s([{<—]/.test(prev) || /[.,!?:;"']$/.test(prev) === false && /[\s]/.test(prev);
		if (ch === STRAIGHT_DQ) {
			// Pairing heuristic: even count of straight DQ seen so far → opener.
			// But we already convert as we go; simpler: look at prev.
			if (!prev || /[\s([{<—]/.test(prev)) { out += LEFT_DQ; }
			else { out += RIGHT_DQ; }
		} else if (ch === STRAIGHT_SQ) {
			// "it's" / "don't" → APOS; opening / closing rules:
			if (!prev || /[\s([{<—]/.test(prev)) { out += LEFT_SQ; }
			else if (/[A-Za-z]/.test(prev)) { out += APOS; }
			else { out += RIGHT_SQ; }
		} else {
			out += ch;
		}
		void isOpener;
	}
	return out;
}

/**
 * Inverse: normalize curly quotes to straight. NOT recommended — we keep this
 * for compatibility with external tools that don't like curlies. Off by default.
 */
export function uncurl(text: string): string {
	return text
		.replace(/[“”]/g, '"')
		.replace(/[‘’]/g, "'");
}

/**
 * Detect whether a passage already uses smart quotes. Used to skip re-curling
 * already-curly content.
 */
export function hasSmartQuotes(text: string): boolean {
	return /[“”‘’]/.test(text);
}

/**
 * Preservation guard: when text passes through any transformation, verify that
 * the smart-quote count didn't shrink. If it did, log a warning to console
 * (so we catch regressions during development).
 */
export function preservationCheck(before: string, after: string, label: string): void {
	const beforeCount = (before.match(/[“”‘’]/g) ?? []).length;
	const afterCount = (after.match(/[“”‘’]/g) ?? []).length;
	if (afterCount < beforeCount) {
		console.warn(`[inkwell] ${label} lost ${beforeCount - afterCount} smart quote(s)`);
	}
}
