/*---------------------------------------------------------------------------------------------
 *  Inkwell - prose-pattern review analyzer.
 *
 *  Scans for passages an author may want to reread. Concentration triggers
 *  are provisional routing aids inherited from project research; they are
 *  not a score, a quality threshold, or a replacement for project baselines.
 *
 *  The output is *evidence routed to the writer* — never a verdict, never an
 *  auto-fix. UI surfaces findings with their diagnostic code, rationale, and
 *  diegetic-exception text so the writer can preserve, revise, or defend.
 *--------------------------------------------------------------------------------------------*/

import type { Project, SceneCard } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';
import {
	ALL_LITERAL_PATTERNS,
	TIC_OPENER_PATTERNS,
	DENSITY_PATTERN_INFO,
	PIVOT_NOUNS,
	ABSTRACT_SUFFIXES,
	ABSTRACT_TERMS,
	WEAK_VERBS,
	type RiskPattern,
} from './proseRiskPatterns.js';

// ─── Public model ────────────────────────────────────────────────────────

export interface ProseRisksModel {
	language: string;
	scenes: SceneRisks[];
	totals: {
		scenesScanned: number;
		totalWords: number;
		findings: number;
		contextualized: number;
		scenesWithCandidates: number;
		topPatterns: Array<{ patternId: string; label: string; count: number; code: string }>;
	};
}

export interface SceneRisks {
	scenePath: string;
	sceneTitle: string;
	chapterIdx: number;
	sceneIdx: number;
	wordCount: number;
	sentenceCount: number;
	sentenceCV: number;            // coefficient of variation of sentence lengths
	protectedRegister?: string;
	protectedMotifs: string[];
	intentionalRepetitions: string[];
	findings: Finding[];
}

export interface Finding {
	patternId: string;
	label: string;
	code: string;
	codeName: string;
	rationale: string;
	diegeticHint?: string;
	weight: number;
	severity?: 'info' | 'low' | 'medium' | 'high';
	// One sample (the most representative match) — the count tells the writer
	// how many more there are without flooding the UI.
	snippet: string;
	count: number;
	// For literal patterns: the line number of the first match (1-based) within
	// the scene body. For density/rhythm patterns: 0.
	firstLine: number;
	authorProtection?: string;
}

// ─── Entry point ────────────────────────────────────────────────────────

export async function analyzeProseRisks(project: Project, adapter: InkwellFileAdapter): Promise<ProseRisksModel> {
	const scenes = collectScenes(project);
	const bodies = await Promise.all(scenes.map(async sc => {
		try {
			const raw = await adapter.readText(sc.path);
			return parseFrontmatter(raw).body || '';
		} catch { return ''; }
	}));

	const lang = resolveLang(project, bodies);
	const sceneRisks: SceneRisks[] = scenes.map((sc, i) => analyzeScene(sc, bodies[i], i, lang));

	// Aggregate top patterns across the whole manuscript.
	const counter = new Map<string, { label: string; count: number; code: string }>();
	for (const sr of sceneRisks) {
		for (const f of sr.findings) {
			if (f.authorProtection) { continue; }
			const cur = counter.get(f.patternId) ?? { label: f.label, count: 0, code: f.code };
			cur.count += f.count;
			counter.set(f.patternId, cur);
		}
	}
	const topPatterns = Array.from(counter.entries())
		.map(([patternId, v]) => ({ patternId, ...v }))
		.sort((a, b) => b.count - a.count)
		.slice(0, 12);

	return {
		language: lang,
		scenes: sceneRisks,
		totals: {
			scenesScanned: scenes.length,
			totalWords: sceneRisks.reduce((n, s) => n + s.wordCount, 0),
			findings: sceneRisks.reduce((n, s) => n + s.findings.reduce((m, f) => m + f.count, 0), 0),
			contextualized: sceneRisks.reduce((n, s) => n + s.findings.reduce((m, f) => m + (f.authorProtection ? f.count : 0), 0), 0),
			scenesWithCandidates: sceneRisks.filter(s => s.findings.length > 0).length,
			topPatterns,
		},
	};
}

// ─── Per-scene analysis ─────────────────────────────────────────────────

