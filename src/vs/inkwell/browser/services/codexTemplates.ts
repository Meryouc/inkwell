/*---------------------------------------------------------------------------------------------
 *  Inkwell — codex field templates.
 *
 *  Per-category, user-customizable list of fields that appear on every entry
 *  in that category. Persisted to `<project>/.inkwell/codex-templates.json`.
 *
 *  Each field maps to one frontmatter key. The user can:
 *    - hide a default field (its frontmatter is preserved but not edited)
 *    - delete a custom field
 *    - reorder fields
 *    - add new fields (text, textarea, select, chips, csv)
 *    - rename labels (the frontmatter key stays stable so existing data isn't lost)
 *
 *  Individual entries can also add one-off fields under the "extras" bag,
 *  stored as ordinary YAML keys on that entry.
 *--------------------------------------------------------------------------------------------*/

import type { Codex } from '../state/projectTypes.js';
import type { ManuscriptService } from './manuscriptService.js';

export type FieldType = 'text' | 'textarea' | 'select' | 'chips' | 'csv' | 'relations' | 'attributes';

export interface FieldSpec {
	/** Frontmatter key — snake_case. Stable identifier; do not rename. */
	key: string;
	/** User-visible label. Editable. */
	label: string;
	/** Input shape. */
	type: FieldType;
	/** Optional grouping for the tabs in the detail view. */
	group?: 'identity' | 'arc' | 'relations' | 'voice' | 'biography' | 'extra';
	/** Placeholder text inside the input. */
	placeholder?: string;
	/** Italic inline help under the field. */
	help?: string;
	/** Options for select/chips. */
	options?: string[];
	/** If true the field never renders even if data exists. (Soft delete.) */
	hidden?: boolean;
	/** Built-in fields cannot be deleted — only hidden. */
	builtin?: boolean;
	/** Number of rows for textarea. */
	rows?: number;
}

export type CodexCategory = keyof Codex;

export type CodexTemplates = Record<CodexCategory, FieldSpec[]>;

// ─── Defaults ─────────────────────────────────────────────────────────

const ARC_TYPES = ['positive', 'flat', 'disillusionment', 'fall', 'corruption'];
const LIE_SYMPTOMS = ['Fear', 'Extreme hurt', 'Inability to forgive', 'Guilt', 'Horrible secrets', 'Shame'];

const CHARACTER_DEFAULTS: FieldSpec[] = [
	{ key: 'role', label: 'Role', type: 'text', group: 'identity', placeholder: 'e.g. protagonist, mentor, antagonist', builtin: true },
	{ key: 'subtitle', label: 'Subtitle', type: 'text', group: 'identity', placeholder: 'One-line summary', builtin: true },
	{ key: 'aliases', label: 'Aliases', type: 'csv', group: 'identity', placeholder: 'comma, separated, aliases', builtin: true },

	{ key: 'lie', label: 'Lie', type: 'textarea', group: 'arc', rows: 2,
		placeholder: 'The mistaken belief that drives the character at the start.', builtin: true },
	{ key: 'lie_provisos', label: 'Lie provisos', type: 'textarea', group: 'arc', rows: 2,
		help: 'Weiland: the Lie that is only true when…', builtin: true },
	{ key: 'lie_symptoms', label: 'Lie symptoms', type: 'chips', group: 'arc', options: LIE_SYMPTOMS, builtin: true },
	{ key: 'truth', label: 'Truth', type: 'textarea', group: 'arc', rows: 2,
		placeholder: 'What the character must learn.', builtin: true },
	{ key: 'want', label: 'Want', type: 'textarea', group: 'arc', rows: 2,
		placeholder: 'External, conscious goal.', builtin: true },
	{ key: 'real_want', label: 'Real want', type: 'textarea', group: 'arc', rows: 2,
		help: 'S. Bell: what they really want underneath the stated want.', builtin: true },
	{ key: 'need', label: 'Need', type: 'textarea', group: 'arc', rows: 2,
		placeholder: 'Internal, often unconscious necessity.', builtin: true },
	{ key: 'need_psychological', label: 'Need (psychological)', type: 'textarea', group: 'arc', rows: 2,
		help: 'Truby: heal himself.', builtin: true },
	{ key: 'need_moral', label: 'Need (moral)', type: 'textarea', group: 'arc', rows: 2,
		help: 'Truby: stop hurting others.', builtin: true },
	{ key: 'ghost', label: 'Ghost', type: 'textarea', group: 'arc', rows: 2,
		placeholder: 'Past event that haunts.', builtin: true },
	{ key: 'wound', label: 'Wound', type: 'textarea', group: 'arc', rows: 2,
		placeholder: 'The injury underneath the Lie.', builtin: true },
	{ key: 'arc_type', label: 'Arc type', type: 'select', group: 'arc', options: ARC_TYPES, builtin: true },
	{ key: 'characteristic_moment', label: 'Characteristic moment', type: 'textarea', group: 'arc', rows: 2,
		placeholder: 'The early scene that shows exactly who the character is.', builtin: true },
	{ key: 'inner_lion', label: 'Inner lion', type: 'textarea', group: 'arc', rows: 2,
		help: 'J.S. Bell: what makes this character ROAR.', builtin: true },
	{ key: 'edge', label: 'Edge', type: 'textarea', group: 'arc', rows: 2,
		help: 'Bingham: the unpredictable kink that distinguishes this character from the genre default.', builtin: true },

	{ key: 'attributes', label: 'Attributes', type: 'attributes', group: 'identity',
		help: 'Free-form key/value bag (hair, eyes, occupation, …).', builtin: true },
	{ key: 'relations', label: 'Relations', type: 'relations', group: 'relations',
		help: 'Typed edges to other codex entries.', builtin: true },
];

