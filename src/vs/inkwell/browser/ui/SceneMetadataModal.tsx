/*---------------------------------------------------------------------------------------------
 *  Inkwell — scene metadata editor.
 *
 *  Edits the frontmatter of a scene .md without touching the prose body. This
 *  is what feeds the continuity engine (POV, location, time_of_day,
 *  date_in_story, characters_present, promises, payoffs, beat).
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProject, useProjectContext } from '../state/ProjectContext.js';
import { getDefaultFileAdapter } from '../services/fileAdapter.js';
import { parseFrontmatter, Frontmatter } from '../services/frontmatter.js';
import { X } from './icons.js';
import { prompt } from './Dialogs.js';

const TIMES = ['', 'dawn', 'morning', 'noon', 'afternoon', 'evening', 'dusk', 'night', 'midnight'];

interface Props {
	scenePath: string;
	onClose: () => void;
}

export function SceneMetadataModal({ scenePath, onClose }: Props) {
	const project = useProject();
	const { updateScene } = useProjectContext();
	const [fm, setFm] = React.useState<Frontmatter | null>(null);
	const [body, setBody] = React.useState<string>('');
	const [saving, setSaving] = React.useState(false);

	React.useEffect(() => {
		(async () => {
			try {
				const raw = await getDefaultFileAdapter().readText(scenePath);
				const p = parseFrontmatter(raw);
				setFm(p.frontmatter);
				setBody(p.body);
			} catch { /* skip */ }
		})();
	}, [scenePath]);

	const allCharacters = React.useMemo(() => {
		const set = new Set<string>();
		if (project) { for (const c of project.codex.characters) { set.add(c.name); } }
		return [...set].sort();
	}, [project]);

	const allPlaces = React.useMemo(() => {
		const set = new Set<string>();
		if (project) { for (const p of project.codex.places) { set.add(p.name); } }
		return [...set].sort();
	}, [project]);

	if (!fm) { return null; }

	const set = (k: string, v: string | number | boolean | string[] | undefined) => setFm(f => ({ ...(f || {}), [k]: v }));

	const onSave = async () => {
		setSaving(true);
		try { await updateScene(scenePath, fm, body); onClose(); }
		finally { setSaving(false); }
	};

	const toggleChar = (name: string) => {
		const arr = Array.isArray(fm.characters_present) ? fm.characters_present : [];
		const next = arr.includes(name) ? arr.filter(x => x !== name) : [...arr, name];
		set('characters_present', next);
	};

	const promises = Array.isArray(fm.promises) ? fm.promises : [];
	const payoffs = Array.isArray(fm.payoffs) ? fm.payoffs : [];

	const addTag = async (key: 'promises' | 'payoffs') => {
		const v = await prompt(`Tag (e.g. "pistol_above_mantel" — match it later with ${key === 'promises' ? 'payoffs:' : 'promises:'} in another scene)`);
		if (!v) { return; }
		const arr = Array.isArray(fm[key]) ? (fm[key] as string[]) : [];
		set(key, [...arr, v.trim().replace(/\s+/g, '_')]);
	};

	const removeTag = (key: 'promises' | 'payoffs', idx: number) => {
		const arr = (fm[key] as string[]).slice();
		arr.splice(idx, 1);
		set(key, arr);
	};

	const setDelimitedList = (key: 'protected_motifs' | 'intentional_repetitions', value: string) => {
		set(key, value.split(';').map(item => item.trim()).filter(Boolean));
	};

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal scene-meta-modal" onClick={e => e.stopPropagation()}>
				<div className="mh">
					<div className="label">Scene metadata</div>
					<h2>{fm.title as string ?? 'Untitled scene'}</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body">
					<p style={{ color: 'var(--ink-mute)', fontStyle: 'italic', fontSize: 13, marginTop: 0 }}>
						These fields feed the continuity engine. None are required, but the more you tag, the smarter the Review pass.
					</p>

					<Row label="Title">
						<input value={String(fm.title ?? '')} onChange={e => set('title', e.target.value)} />
					</Row>
					<Row label="Summary">
						<input value={String(fm.summary ?? '')} onChange={e => set('summary', e.target.value)} />
					</Row>

					<div className="meta-divider">Story time & space</div>
					<Row label="POV">
						<select value={String(fm.pov ?? '')} onChange={e => set('pov', e.target.value)}>
							<option value="">— none —</option>
							{allCharacters.map(c => <option key={c} value={c}>{c}</option>)}
						</select>
					</Row>
					<Row label="Location">
						<input list="ink-places" value={String(fm.location ?? '')} onChange={e => set('location', e.target.value)} />
						<datalist id="ink-places">
							{allPlaces.map(p => <option key={p} value={p} />)}
						</datalist>
					</Row>
					<Row label="Date in story">
						<input placeholder="e.g. 1923 or Year 14 month 3 day 21" value={String(fm.date_in_story ?? '')}
							onChange={e => set('date_in_story', e.target.value)} />
					</Row>
					<Row label="Time of day">
						<select value={String(fm.time_of_day ?? '')} onChange={e => set('time_of_day', e.target.value)}>
							{TIMES.map(t => <option key={t} value={t}>{t || '— none —'}</option>)}
						</select>
					</Row>

					<div className="meta-divider">Characters present</div>
					<div className="char-chips">
						{allCharacters.length === 0
							? <span style={{ color: 'var(--ink-faint)', fontStyle: 'italic' }}>No characters in the codex yet.</span>
							: allCharacters.map(c => {
								const on = Array.isArray(fm.characters_present) && fm.characters_present.includes(c);
								return (
									<button key={c} className={'chip-toggle' + (on ? ' on' : '')} onClick={() => toggleChar(c)}>
										{c}
									</button>
								);
							})}
					</div>

					<div className="meta-divider">Promises & payoffs (Chekhov tags)</div>
					<Row label="Promises">
						<div className="tag-row">
							{promises.length === 0 && <span style={{ color: 'var(--ink-faint)', fontStyle: 'italic' }}>None</span>}
							{promises.map((p, i) => (
								<span key={i} className="tag">
									{p}
									<button onClick={() => removeTag('promises', i)}>×</button>
								</span>
							))}
							<button className="btn ghost" onClick={() => addTag('promises')}>+ Promise</button>
						</div>
					</Row>
					<Row label="Payoffs">
						<div className="tag-row">
							{payoffs.length === 0 && <span style={{ color: 'var(--ink-faint)', fontStyle: 'italic' }}>None</span>}
							{payoffs.map((p, i) => (
								<span key={i} className="tag">
									{p}
									<button onClick={() => removeTag('payoffs', i)}>×</button>
								</span>
							))}
							<button className="btn ghost" onClick={() => addTag('payoffs')}>+ Payoff</button>
						</div>
					</Row>

					<div className="meta-divider">Scene card (Story Genius — Cron)</div>
					<Row label="Cause (plot)">
						<input value={String(fm.alpha_plot ?? '')} placeholder="What happens in this scene externally?"
							onChange={e => set('alpha_plot', e.target.value)} />
					</Row>
					<Row label="Effect (plot)">
						<input value={String(fm.consequence_plot ?? '')} placeholder="And so… what changes externally because of it?"
							onChange={e => set('consequence_plot', e.target.value)} />
					</Row>
					<Row label="Cause (inner)">
						<input value={String(fm.alpha_inner ?? '')} placeholder="What does the protagonist realize, decide, or feel?"
							onChange={e => set('alpha_inner', e.target.value)} />
					</Row>
					<Row label="Effect (inner)">
						<input value={String(fm.consequence_inner ?? '')} placeholder="And so… what shifts in their belief or arc?"
							onChange={e => set('consequence_inner', e.target.value)} />
					</Row>
					<div className="meta-divider">Revision intent</div>
					<p className="meta-guidance">
						Name the work before revising. These notes appear in the revision desk and remain attached to this scene.
					</p>
					<Row label="Must change">
						<input value={String(fm.revision_must_change ?? '')} placeholder="What is currently failing or unfinished?"
							onChange={e => set('revision_must_change', e.target.value)} />
					</Row>
					<Row label="Must survive">
						<input value={String(fm.revision_must_survive ?? '')} placeholder="Which effect, ambiguity, image, or risk must remain?"
							onChange={e => set('revision_must_survive', e.target.value)} />
					</Row>
					<Row label="This earns">
						<input value={String(fm.revision_earns ?? '')} placeholder="What does the scene earn for the book or reader?"
							onChange={e => set('revision_earns', e.target.value)} />
					</Row>
					<div className="meta-divider">Protected voice</div>
					<p className="meta-guidance">
						Record deliberate choices so repetition and pattern reports can preserve context rather than second-guess the manuscript.
					</p>
					<Row label="Register">
						<input value={String(fm.protected_register ?? '')} placeholder="e.g. formal deposition voice; deliberately clipped interiority"
							onChange={e => set('protected_register', e.target.value)} />
					</Row>
					<Row label="Motifs">
						<input value={Array.isArray(fm.protected_motifs) ? fm.protected_motifs.join('; ') : ''}
							placeholder="Semicolon-separated. e.g. red door; salt; moths"
							onChange={e => setDelimitedList('protected_motifs', e.target.value)} />
					</Row>
					<Row label="Intentional repeats">
						<input value={Array.isArray(fm.intentional_repetitions) ? fm.intentional_repetitions.join('; ') : ''}
							placeholder="Semicolon-separated words or phrases deliberately echoed"
							onChange={e => setDelimitedList('intentional_repetitions', e.target.value)} />
					</Row>
					<div className="meta-divider">Things to fix in this scene</div>
					<Row label="fixme">
						<input value={Array.isArray(fm.fixme) ? fm.fixme.join('; ') : String(fm.fixme ?? '')}
							placeholder="Semicolon-separated. e.g. 'Maren over-explains; the mother appears twice; weather is wrong for the season'"
							onChange={e => set('fixme', e.target.value.split(';').map(s => s.trim()).filter(Boolean))} />
					</Row>

					<div className="meta-divider">Status</div>
					<Row label="Status">
						<select value={String(fm.status ?? 'draft')} onChange={e => set('status', e.target.value)}>
							<option value="draft">Draft</option>
							<option value="revised">Revised</option>
							<option value="polished">Polished</option>
							<option value="locked">Locked</option>
						</select>
					</Row>
					<Row label="Beat">
						<input value={String(fm.beat ?? '')} placeholder="e.g. Midpoint, Catalyst" onChange={e => set('beat', e.target.value)} />
					</Row>
				</div>
				<div className="modal-footer">
					<div className="spacer" />
					<button className="btn" onClick={onClose}>Cancel</button>
					<button className="btn primary" onClick={onSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
				</div>
			</div>
		</div>
	);
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
	return (
		<div className="meta-row">
			<div className="meta-row-label">{label}</div>
			<div className="meta-row-input">{children}</div>
		</div>
	);
}
