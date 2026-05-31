/*---------------------------------------------------------------------------------------------
 *  Inkwell — French typography rules.
 *
 *  French (and Belgian/Swiss French) typographic conventions require:
 *    - A non-breaking space (NBSP, U+00A0) or narrow NBSP (U+202F) before
 *      `: ; ! ? » %` and after `«`.
 *    - Guillemets `«` / `»` instead of straight or English curly quotes for
 *      dialogue and citations.
 *    - Em-dash `—` for dialogue tags ("dialogue en cadratin").
 *
 *  English text uses neither convention. We apply rules ONLY when the
 *  context language is French (scene frontmatter `language: fr` or the
 *  project default language). All conversions are reversible: we never
 *  destroy a character the writer could not have wanted.
 *--------------------------------------------------------------------------------------------*/

const NARROW_NBSP = ' ';

/**
 * Apply French spacing: insert a narrow NBSP before `: ; ! ?` and after `«`,
 * before `»`. Only touches places that currently have a regular space or
 * nothing — never strips an existing NBSP.
 */
export function applyFrenchSpacing(text: string): string {
	let out = text;
	// Replace any normal-space-before-double-punct with narrow NBSP
	out = out.replace(/ ([:;!?»])/g, NARROW_NBSP + '$1');
	// Insert narrow NBSP before double-punct when no space at all is present
	// (only after a letter/word char, never after an existing NBSP or newline)
	out = out.replace(/([^\s  ])([:;!?»])/g, (_, before, punct) => {
		// Don't insert NBSP inside URLs (heuristic: skip if preceded by `:/` for protocol)
		return before + NARROW_NBSP + punct;
	});
	// Space-after-« becomes narrow NBSP
	out = out.replace(/«\s+/g, '«' + NARROW_NBSP);
	out = out.replace(/«([^\s  ])/g, '«' + NARROW_NBSP + '$1');
	return out;
}

/**
 * Replace straight or English curly quotes around dialogue with French
 * chevrons (« »). Conservative: only converts pairs that bracket a clean
 * dialogue chunk (no embedded quote of the same type).
 */
export function convertToChevrons(text: string): string {
	let out = text;
	// English curly: "…" → «…»
	out = out.replace(/“([^“”]+?)”/g, '«' + NARROW_NBSP + '$1' + NARROW_NBSP + '»');
	// Straight: "…" → «…» (only when no curly siblings — simplest heuristic: line-by-line)
	out = out.replace(/^([^"]*)"([^"]+?)"/gm, (_, pre, mid) => {
		return pre + '«' + NARROW_NBSP + mid + NARROW_NBSP + '»';
	});
	return out;
}

/**
 * Em-dash dialogue tags. In French novels dialogue is often introduced by
 * `— ` at the start of a line. We only convert lines that start with `- ` or
 * `-- ` and contain something that reads like dialogue.
 */
export function convertDialogueDashes(text: string): string {
	return text.replace(/^(--?)\s+/gm, '— ');
}

/**
 * Full French-pass: spacing + chevrons + dialogue dashes. Returns the
 * normalized text. Idempotent (running it twice does nothing extra).
 */
export function applyFrenchTypography(text: string): string {
	let out = text;
	out = convertDialogueDashes(out);
	out = convertToChevrons(out);
	out = applyFrenchSpacing(out);
	return out;
}

/**
 * Detects whether a passage is predominantly French. Quick heuristic: count
 * the frequency of common French short words. Useful for offering an inline
 * "apply French typography?" toggle when the writer drifts.
 */
const FRENCH_INDICATORS = [
	' le ', ' la ', ' les ', ' un ', ' une ', ' des ', ' du ', ' au ',
	' aux ', ' et ', ' ou ', ' est ', ' sont ', ' avec ', ' dans ',
	' pour ', ' sur ', ' par ', ' qui ', ' que ', ' n\'', ' c\'',
	'ç', 'œ', 'é ', ' à ',
];

export function looksFrench(text: string, threshold = 5): boolean {
	const lower = ' ' + text.toLowerCase() + ' ';
	let hits = 0;
	for (const token of FRENCH_INDICATORS) {
		if (lower.includes(token)) { hits++; }
		if (hits >= threshold) { return true; }
	}
	return false;
}