const PLACE_DEFAULTS: FieldSpec[] = [
	{ key: 'role', label: 'Role', type: 'text', group: 'identity', placeholder: 'e.g. capital, refuge, threshold', builtin: true },
	{ key: 'subtitle', label: 'Subtitle', type: 'text', group: 'identity', placeholder: 'One-line summary', builtin: true },
	{ key: 'aliases', label: 'Aliases', type: 'csv', group: 'identity', builtin: true },
	{ key: 'attributes', label: 'Attributes', type: 'attributes', group: 'identity',
		help: 'Free-form key/value (climate, era, mood, …).', builtin: true },
	{ key: 'relations', label: 'Relations', type: 'relations', group: 'relations', builtin: true },
];

const ITEM_DEFAULTS: FieldSpec[] = [
	{ key: 'role', label: 'Role', type: 'text', group: 'identity', placeholder: 'e.g. macguffin, talisman, weapon', builtin: true },
	{ key: 'subtitle', label: 'Subtitle', type: 'text', group: 'identity', builtin: true },
	{ key: 'aliases', label: 'Aliases', type: 'csv', group: 'identity', builtin: true },
	{ key: 'attributes', label: 'Attributes', type: 'attributes', group: 'identity', builtin: true },
	{ key: 'relations', label: 'Relations', type: 'relations', group: 'relations', builtin: true },
];

const LORE_DEFAULTS: FieldSpec[] = [
	{ key: 'subtitle', label: 'Subtitle', type: 'text', group: 'identity', builtin: true },
	{ key: 'aliases', label: 'Aliases', type: 'csv', group: 'identity', builtin: true },
	{ key: 'attributes', label: 'Attributes', type: 'attributes', group: 'identity', builtin: true },
	{ key: 'relations', label: 'Relations', type: 'relations', group: 'relations', builtin: true },
];

const FACTION_DEFAULTS: FieldSpec[] = [
	{ key: 'role', label: 'Role', type: 'text', group: 'identity', builtin: true },
	{ key: 'subtitle', label: 'Subtitle', type: 'text', group: 'identity', builtin: true },
	{ key: 'aliases', label: 'Aliases', type: 'csv', group: 'identity', builtin: true },
	{ key: 'attributes', label: 'Attributes', type: 'attributes', group: 'identity', builtin: true },
	{ key: 'relations', label: 'Relations', type: 'relations', group: 'relations', builtin: true },
];

const SYMBOL_DEFAULTS: FieldSpec[] = [
	{ key: 'subtitle', label: 'Subtitle', type: 'text', group: 'identity', builtin: true },
	{ key: 'attributes', label: 'Attributes', type: 'attributes', group: 'identity', builtin: true },
	{ key: 'relations', label: 'Relations', type: 'relations', group: 'relations', builtin: true },
];

const ARGUMENT_DEFAULTS: FieldSpec[] = [
	{ key: 'subtitle', label: 'Premise', type: 'text', group: 'identity',
		placeholder: 'The one-line moral premise this entry argues.', builtin: true },
	{ key: 'attributes', label: 'Attributes', type: 'attributes', group: 'identity', builtin: true },
	{ key: 'relations', label: 'Relations', type: 'relations', group: 'relations', builtin: true },
];

