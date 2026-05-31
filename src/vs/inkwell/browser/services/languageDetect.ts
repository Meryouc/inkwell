/*---------------------------------------------------------------------------------------------
 *  Inkwell — per-paragraph language detection.
 *
 *  Lightweight frequency heuristic over a small set of common short words per
 *  language. Returns the dominant language for a passage plus a confidence
 *  score. Used by:
 *
 *    - WriteView save path to auto-apply French typography on French scenes
 *    - Line clinic to pick the right word lists per paragraph
 *    - Future: pick the right spellcheck dictionary
 *
 *  Languages supported: en / fr / es / de / it / pt. Add new ones by extending
 *  INDICATORS.
 *--------------------------------------------------------------------------------------------*/

export type Lang = 'en' | 'fr' | 'es' | 'de' | 'it' | 'pt' | 'unknown';

const INDICATORS: Record<Exclude<Lang, 'unknown'>, string[]> = {
	en: [' the ', ' and ', ' of ', ' to ', ' a ', ' in ', ' is ', ' that ', ' it ',
		' he ', ' she ', ' was ', ' for ', ' on ', ' with ', ' as ', ' his ', ' her '],
	fr: [' le ', ' la ', ' les ', ' un ', ' une ', ' des ', ' du ', ' au ', ' aux ',
		' et ', ' ou ', ' est ', ' sont ', ' avec ', ' dans ', ' pour ', ' sur ',
		' par ', ' qui ', ' que ', ' n\'', ' c\'', ' j\'', ' s\'', ' d\'',
		'ç', 'œ', 'é ', ' à '],
	es: [' el ', ' la ', ' los ', ' las ', ' un ', ' una ', ' de ', ' del ', ' al ',
		' y ', ' o ', ' es ', ' son ', ' con ', ' en ', ' por ', ' para ',
		' que ', ' se ', ' su ', ' lo ', ' me ', ' te ', 'ñ', '¿', '¡'],
	de: [' der ', ' die ', ' das ', ' ein ', ' eine ', ' und ', ' oder ', ' ist ',
		' sind ', ' mit ', ' auf ', ' von ', ' zu ', ' für ', ' aus ', ' bei ',
		' nicht ', ' auch ', ' wenn ', ' aber ', 'ß', 'ä', 'ö', 'ü'],
	it: [' il ', ' lo ', ' la ', ' i ', ' gli ', ' le ', ' un ', ' uno ', ' una ',
		' di ', ' a ', ' da ', ' in ', ' su ', ' per ', ' tra ', ' e ', ' o ',
		' è ', ' sono ', ' che ', ' non ', ' un\'', ' l\''],
	pt: [' o ', ' a ', ' os ', ' as ', ' um ', ' uma ', ' de ', ' do ', ' da ',
		' dos ', ' das ', ' e ', ' ou ', ' é ', ' são ', ' com ', ' para ',
		' por ', ' não ', ' que ', 'ã', 'õ', 'ç'],
};

export function detectLanguage(text: string): { lang: Lang; confidence: number; scores: Record<string, number> } {
	const padded = ' ' + text.toLowerCase() + ' ';
	const scores: Record<string, number> = {};
	for (const [lang, tokens] of Object.entries(INDICATORS)) {
		let hits = 0;
		for (const token of tokens) {
			if (padded.includes(token)) { hits++; }
		}
		scores[lang] = hits;
	}
	let best: Lang = 'unknown';
	let bestScore = 0;
	let totalScore = 0;
	for (const [lang, s] of Object.entries(scores)) {
		totalScore += s;
		if (s > bestScore) { bestScore = s; best = lang as Lang; }
	}
	if (bestScore < 3) { return { lang: 'unknown', confidence: 0, scores }; }
	const confidence = bestScore / Math.max(1, totalScore);
	return { lang: best, confidence, scores };
}

/**
 * Split a passage by language regions. Each region holds contiguous paragraphs
 * detected as the same language. Used to know when a French scene drifts into
 * English mid-passage (a common bilingual-fiction case).
 */
export interface LangRegion { lang: Lang; startIdx: number; endIdx: number; text: string }

export function detectByParagraph(body: string): LangRegion[] {
	const paragraphs = body.split(/\n\n+/);
	const regions: LangRegion[] = [];
	let offset = 0;
	let current: LangRegion | null = null;
	for (const p of paragraphs) {
		const start = body.indexOf(p, offset);
		const end = start + p.length;
		offset = end;
		const det = detectLanguage(p);
		if (det.lang === 'unknown') {
			if (current) { current.endIdx = end; current.text += '\n\n' + p; }
			continue;
		}
		if (!current || current.lang !== det.lang) {
			if (current) { regions.push(current); }
			current = { lang: det.lang, startIdx: start, endIdx: end, text: p };
		} else {
			current.endIdx = end;
			current.text += '\n\n' + p;
		}
	}
	if (current) { regions.push(current); }
	return regions;
}
