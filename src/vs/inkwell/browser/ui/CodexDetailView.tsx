/*---------------------------------------------------------------------------------------------
 *  Inkwell — full-page codex detail view.
 *
 *  Replaces the old CodexDetailModal. Lives inside the .main pane (not as a
 *  modal overlay). Renders fields from a per-category template loaded via the
 *  `codexTemplates` service, plus any per-entry "extras" the user has added.
 *
 *  Two UI surfaces:
 *    - Detail view: the writer fills in field values for the active entry.
 *    - Template editor: a "Customize fields" panel that lets the writer
 *      reorder / hide / rename / add fields for the whole category.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext, Codex, CodexEntry, Frontmatter } from '../state/ProjectContext.js';
import { extractSoloVoice, SoloLine } from '../services/soloVoice.js';
import { computeVoiceProfile, VoiceProfile } from '../services/voiceFingerprint.js';
import { confirm, prompt } from './Dialogs.js';
import { X } from './icons.js';
import { CodexAiFillDialog } from './CodexAiFillDialog.js';
import {
	loadTemplates, saveTemplates,
	type CodexTemplates, type FieldSpec, type FieldType,
	extraEntryKeys,
} from '../services/codexTemplates.js';

interface Props {
	entry: { path: string; category: keyof Codex };
	onClose: () => void;
}

type TabKey = 'identity' | 'arc' | 'relations' | 'voice' | 'fingerprint' | 'biography';

export function CodexDetailView({ entry, onClose }: Props) {
	const { project, service, updateCodexEntry, deleteFile } = useProjectContext();

	const live: CodexEntry | null = React.useMemo(() => {
		if (!project) { return null; }
		const list = project.codex[entry.category];
		return list.find(e => e.path === entry.path) ?? null;
	}, [project, entry]);

	// Templates load asynchronously; default to nothing until loaded so we
	// never render stale schema.
	const [templates, setTemplates] = React.useState<CodexTemplates | null>(null);
	React.useEffect(() => {
		if (!service) { return; }
		loadTemplates(service).then(setTemplates).catch(() => setTemplates(null));
	}, [service]);

	const template = templates?.[entry.category] ?? [];

	// Live frontmatter as a flat dictionary. Initialised from the entry, mutated
	// in state, persisted on Save.
	const [values, setValues] = React.useState<Record<string, FieldValue>>({});
	const [name, setName] = React.useState('');
	const [biography, setBiography] = React.useState('');
	const [relations, setRelations] = React.useState<Array<{ to: string; kind: string }>>([]);
	const [attributes, setAttributes] = React.useState<Array<[string, string]>>([]);
	const [extras, setExtras] = React.useState<Array<{ key: string; value: string }>>([]);
	const [canon, setCanon] = React.useState(false);
	const [tab, setTab] = React.useState<TabKey>('identity');
	const [saving, setSaving] = React.useState(false);
	const [showTemplateEditor, setShowTemplateEditor] = React.useState(false);
	const [showAiFill, setShowAiFill] = React.useState(false);

	// Initial population whenever the entry changes.
	React.useEffect(() => {
		if (!live) { return; }
		setName(live.name);
		setBiography(live.biography ?? '');
		setRelations(live.relations ?? []);
		setAttributes(Object.entries(live.attributes ?? {}));
		setCanon(!!live.canon);
		const next: Record<string, FieldValue> = {};
		// Project canonical fields back into the flat dictionary.
		next.role = live.role ?? '';
		next.subtitle = live.subtitle ?? '';
		next.aliases = live.aliases ?? [];
		next.lie = live.lie ?? '';
		next.lie_provisos = live.lieProvisos ?? '';
		next.lie_symptoms = live.lieSymptoms ?? [];
		next.truth = live.truth ?? '';
		next.want = live.want ?? '';
		next.real_want = live.realWant ?? '';
		next.need = live.need ?? '';
		next.need_psychological = live.needPsychological ?? '';
		next.need_moral = live.needMoral ?? '';
		next.ghost = live.ghost ?? '';
		next.wound = live.wound ?? '';
		next.arc_type = live.arcType ?? '';
		next.characteristic_moment = live.characteristicMoment ?? '';
		next.inner_lion = live.innerLion ?? '';
		next.edge = live.edge ?? '';
		setValues(next);
		setExtras([]);
	}, [live]);

	// Read existing per-entry extras out of the raw frontmatter on the .md file.
	// This runs after the template is loaded so we know which keys are template-driven.
	React.useEffect(() => {
		if (!service || !live || !templates) { return; }
		let cancelled = false;
		(async () => {
			try {
				const raw = await service.adapter.readText(entry.path);
				const { parseFrontmatter } = await import('../services/frontmatter.js');
				const { frontmatter } = parseFrontmatter(raw);
				if (cancelled) { return; }
				const extraKeys = extraEntryKeys(frontmatter as Record<string, unknown>, template);
				const list: Array<{ key: string; value: string }> = [];
				for (const k of extraKeys) {
					const v = (frontmatter as Record<string, unknown>)[k];
					list.push({ key: k, value: Array.isArray(v) ? v.join(', ') : String(v ?? '') });
				}
				setExtras(list);
			} catch { /* skip */ }
		})();
		return () => { cancelled = true; };
		// template is a derived ref into templates; re-run when entry path or
		// the template snapshot changes.
	}, [service, live, templates, entry.path, template]);

	const allEntries = React.useMemo(() => {
		if (!project) { return [] as string[]; }
		return [
			...project.codex.characters, ...project.codex.places, ...project.codex.items,
			...project.codex.lore, ...project.codex.factions, ...project.codex.symbols, ...project.codex.arguments,
		].map(e => e.name).filter(n => n !== live?.name).sort();
	}, [project, live]);

	if (!live || !templates) {
		return (
			<div className="codex-detail">
				<div className="codex-detail-h">
					<button className="codex-back" onClick={onClose} aria-label="Back">← Back</button>
				</div>
				<div className="codex-detail-body" style={{ padding: 40 }}>
					{!live ? 'Entry not found — it may have been moved or deleted.' : 'Loading template…'}
				</div>
			</div>
		);
	}

	const groups = groupFields(template);

	const onSave = async () => {
		setSaving(true);
		try {
			const fm: Frontmatter = { name } as Frontmatter;
			if (canon) { (fm as Record<string, unknown>).canon = true; }
			for (const f of template) {
				if (f.hidden || f.type === 'relations') { continue; }
				if (f.type === 'attributes') { continue; }
				const v = values[f.key];
				if (v === undefined || v === null) { continue; }
				if (Array.isArray(v)) {
					if (v.length > 0) { (fm as Record<string, unknown>)[f.key] = v; }
				} else if (typeof v === 'string') {
					if (v.trim().length > 0) { (fm as Record<string, unknown>)[f.key] = v; }
				} else {
					(fm as Record<string, unknown>)[f.key] = v;
				}
			}
			for (const [k, v] of attributes) {
				if (k && v) { (fm as Record<string, unknown>)[k.trim()] = v; }
			}
			for (const r of relations) {
				if (r.to && r.kind) { (fm as Record<string, unknown>)[`rel_${r.to.replace(/\s+/g, '_')}`] = r.kind; }
			}
			for (const e of extras) {
				if (!e.key) { continue; }
				const k = e.key.trim();
				if (!k) { continue; }
				// Heuristic: split values containing commas → array; otherwise keep as string.
				if (e.value.includes(',')) {
					(fm as Record<string, unknown>)[k] = e.value.split(',').map(s => s.trim()).filter(Boolean);
				} else {
					(fm as Record<string, unknown>)[k] = e.value;
				}
			}
			await updateCodexEntry(entry.path, fm, biography);
			onClose();
		} finally {
			setSaving(false);
		}
	};

	const onDelete = async () => {
		if (!await confirm(`Move codex entry "${name}" to Trash? It can be recovered from the project .inkwell/trash folder.`, { confirmLabel: 'Move to Trash', danger: true })) { return; }
		await deleteFile(entry.path);
		onClose();
	};

	const updateTemplate = async (next: FieldSpec[]) => {
		if (!service || !templates) { return; }
		const merged: CodexTemplates = { ...templates, [entry.category]: next };
		setTemplates(merged);
		await saveTemplates(service, merged);
	};

	const setValue = (key: string, v: FieldValue) => setValues(s => ({ ...s, [key]: v }));

	return (
		<div className="codex-detail">
			<div className="codex-detail-h">
				<button className="codex-back" onClick={onClose} title="Back to previous view" aria-label="Back">← Back</button>
				<div className="codex-detail-meta">
					<div className="label">{entry.category}</div>
					<input
						className="codex-name-input"
						value={name}
						onChange={e => setName(e.target.value)}
						placeholder="Name"
					/>
				</div>
				<div className="spacer" />
				{project?.series && (
					<button
						className={'btn ghost canon-toggle' + (canon ? ' on' : '')}
						onClick={() => setCanon(v => !v)}
						title={canon
							? 'Canon: locked, applies to every book in the series'
							: 'WIP: applies to the current book only — promote to canon when ready'}
					>
						{canon ? '◆ Canon' : '◇ WIP'}
					</button>
				)}
				<button className="btn ghost" onClick={() => setShowAiFill(true)} title="Generate field values from a brief description using your configured AI provider">
					✨ Fill with AI…
				</button>
				<button className="btn ghost" onClick={() => setShowTemplateEditor(true)} title="Customize the fields shown for this category">
					Customize fields…
				</button>
				<button className="btn ghost" onClick={onDelete} title="Delete this entry">Delete</button>
				<button className="btn primary" onClick={onSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
			</div>

			<div className="codex-detail-tabs">
				{(['identity', 'arc', 'relations', 'voice', 'fingerprint', 'biography'] as TabKey[]).map(t => {
					if (t === 'voice' || t === 'fingerprint') {
						// Only meaningful for characters.
						if (entry.category !== 'characters') { return null; }
					}
					if (t === 'arc') {
						// Arc tab is only useful when at least one arc field is visible.
						if (!groups.arc.length) { return null; }
					}
					return (
						<button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
							{t === 'identity' ? 'Identity' : t === 'arc' ? 'Arc Spine' : t === 'relations' ? 'Relations' : t === 'voice' ? 'Solo Voice' : t === 'fingerprint' ? 'Voice Fingerprint' : 'Biography'}
						</button>
					);
				})}
			</div>

			<div className="codex-detail-body">
				{tab === 'identity' && (
					<>
						{groups.identity.map(f => (
							<FieldRow key={f.key} field={f} value={values[f.key]} onChange={v => setValue(f.key, v)}
								attributes={attributes} setAttributes={setAttributes} />
						))}
						<ExtrasEditor extras={extras} setExtras={setExtras} />
					</>
				)}
				{tab === 'arc' && (
					<>
						<div className="arc-explain">
							The full arc spine: belief vs truth, conscious want vs unconscious need, plus
							the wound and provisos that lock the character into the lie.
						</div>
						{groups.arc.map(f => (
							<FieldRow key={f.key} field={f} value={values[f.key]} onChange={v => setValue(f.key, v)}
								attributes={attributes} setAttributes={setAttributes} />
						))}
					</>
				)}
				{tab === 'relations' && (
					<RelationsEditor relations={relations} setRelations={setRelations} allEntries={allEntries} />
				)}
				{tab === 'voice' && <SoloVoiceTab character={live} />}
				{tab === 'fingerprint' && <VoiceFingerprintTab character={live} />}
				{tab === 'biography' && (
					<textarea
						className="codex-biography"
						value={biography}
						onChange={e => setBiography(e.target.value)}
						placeholder="Write a prose biography. This is the body of the codex .md file."
						rows={24}
					/>
				)}
			</div>

			{showTemplateEditor && (
				<TemplateEditor
					category={entry.category}
					fields={template}
					onClose={() => setShowTemplateEditor(false)}
					onSave={async (next) => { await updateTemplate(next); setShowTemplateEditor(false); }}
				/>
			)}
			{showAiFill && (
				<CodexAiFillDialog
					category={entry.category}
					template={template}
					currentValues={values as Record<string, string | string[] | undefined>}
					currentName={name}
					currentBiography={biography}
					onClose={() => setShowAiFill(false)}
					onApply={({ values: next, biography: bio, name: newName }) => {
						setValues(prev => {
							const merged = { ...prev };
							for (const [k, v] of Object.entries(next)) {
								merged[k] = v as FieldValue;
							}
							return merged;
						});
						if (newName) { setName(newName); }
						if (bio) { setBiography(bio); }
					}}
				/>
			)}
		</div>
	);
}