export const DEFAULT_TEMPLATES: CodexTemplates = {
	characters: CHARACTER_DEFAULTS,
	places: PLACE_DEFAULTS,
	items: ITEM_DEFAULTS,
	lore: LORE_DEFAULTS,
	factions: FACTION_DEFAULTS,
	symbols: SYMBOL_DEFAULTS,
	arguments: ARGUMENT_DEFAULTS,
};

// ─── Persistence ───────────────────────────────────────────────────────

const TEMPLATES_PATH = '.inkwell/codex-templates.json';

export async function loadTemplates(service: ManuscriptService): Promise<CodexTemplates> {
	const fa = service.adapter;
	const abs = fa.join(service.projectRoot, TEMPLATES_PATH);
	try {
		if (!(await fa.exists(abs))) { return cloneDefaults(); }
		const raw = await fa.readText(abs);
		const parsed = JSON.parse(raw) as Partial<CodexTemplates>;
		return mergeWithDefaults(parsed);
	} catch {
		return cloneDefaults();
	}
}

export async function saveTemplates(service: ManuscriptService, templates: CodexTemplates): Promise<void> {
	const fa = service.adapter;
	const dir = fa.join(service.projectRoot, '.inkwell');
	if (!(await fa.exists(dir))) { await fa.mkdir(dir); }
	const abs = fa.join(service.projectRoot, TEMPLATES_PATH);
	await fa.writeText(abs, JSON.stringify(templates, null, 2));
}

function cloneDefaults(): CodexTemplates {
	return JSON.parse(JSON.stringify(DEFAULT_TEMPLATES));
}

/**
 * Merge a saved templates file with the defaults — preserves user reorder /
 * hide / rename / additions while ensuring any new builtin defaults that
 * weren't in the saved file get appended at the bottom.
 */
function mergeWithDefaults(saved: Partial<CodexTemplates>): CodexTemplates {
	const out = cloneDefaults();
	for (const cat of Object.keys(out) as CodexCategory[]) {
		const savedFields = saved[cat];
		if (!Array.isArray(savedFields)) { continue; }
		const defaultByKey = new Map(out[cat].map(f => [f.key, f]));
		const merged: FieldSpec[] = [];
		const seen = new Set<string>();
		for (const f of savedFields) {
			if (!f || typeof f.key !== 'string') { continue; }
			const dflt = defaultByKey.get(f.key);
			merged.push(dflt ? { ...dflt, ...f, builtin: true } : { ...f, builtin: false });
			seen.add(f.key);
		}
		// Append any defaults the saved file didn't mention.
		for (const f of out[cat]) {
			if (!seen.has(f.key)) { merged.push(f); }
		}
		out[cat] = merged;
	}
	return out;
}

// ─── Helpers used by the detail view ───────────────────────────────────

export function getVisibleFields(template: FieldSpec[]): FieldSpec[] {
	return template.filter(f => !f.hidden);
}

export function fieldsByGroup(template: FieldSpec[]): Record<NonNullable<FieldSpec['group']>, FieldSpec[]> {
	const groups: Record<string, FieldSpec[]> = {
		identity: [], arc: [], relations: [], voice: [], biography: [], extra: [],
	};
	for (const f of template) {
		if (f.hidden) { continue; }
		const g = f.group ?? 'extra';
		(groups[g] ?? (groups[g] = [])).push(f);
	}
	return groups as Record<NonNullable<FieldSpec['group']>, FieldSpec[]>;
}

const BUILTIN_FRONTMATTER_KEYS = new Set<string>([
	'name', 'role', 'subtitle', 'aliases',
	'lie', 'lie_provisos', 'lie_symptoms', 'truth', 'want', 'real_want',
	'need', 'need_psychological', 'need_moral', 'ghost', 'wound',
	'arc_type', 'characteristic_moment', 'inner_lion', 'edge',
	// Series-mode fields — handled by the canon toggle, never shown as extras.
	'canon', 'book_scope',
]);

/**
 * Given an entry's raw frontmatter, return the keys that aren't covered by the
 * known builtin slots (or attributes/relations) — these are the "extras" that
 * users can edit as one-off per-entry fields.
 */
export function extraEntryKeys(frontmatter: Record<string, unknown>, template: FieldSpec[]): string[] {
	const known = new Set(BUILTIN_FRONTMATTER_KEYS);
	for (const f of template) { known.add(f.key); }
	// Pre-existing per-entry conventions kept out of "extras".
	const reserved = new Set(['attributes', 'biography']);
	return Object.keys(frontmatter)
		.filter(k => !known.has(k) && !reserved.has(k) && !k.startsWith('rel_'));
}