function analyzeScene(card: SceneCard, body: string, idx: number, lang: string): SceneRisks {
	const wordCount = countWords(body);
	const findings: Finding[] = [];

	if (body.trim().length > 0) {
		// Literal patterns — scoped to the manuscript language.
		for (const p of ALL_LITERAL_PATTERNS) {
			if (p.lang !== 'any' && p.lang !== lang) { continue; }
			const matches = collectMatches(body, p);
			if (matches.count > 0) {
				findings.push(literalFinding(p, matches));
			}
		}

		// Repeated tic openers are surfaced as a rereading candidate, not a fault.
		if (lang === 'fr') {
			const ticCount = countTicOpeners(body);
			if (ticCount >= 3) {
				const p = TIC_OPENER_PATTERNS[0];
				findings.push({
					patternId: p.id, label: p.label,
					code: p.code, codeName: p.codeName,
					rationale: p.rationale,
					weight: p.weight, count: ticCount, firstLine: 0,
					snippet: `${ticCount} sentence(s) start with a similar opener (Il y avait, C'etait, Plus tard...).`,
				});
			}
		}

		// Density: pivot nouns + abstracts + weak verbs + -ment adverbs.
		if (lang === 'fr') {
			const dens = computeDensities(body, wordCount);
			pushConcentrationCandidate(findings, dens.pivotPer1k, 5, 'pivot-density', `${dens.pivotPer1k.toFixed(1)} pivot nouns per 1000 words.`);
			pushConcentrationCandidate(findings, dens.abstractPer1k, 40, 'abstract-density', `${dens.abstractPer1k.toFixed(1)} abstract nouns per 1000 words.`);
			pushConcentrationCandidate(findings, dens.weakVerbPer1k, 40, 'weak-verb-density', `${dens.weakVerbPer1k.toFixed(1)} common verbs per 1000 words.`);
			pushConcentrationCandidate(findings, dens.mentAdvPer1k, 12, 'adverb-ment-cluster', `${dens.mentAdvPer1k.toFixed(1)} -ment adverbs per 1000 words.`);
		}
	}

	// Sentence rhythm (language-agnostic; works for any Latin script).
	const sentences = splitSentences(body);
	const sentenceLens = sentences.map(s => countWords(s)).filter(n => n > 0);
	const cv = sentenceLens.length >= 6 ? coefficientOfVariation(sentenceLens) : 0;
	if (sentenceLens.length >= 6 && cv < 0.55) {
		pushConcentrationCandidate(findings, 1, 0, 'sentence-cv-low', `Sentence-length variation measurement: CV ${cv.toFixed(2)}. Consider whether this scene intends an even rhythm.`);
	}

	const contextualizedFindings = findings
		.map(finding => ({ ...finding, authorProtection: authorProtectionFor(card, finding) }))
		.sort((a, b) => Number(!!a.authorProtection) - Number(!!b.authorProtection)
			|| b.weight * b.count - a.weight * a.count);

	return {
		scenePath: card.path,
		sceneTitle: card.title,
		chapterIdx: card.chapter,
		sceneIdx: idx,
		wordCount,
		sentenceCount: sentenceLens.length,
		sentenceCV: Math.round(cv * 100) / 100,
		protectedRegister: card.protectedRegister,
		protectedMotifs: card.protectedMotifs ?? [],
		intentionalRepetitions: card.intentionalRepetitions ?? [],
		findings: contextualizedFindings,
	};
}

function authorProtectionFor(card: SceneCard, finding: Finding): string | undefined {
	const haystack = normalize(`${finding.patternId} ${finding.label} ${finding.snippet}`);
	const motifs = matchingProtectionTerms(card.protectedMotifs ?? [], haystack);
	const repetitions = matchingProtectionTerms(card.intentionalRepetitions ?? [], haystack);
	const notes: string[] = [];
	if (motifs.length) { notes.push(`protected motif: ${motifs.join(', ')}`); }
	if (repetitions.length) { notes.push(`intentional repetition: ${repetitions.join(', ')}`); }
	return notes.length ? notes.join(' · ') : undefined;
}

function matchingProtectionTerms(values: string[], haystack: string): string[] {
	return values.filter(value => {
		const needle = normalize(value);
		return needle.length >= 2 && haystack.includes(needle);
	});
}

function normalize(value: string): string {
	return value.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

// ─── Helpers: matching ──────────────────────────────────────────────────

function collectMatches(body: string, p: RiskPattern): { count: number; first?: RegExpMatchArray } {
	const re = new RegExp(p.regex.source, p.regex.flags.includes('g') ? p.regex.flags : p.regex.flags + 'g');
	let count = 0;
	let first: RegExpMatchArray | undefined;
	let m: RegExpExecArray | null;
	while ((m = re.exec(body)) !== null) {
		count += 1;
		if (!first) { first = m as unknown as RegExpMatchArray; }
		// Defensive guard against zero-width matches.
		if (m.index === re.lastIndex) { re.lastIndex++; }
	}
	return { count, first };
}

function literalFinding(p: RiskPattern, m: { count: number; first?: RegExpMatchArray }): Finding {
	const snippet = m.first ? snippetAround(m.first.input ?? '', (m.first as unknown as { index: number }).index, m.first[0].length) : p.label;
	const firstIdx = m.first ? ((m.first as unknown as { index: number }).index) : 0;
	const line = m.first ? lineOf(m.first.input ?? '', firstIdx) : 0;
	return {
		patternId: p.id, label: p.label,
		code: p.code, codeName: p.codeName,
		rationale: p.rationale,
		diegeticHint: p.diegeticHint,
		weight: p.weight, count: m.count,
		snippet, firstLine: line,
		severity: p.severity,
	};
}

function pushConcentrationCandidate(findings: Finding[], value: number, threshold: number, patternId: keyof typeof DENSITY_PATTERN_INFO, summary: string): void {
	if (value < threshold) { return; }
	const info = DENSITY_PATTERN_INFO[patternId];
	findings.push({
		patternId, label: info.label,
		code: info.code, codeName: info.codeName,
		rationale: info.rationale,
		weight: info.weight, count: 1,
		snippet: summary, firstLine: 0,
	});
}

function snippetAround(body: string, idx: number, len: number): string {
	const before = body.lastIndexOf('\n', Math.max(0, idx - 1));
	const after = body.indexOf('\n', idx + len);
	const start = Math.max(before === -1 ? 0 : before + 1, idx - 60);
	const end = Math.min(after === -1 ? body.length : after, idx + len + 60);
	let s = body.slice(start, end).replace(/\s+/g, ' ').trim();
	if (start > 0) { s = '… ' + s; }
	if (end < body.length) { s = s + ' …'; }
	return s;
}

function lineOf(body: string, idx: number): number {
	let line = 1;
	for (let i = 0; i < idx && i < body.length; i++) {
		if (body[i] === '\n') { line++; }
	}
	return line;
}

// ─── Helpers: text shapes ───────────────────────────────────────────────

function collectScenes(project: Project): SceneCard[] {
	const out: SceneCard[] = [];
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) { out.push(sc); }
		}
	}
	return out;
}