// ─── Field renderer ──────────────────────────────────────────────────────

type FieldValue = string | string[] | undefined;

function FieldRow({
	field, value, onChange, attributes, setAttributes,
}: {
	field: FieldSpec;
	value: FieldValue;
	onChange: (v: FieldValue) => void;
	attributes: Array<[string, string]>;
	setAttributes: React.Dispatch<React.SetStateAction<Array<[string, string]>>>;
}) {
	if (field.type === 'attributes') {
		return (
			<div className="codex-row">
				<div className="codex-row-label">{field.label}</div>
				<div className="codex-row-input">
					{field.help && <div className="field-help">{field.help}</div>}
					{attributes.map((row, i) => (
						<div key={i} className="attr-row">
							<input value={row[0]}
								onChange={e => setAttributes(a => a.map((r, j) => j === i ? [e.target.value, r[1]] : r))}
								placeholder="key" />
							<input value={row[1]}
								onChange={e => setAttributes(a => a.map((r, j) => j === i ? [r[0], e.target.value] : r))}
								placeholder="value" />
							<button className="attr-remove" onClick={() => setAttributes(a => a.filter((_, j) => j !== i))} title="Remove">–</button>
						</div>
					))}
					<button className="btn ghost" onClick={() => setAttributes(a => [...a, ['', '']])}>+ Add attribute</button>
				</div>
			</div>
		);
	}

	if (field.type === 'select') {
		const s = (typeof value === 'string' ? value : '') || '';
		return (
			<div className="codex-row">
				<div className="codex-row-label">{field.label}</div>
				<div className="codex-row-input">
					<select value={s} onChange={e => onChange(e.target.value)}>
						<option value="">— pick —</option>
						{(field.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
					</select>
					{field.help && <div className="field-help">{field.help}</div>}
				</div>
			</div>
		);
	}

	if (field.type === 'chips') {
		const arr = Array.isArray(value) ? value : [];
		return (
			<div className="codex-row">
				<div className="codex-row-label">{field.label}</div>
				<div className="codex-row-input">
					<div className="char-chips">
						{(field.options ?? []).map(opt => {
							const on = arr.includes(opt);
							return (
								<button key={opt} className={'chip-toggle' + (on ? ' on' : '')}
									onClick={() => onChange(on ? arr.filter(x => x !== opt) : [...arr, opt])}>{opt}</button>
							);
						})}
					</div>
					{field.help && <div className="field-help">{field.help}</div>}
				</div>
			</div>
		);
	}

	if (field.type === 'csv') {
		const s = Array.isArray(value) ? value.join(', ') : (value ?? '');
		return (
			<div className="codex-row">
				<div className="codex-row-label">{field.label}</div>
				<div className="codex-row-input">
					<input value={s} onChange={e => onChange(e.target.value.split(',').map(x => x.trim()).filter(Boolean))}
						placeholder={field.placeholder ?? 'comma, separated, values'} />
					{field.help && <div className="field-help">{field.help}</div>}
				</div>
			</div>
		);
	}

	if (field.type === 'textarea') {
		const s = (typeof value === 'string' ? value : '') || '';
		return (
			<div className="codex-row">
				<div className="codex-row-label">{field.label}</div>
				<div className="codex-row-input">
					<textarea value={s} onChange={e => onChange(e.target.value)}
						placeholder={field.placeholder} rows={field.rows ?? 3} />
					{field.help && <div className="field-help">{field.help}</div>}
				</div>
			</div>
		);
	}

	// 'text' (default)
	const s = (typeof value === 'string' ? value : '') || '';
	return (
		<div className="codex-row">
			<div className="codex-row-label">{field.label}</div>
			<div className="codex-row-input">
				<input value={s} onChange={e => onChange(e.target.value)} placeholder={field.placeholder} />
				{field.help && <div className="field-help">{field.help}</div>}
			</div>
		</div>
	);
}

// ─── Per-entry extras ────────────────────────────────────────────────────

function ExtrasEditor({
	extras, setExtras,
}: {
	extras: Array<{ key: string; value: string }>;
	setExtras: React.Dispatch<React.SetStateAction<Array<{ key: string; value: string }>>>;
}) {
	const onAdd = async () => {
		const key = await prompt('Field name', '');
		if (!key) { return; }
		const slug = key.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
		if (!slug) { return; }
		setExtras(e => [...e, { key: slug, value: '' }]);
	};
	return (
		<div className="codex-extras">
			<div className="attr-h">Per-entry fields</div>
			<div className="field-help" style={{ marginBottom: 8 }}>
				One-off fields just for this entry. Use <strong>Customize fields…</strong> instead if every
				entry in this category should have the field.
			</div>
			{extras.map((row, i) => (
				<div key={i} className="attr-row">
					<input value={row.key}
						onChange={e => setExtras(es => es.map((r, j) => j === i ? { ...r, key: e.target.value } : r))}
						placeholder="field_name" />
					<input value={row.value}
						onChange={e => setExtras(es => es.map((r, j) => j === i ? { ...r, value: e.target.value } : r))}
						placeholder="value" />
					<button className="attr-remove" onClick={() => setExtras(es => es.filter((_, j) => j !== i))} title="Remove">–</button>
				</div>
			))}
			<button className="btn ghost" onClick={onAdd}>+ Add field</button>
		</div>
	);
}

// ─── Relations ───────────────────────────────────────────────────────────

function RelationsEditor({
	relations, setRelations, allEntries,
}: {
	relations: Array<{ to: string; kind: string }>;
	setRelations: React.Dispatch<React.SetStateAction<Array<{ to: string; kind: string }>>>;
	allEntries: string[];
}) {
	return (
		<>
			<div className="arc-explain">
				Typed edges to other codex entries (e.g. <em>half-brother</em>, <em>mentor</em>,
				<em> former lover</em>, <em>ruled by</em>). The relations graph visualises them.
			</div>
			{relations.map((r, i) => (
				<div key={i} className="attr-row">
					<select value={r.to} onChange={e => setRelations(rs => rs.map((x, j) => j === i ? { ...x, to: e.target.value } : x))}>
						<option value="">— pick entry —</option>
						{allEntries.map(n => <option key={n} value={n}>{n}</option>)}
					</select>
					<input value={r.kind} onChange={e => setRelations(rs => rs.map((x, j) => j === i ? { ...x, kind: e.target.value } : x))}
						placeholder="kind (e.g. half-brother)" />
					<button className="attr-remove" onClick={() => setRelations(rs => rs.filter((_, j) => j !== i))} title="Remove">–</button>
				</div>
			))}
			<button className="btn ghost" onClick={() => setRelations(r => [...r, { to: '', kind: '' }])}>+ Add relation</button>
		</>
	);
}

// ─── Template editor (full-page overlay) ────────────────────────────────

function TemplateEditor({
	category, fields, onClose, onSave,
}: {
	category: keyof Codex;
	fields: FieldSpec[];
	onClose: () => void;
	onSave: (next: FieldSpec[]) => Promise<void>;
}) {
	const [draft, setDraft] = React.useState<FieldSpec[]>(() => fields.map(f => ({ ...f })));

	const move = (i: number, delta: number) => {
		setDraft(d => {
			const next = [...d];
			const j = i + delta;
			if (j < 0 || j >= next.length) { return d; }
			[next[i], next[j]] = [next[j], next[i]];
			return next;
		});
	};

	const updateField = (i: number, patch: Partial<FieldSpec>) => {
		setDraft(d => d.map((f, j) => j === i ? { ...f, ...patch } : f));
	};

	const removeField = (i: number) => {
		setDraft(d => d[i].builtin
			? d.map((f, j) => j === i ? { ...f, hidden: true } : f)
			: d.filter((_, j) => j !== i));
	};

	const restoreField = (i: number) => updateField(i, { hidden: false });

	const addField = async () => {
		const label = await prompt('Field label', '');
		if (!label) { return; }
		const key = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
		if (!key || draft.some(f => f.key === key)) { return; }
		setDraft(d => [...d, { key, label, type: 'text', group: 'identity' }]);
	};

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
				<div className="mh">
					<div className="label">Customize fields · {category}</div>
					<h2>Field template</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body" style={{ maxHeight: '70vh' }}>
					<div className="field-help" style={{ marginBottom: 12 }}>
						These fields appear on every <strong>{category}</strong> entry. Built-in fields can be
						hidden but not deleted (the underlying data is preserved). Custom fields can be removed.
					</div>
					<div className="template-list">
						{draft.map((f, i) => (
							<div key={f.key} className={'template-row' + (f.hidden ? ' hidden' : '')}>
								<div className="template-row-handle">
									<button onClick={() => move(i, -1)} title="Move up" disabled={i === 0}>↑</button>
									<button onClick={() => move(i, 1)} title="Move down" disabled={i === draft.length - 1}>↓</button>
								</div>
								<div className="template-row-fields">
									<input value={f.label}
										onChange={e => updateField(i, { label: e.target.value })}
										placeholder="Label" />
									<select value={f.type} onChange={e => updateField(i, { type: e.target.value as FieldType })} disabled={f.builtin}>
										{['text', 'textarea', 'csv', 'select', 'chips'].map(t => <option key={t} value={t}>{t}</option>)}
									</select>
									<select value={f.group ?? 'identity'} onChange={e => updateField(i, { group: e.target.value as FieldSpec['group'] })}>
										<option value="identity">Identity tab</option>
										<option value="arc">Arc Spine tab</option>
										<option value="relations">Relations tab</option>
										<option value="biography">Biography tab</option>
									</select>
									<span className="template-row-key" title="Frontmatter key — stable">{f.key}</span>
								</div>
								<div className="template-row-actions">
									{f.hidden
										? <button className="btn ghost" onClick={() => restoreField(i)}>Restore</button>
										: <button className="btn ghost" onClick={() => removeField(i)} title={f.builtin ? 'Hide' : 'Delete'}>
											{f.builtin ? 'Hide' : 'Delete'}
										</button>}
								</div>
							</div>
						))}
					</div>
					<button className="btn ghost" style={{ marginTop: 12 }} onClick={addField}>+ Add field</button>
				</div>
				<div className="modal-footer">
					<div className="spacer" />
					<button className="btn" onClick={onClose}>Cancel</button>
					<button className="btn primary" onClick={() => onSave(draft)}>Save template</button>
				</div>
			</div>
		</div>
	);
}

// ─── Tabs reused from the old modal ──────────────────────────────────────

function SoloVoiceTab({ character }: { character: CodexEntry }) {
	const { project, service } = useProjectContext();
	const [lines, setLines] = React.useState<SoloLine[]>([]);
	const [busy, setBusy] = React.useState(false);
	const [filter, setFilter] = React.useState<'all' | 'explicit' | 'inferred'>('all');

	React.useEffect(() => {
		if (!project || !service || character.category !== 'characters') { return; }
		setBusy(true);
		extractSoloVoice(project, service.adapter, character)
			.then(setLines)
			.catch(() => setLines([]))
			.finally(() => setBusy(false));
	}, [project, service, character]);

	if (character.category !== 'characters') {
		return <div className="arc-explain" style={{ fontStyle: 'italic' }}>Solo Voice only applies to characters.</div>;
	}

	const shown = lines.filter(l => filter === 'all' || l.attribution === filter);

	return (
		<>
			<div className="arc-explain">
				Every line attributed to <strong>{character.name}</strong>, in order. Read straight through
				to catch lines that don't sound like the same person.
			</div>
			<div className="solo-voice-stats">
				{(['all', 'explicit', 'inferred'] as const).map(f => (
					<button key={f} className={'chip-toggle' + (filter === f ? ' on' : '')} onClick={() => setFilter(f)}>
						{f[0].toUpperCase() + f.slice(1)} ({f === 'all' ? lines.length : lines.filter(l => l.attribution === f).length})
					</button>
				))}
			</div>
			{busy && <div style={{ color: 'var(--ink-mute)', padding: '12px 0' }}>Extracting dialogue…</div>}
			{!busy && shown.length === 0 && (
				<div style={{ color: 'var(--ink-mute)', padding: '12px 0', fontStyle: 'italic' }}>
					No attributed lines found for this character.
				</div>
			)}
			<div className="solo-voice-list">
				{shown.map((l, i) => (
					<div key={i} className={'solo-voice-line solo-' + l.attribution}>
						<div className="solo-voice-text">"{l.text}"</div>
						<div className="solo-voice-meta">
							<span className="solo-voice-scene">{l.sceneTitle}</span>
							<span className="solo-voice-tag">{l.attribution}</span>
						</div>
					</div>
				))}
			</div>
		</>
	);
}

function VoiceFingerprintTab({ character }: { character: CodexEntry }) {
	const { project, service } = useProjectContext();
	const [profile, setProfile] = React.useState<VoiceProfile | null>(null);
	const [busy, setBusy] = React.useState(false);
	const [error, setError] = React.useState<string | null>(null);

	const run = React.useCallback(async () => {
		if (!project || !service || character.category !== 'characters') { return; }
		setBusy(true); setError(null);
		try { setProfile(await computeVoiceProfile(project, service.adapter, character)); }
		catch (e) { setError(e instanceof Error ? e.message : String(e)); }
		finally { setBusy(false); }
	}, [project, service, character]);

	React.useEffect(() => { run(); }, [run]);

	if (character.category !== 'characters') {
		return <div className="arc-explain" style={{ fontStyle: 'italic' }}>Voice Fingerprint only applies to characters.</div>;
	}
	if (busy && !profile) { return <div style={{ color: 'var(--ink-mute)' }}>Computing voice fingerprint…</div>; }
	if (error) { return <div style={{ color: 'var(--warn-red)' }}>Could not compute: {error}</div>; }
	if (!profile) { return <div style={{ color: 'var(--ink-mute)' }}>No dialogue lines attributed to this character.</div>; }

	return (
		<>
			<div className="arc-explain">
				Statistical sketch of how <strong>{character.name}</strong> speaks across the manuscript.
			</div>
			<div className="voice-fp-stats">
				<VoiceFpStat label="Lines spoken" value={profile.lineCount.toString()} />
				<VoiceFpStat label="Total words" value={profile.totalWords.toLocaleString()} />
				<VoiceFpStat label="Avg sentence" value={profile.avgSentenceLength.toFixed(1) + ' w'} />
				<VoiceFpStat label="Contractions" value={(profile.contractionRate * 100).toFixed(0) + '%'} />
				<VoiceFpStat label="Filler density" value={profile.fillerDensityPer100w.toFixed(1)} sub="per 100 words" />
				<VoiceFpStat label="Questions" value={(profile.questionRate * 100).toFixed(0) + '%'} />
				<VoiceFpStat label="Exclamations" value={(profile.exclamationRate * 100).toFixed(0) + '%'} />
			</div>
			<div className="voice-fp-section">
				<div className="voice-fp-section-h">Distinctive vocabulary</div>
				<div className="voice-fp-vocab">
					{profile.topVocab.map(v => <span key={v.word} className="voice-fp-word">{v.word}</span>)}
				</div>
			</div>
			<div className="voice-fp-section">
				<div className="voice-fp-section-h">Drift hits<span className="voice-fp-section-sub">lines beyond 2σ from this character's own profile</span></div>
				{profile.driftHits.length === 0
					? <div style={{ color: 'var(--ok-sage)', fontStyle: 'italic' }}>No drift detected. ✓</div>
					: <div className="voice-fp-drift-list">
						{profile.driftHits.map((h, i) => (
							<div key={i} className="voice-fp-drift">
								<div className="voice-fp-drift-text">"{h.text}"</div>
								<div className="voice-fp-drift-reason">{h.reason} · {h.sceneTitle}</div>
							</div>
						))}
					</div>}
			</div>
			<button className="btn ghost" onClick={run} disabled={busy} style={{ marginTop: 8 }}>
				{busy ? 'Recomputing…' : 'Re-scan'}
			</button>
		</>
	);
}

function VoiceFpStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
	return (
		<div className="voice-fp-stat">
			<div className="voice-fp-stat-label">{label}</div>
			<div className="voice-fp-stat-value">{value}</div>
			{sub && <div className="voice-fp-stat-sub">{sub}</div>}
		</div>
	);
}

// ─── Helpers ─────────────────────────────────────────────────────────────

function groupFields(template: FieldSpec[]): Record<'identity' | 'arc' | 'relations' | 'voice' | 'biography' | 'extra', FieldSpec[]> {
	const out = { identity: [] as FieldSpec[], arc: [] as FieldSpec[], relations: [] as FieldSpec[], voice: [] as FieldSpec[], biography: [] as FieldSpec[], extra: [] as FieldSpec[] };
	for (const f of template) {
		if (f.hidden) { continue; }
		const g = (f.group ?? 'identity') as keyof typeof out;
		(out[g] ?? out.identity).push(f);
	}
	return out;
}