function resolveLang(project: Project, _bodies: string[]): string {
	const tag = project.language?.toLowerCase().split(/[-_]/)[0];
	if (tag === 'fr' || tag === 'en' || tag === 'es' || tag === 'de' || tag === 'it' || tag === 'pt') { return tag; }
	// Default to French when unset — the manuscript in this workspace is
	// French; English-language pattern banks are intentionally smaller and
	// shouldn't run on French prose.
	return 'fr';
}

function countWords(s: string): number {
	if (!s) { return 0; }
	const m = s.match(/[\p{L}\p{N}'’\-]+/gu);
	return m ? m.length : 0;
}

function splitSentences(s: string): string[] {
	if (!s) { return []; }
	return s
		.split(/(?<=[.!?])\s+(?=["“«\p{Lu}])/gu)
		.map(x => x.trim())
		.filter(x => x.length > 0);
}

function coefficientOfVariation(nums: number[]): number {
	if (nums.length === 0) { return 0; }
	const mean = nums.reduce((a, x) => a + x, 0) / nums.length;
	if (mean === 0) { return 0; }
	const variance = nums.reduce((a, x) => a + (x - mean) * (x - mean), 0) / nums.length;
	return Math.sqrt(variance) / mean;
}

// ─── Densities ──────────────────────────────────────────────────────────

function tokenize(s: string): string[] {
	if (!s) { return []; }
	const m = s.toLowerCase().match(/[\p{L}'’\-]+/gu);
	return m ?? [];
}

function computeDensities(body: string, wordCount: number) {
	const tokens = tokenize(body);
	let pivot = 0, abstractCount = 0, weak = 0, mentAdv = 0;
	for (const t of tokens) {
		if (PIVOT_NOUNS.has(t)) { pivot++; }
		if (ABSTRACT_TERMS.has(t) || endsWithAbstractSuffix(t)) { abstractCount++; }
		if (WEAK_VERBS.has(t)) { weak++; }
		if (isMentAdverb(t)) { mentAdv++; }
	}
	const per1k = (n: number) => wordCount > 0 ? (n * 1000) / wordCount : 0;
	return {
		pivotPer1k: per1k(pivot),
		abstractPer1k: per1k(abstractCount),
		weakVerbPer1k: per1k(weak),
		mentAdvPer1k: per1k(mentAdv),
	};
}

function endsWithAbstractSuffix(token: string): boolean {
	if (token.length < 5) { return false; }
	for (const suf of ABSTRACT_SUFFIXES) {
		if (token.endsWith(suf)) { return true; }
	}
	return false;
}

function isMentAdverb(token: string): boolean {
	if (!token.endsWith('ment')) { return false; }
	// Excluded functional words per the regex doc.
	if (token === 'comment' || token === 'seulement') { return false; }
	// Heuristic: must be > 5 chars to be plausibly an adverb (avoids "mémé"
	// style oddities). Real adverbs are typically 8+ chars.
	return token.length > 5;
}

function countTicOpeners(body: string): number {
	const re = TIC_OPENER_PATTERNS[0].regex;
	// Strip the global flag (which sticky-tracks lastIndex) and de-dupe to keep
	// `new RegExp` happy. Sentences are short so the cost of re-compiling per
	// sentence is negligible.
	const flags = Array.from(new Set(re.flags.replace(/g/g, '').split(''))).join('');
	const sentences = splitSentences(body);
	let count = 0;
	for (const s of sentences) {
		const local = new RegExp(re.source, flags || 'iu');
		if (local.test(s)) { count++; }
	}
	return count;
}
