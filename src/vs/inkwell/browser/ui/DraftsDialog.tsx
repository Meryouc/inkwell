/*---------------------------------------------------------------------------------------------
 *  Inkwell — Drafts view.
 *
 *  Three tabs: Drafts (numbered major versions), Snapshots (auto-checkpoints),
 *  Compare drafts. Drafts are full project copies; snapshots are folder copies
 *  the auto-snapshot daemon keeps. Switching draft auto-saves the current
 *  state first.
 *
 *  Renders as a Plan sub-mode pane (chrome-less). The older modal entry point
 *  (`DraftsDialog`) is kept as a thin wrapper for any callers that still mount
 *  it as a modal.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { listDrafts, createDraft, switchToDraft, deleteDraft, renameDraft, DraftEntry } from '../services/draftsService.js';
import { listSnapshots, takeSnapshot, restoreSnapshot } from '../services/snapshotService.js';
import { diffDrafts, DraftDiff, SceneDiff, ParagraphChange } from '../services/draftDiff.js';
import { X } from './icons.js';
import { prompt, confirm, alert as inkAlert } from './Dialogs.js';

type Tab = 'drafts' | 'snapshots' | 'compare';

export function DraftsView({ onSwitch }: { onSwitch?: () => void } = {}) {
	const { service, reload } = useProjectContext();
	const [tab, setTab] = React.useState<Tab>('drafts');
	const [drafts, setDrafts] = React.useState<DraftEntry[]>([]);
	const [currentDraft, setCurrentDraft] = React.useState<string>('live');
	const [snapshots, setSnapshots] = React.useState<Array<{ name: string; createdAt: string }>>([]);
	const [busy, setBusy] = React.useState(false);

	const refresh = React.useCallback(async () => {
		if (!service) { return; }
		const idx = await listDrafts(service);
		setDrafts(idx.drafts);
		setCurrentDraft(idx.currentDraft);
		setSnapshots(await listSnapshots(service));
	}, [service]);

	React.useEffect(() => { refresh(); }, [refresh]);

	const newDraft = async (pass?: 'macro' | 'micro' | 'polish' | 'other') => {
		if (!service) { return; }
		const msg = pass === 'macro' ? 'Macro pass — what big-picture change is this draft for?'
			: pass === 'micro' ? 'Micro pass — what line-level work is this draft for?'
				: pass === 'polish' ? 'Polish pass — final cleanup notes?'
					: 'Name for this draft?';
		const defaultLabel = pass ? `${pass.charAt(0).toUpperCase() + pass.slice(1)} pass · ${drafts.length + 1}` : `Draft ${drafts.length + 1}`;
		const label = await prompt(msg, defaultLabel);
		if (!label) { return; }
		setBusy(true);
		try { await createDraft(service, label, undefined, pass); await refresh(); }
		finally { setBusy(false); }
	};

	const switchDraft = async (id: string) => {
		if (!service) { return; }
		if (!await confirm(`Switch to this draft? Your current work will be auto-saved as a new draft first.`, { confirmLabel: 'Switch' })) { return; }
		setBusy(true);
		try { await switchToDraft(service, id); await reload(); await refresh(); onSwitch?.(); }
		finally { setBusy(false); }
	};

	const removeDraft = async (id: string) => {
		if (!service) { return; }
		if (!await confirm('Move this draft to Trash? You can restore it from the project menu.', { confirmLabel: 'Move to Trash', danger: true })) { return; }
		setBusy(true);
		try { await deleteDraft(service, id); await refresh(); }
		finally { setBusy(false); }
	};

	const rename = async (id: string, current: string) => {
		if (!service) { return; }
		const next = await prompt('New label?', current);
		if (!next || next === current) { return; }
		await renameDraft(service, id, next);
		await refresh();
	};

	const newSnap = async () => {
		if (!service) { return; }
		const name = await prompt('Snapshot name?', `snap-${new Date().toISOString().slice(0, 10)}`);
		if (!name) { return; }
		setBusy(true);
		try { await takeSnapshot(service, name); await refresh(); }
		finally { setBusy(false); }
	};

	const restoreSnap = async (name: string) => {
		if (!service) { return; }
		if (!await confirm(`Restore snapshot "${name}"? Current state auto-snapshotted first.`, { confirmLabel: 'Restore' })) { return; }
		setBusy(true);
		try { await restoreSnapshot(service, name); await reload(); await refresh(); onSwitch?.(); }
		finally { setBusy(false); }
	};

	return (
		<div className="drafts-view">
			<div className="drafts-view-h">
				<div>
					<div className="label">Versions</div>
					<h2>Drafts &amp; snapshots</h2>
				</div>
				<div className="codex-tabs" style={{ borderBottom: 0, padding: 0 }}>
					<button className={tab === 'drafts' ? 'on' : ''} onClick={() => setTab('drafts')}>
						Drafts <span style={{ color: 'var(--ink-mute)', fontSize: 11, marginLeft: 4 }}>({drafts.length})</span>
					</button>
					<button className={tab === 'snapshots' ? 'on' : ''} onClick={() => setTab('snapshots')}>
						Snapshots <span style={{ color: 'var(--ink-mute)', fontSize: 11, marginLeft: 4 }}>({snapshots.length})</span>
					</button>
					<button className={tab === 'compare' ? 'on' : ''} onClick={() => setTab('compare')}>
						Compare drafts
					</button>
				</div>
			</div>

			<div className="drafts-view-body">
					{tab === 'drafts' && (
						<>
							<p style={{ color: 'var(--ink-mute)', fontStyle: 'italic', marginTop: 0 }}>
								Drafts are major versions. Switching saves your current work first; nothing is lost.
								Current: <strong>{currentDraft === 'live' ? 'Live (working)' : drafts.find(d => d.id === currentDraft)?.label ?? currentDraft}</strong>
							</p>
							<div style={{ display: 'flex', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
								<button className="btn primary" onClick={() => newDraft()} disabled={busy}>+ New draft</button>
							</div>
							<div style={{ fontSize: 11, color: 'var(--ink-faint)', fontStyle: 'italic', marginBottom: 12 }}>
								Need a starting label? Try one of these to seed the prompt — they all create the same kind of draft:{' '}
								<button className="link-btn" onClick={() => newDraft('macro')} disabled={busy} title="Bell: structural rewrites — chapters move, scenes get cut or added.">macro</button>
								{' · '}
								<button className="link-btn" onClick={() => newDraft('micro')} disabled={busy} title="Bell: line-level work — voice, rhythm, dialogue.">micro</button>
								{' · '}
								<button className="link-btn" onClick={() => newDraft('polish')} disabled={busy} title="Final cleanup — typos, smart-quote consistency.">polish</button>
							</div>
							{drafts.length === 0
								? <div style={{ color: 'var(--ink-faint)', fontStyle: 'italic' }}>No drafts yet. Create one before a big revision and you can always come back.</div>
								: (
									<ul className="snapshot-list">
										{drafts.slice().reverse().map(d => (
											<li key={d.id} style={{ flexWrap: 'wrap' }}>
												<div style={{ flex: 1 }}>
													<div className="snap-name">
														{d.label}
														{d.pass && <span className={'draft-pass-badge draft-pass-' + d.pass}>{d.pass}</span>}
														{currentDraft === d.id && <span style={{ color: 'var(--gold-deep)', fontSize: 10, marginLeft: 8, letterSpacing: '0.08em', textTransform: 'uppercase' }}>active</span>}
													</div>
													<div className="snap-meta">
														{new Date(d.createdAt).toLocaleString()} · {d.wordCount.toLocaleString()} words
														{d.notes && <span> · <em>{d.notes}</em></span>}
													</div>
												</div>
												<div style={{ display: 'flex', gap: 6 }}>
													<button className="btn ghost" onClick={() => rename(d.id, d.label)}>Rename</button>
													<button className="btn ghost" disabled={busy || currentDraft === d.id} onClick={() => switchDraft(d.id)}>Switch to</button>
													<button className="btn ghost" onClick={() => removeDraft(d.id)}>Move to Trash</button>
												</div>
											</li>
										))}
									</ul>
								)}
						</>
					)}

					{tab === 'compare' && service && (
						<CompareTab drafts={drafts} svc={service} />
					)}

					{tab === 'snapshots' && (
						<>
							<p style={{ color: 'var(--ink-mute)', fontStyle: 'italic', marginTop: 0 }}>
								Snapshots are lightweight checkpoints. The auto-snapshot daemon takes one every 30 min during active writing.
							</p>
							<button className="btn primary" onClick={newSnap} disabled={busy} style={{ marginBottom: 12 }}>+ Take snapshot</button>
							{snapshots.length === 0
								? <div style={{ color: 'var(--ink-faint)', fontStyle: 'italic' }}>No snapshots yet.</div>
								: (
									<ul className="snapshot-list">
										{snapshots.map(s => (
											<li key={s.name}>
												<div>
													<div className="snap-name">{s.name}</div>
													<div className="snap-meta">{new Date(s.createdAt).toLocaleString()}</div>
												</div>
												<button className="btn ghost" disabled={busy} onClick={() => restoreSnap(s.name)}>Restore</button>
											</li>
										))}
									</ul>
								)}
						</>
					)}
			</div>
		</div>
	);
}

/**
 * Thin modal wrapper around DraftsView. Kept for backward compatibility.
 * The primary entry point is now DraftsView, rendered inline inside Plan's
 * Drafts sub-mode.
 */
export function DraftsDialog({ onClose }: { onClose: () => void }) {
	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 640 }}>
				<div className="mh">
					<div className="label">Versions</div>
					<h2>Drafts &amp; snapshots</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body" style={{ padding: '12px 28px', maxHeight: '60vh' }}>
					<DraftsView onSwitch={onClose} />
				</div>
			</div>
		</div>
	);
}

function CompareTab({ drafts, svc }: { drafts: DraftEntry[]; svc: NonNullable<ReturnType<typeof useProjectContext>['service']> }) {
	const [a, setA] = React.useState<string>('live');
	const [b, setB] = React.useState<string>(drafts[0]?.id ?? '');
	const [diff, setDiff] = React.useState<DraftDiff | null>(null);
	const [busy, setBusy] = React.useState(false);
	const [expanded, setExpanded] = React.useState<string | null>(null);
	const [promoted, setPromoted] = React.useState<Set<string>>(new Set());

	// Promote a single paragraph from the B side back into the live (or A) file.
	// Only valid when A=live and the change is added/modified; for removed we
	// re-insert the old text.
	const promoteBlock = async (scene: SceneDiff, change: ParagraphChange, idx: number): Promise<void> => {
		if (a !== 'live' || !scene.scenePathA) {
			inkAlert('Promote works only when the left side is the live manuscript.');
			return;
		}
		try {
			const fa = svc.adapter;
			const raw = await fa.readText(scene.scenePathA);
			// Find the paragraph in raw (by ¶id when available, otherwise by first-words match)
			const matcher = change.paraId
				? new RegExp(`(<!--¶id:${change.paraId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-->)`)
				: null;
			let next = raw;
			if (change.kind === 'modified' && change.newText && change.oldText) {
				if (matcher && matcher.test(raw)) {
					// Replace the paragraph that contains the matching id
					next = raw.replace(/((?:^|\n\n)[^\n]+(?:\n[^\n]+)*?<!--¶id:[a-z0-9]+-->)/g, (block, _grp) => {
						if (matcher.test(block)) {
							const idMark = block.match(/<!--¶id:[a-z0-9]+-->/)?.[0] ?? '';
							return (block.startsWith('\n\n') ? '\n\n' : '') + change.newText + ' ' + idMark;
						}
						return block;
					});
				} else {
					next = raw.replace(change.oldText, change.newText);
				}
			} else if (change.kind === 'added' && change.newText) {
				// Append the added paragraph at end of file (writer can move it)
				next = raw + '\n\n' + change.newText;
			} else if (change.kind === 'removed' && change.oldText) {
				// Re-insert the removed paragraph at end of file
				next = raw + '\n\n' + change.oldText;
			} else { return; }
			await takeSnapshot(svc, `before-draft-promote-${Date.now()}`);
			await fa.writeText(scene.scenePathA, next);
			setPromoted(s => { const n = new Set(s); n.add(scene.relPath + ':' + idx); return n; });
		} catch (e) {
			inkAlert('Promote failed: ' + (e instanceof Error ? e.message : String(e)));
		}
	};

	const draftRoot = (id: string): string => {
		if (id === 'live') { return 'live'; }
		return svc.adapter.join(svc.projectRoot, '.inkwell', 'drafts', id);
	};
	const labelOf = (id: string): string => {
		if (id === 'live') { return 'Live (working)'; }
		return drafts.find(d => d.id === id)?.label ?? id;
	};

	const run = async () => {
		if (!a || !b || a === b) { return; }
		setBusy(true);
		try {
			const d = await diffDrafts(svc, draftRoot(a), draftRoot(b), labelOf(a), labelOf(b));
			setDiff(d);
		} finally { setBusy(false); }
	};

	const options = [
		{ id: 'live', label: 'Live (working)' },
		...drafts.map(d => ({ id: d.id, label: d.label })),
	];

	return (
		<>
			<p style={{ color: 'var(--ink-mute)', fontStyle: 'italic', marginTop: 0 }}>
				Paragraph-level diff between two drafts. Matched by ¶id markers when available; the rest fall back to first-words fuzzy matching.
			</p>
			<div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
				<select value={a} onChange={e => setA(e.target.value)}>
					{options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
				</select>
				<span style={{ color: 'var(--ink-mute)' }}>→</span>
				<select value={b} onChange={e => setB(e.target.value)}>
					{options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
				</select>
				<button className="btn primary" onClick={run} disabled={busy || a === b || !b}>
					{busy ? 'Diffing…' : 'Compare'}
				</button>
			</div>

			{!diff && !busy && (
				<div style={{ color: 'var(--ink-faint)', fontStyle: 'italic' }}>
					Pick two drafts and click Compare to see what changed.
				</div>
			)}

			{diff && (
				<div className="draft-diff">
					<div className="draft-diff-summary">
						<div><strong>{diff.totalWordsA.toLocaleString()}</strong> → <strong>{diff.totalWordsB.toLocaleString()}</strong> words ({diff.totalWordsB - diff.totalWordsA >= 0 ? '+' : ''}{(diff.totalWordsB - diff.totalWordsA).toLocaleString()})</div>
						<div className="diff-stat diff-added">+{diff.totalAdded} added</div>
						<div className="diff-stat diff-modified">~{diff.totalModified} modified</div>
						<div className="diff-stat diff-removed">−{diff.totalRemoved} removed</div>
					</div>
					<div className="draft-diff-scenes">
						{diff.scenes.map(s => (
							<DiffSceneRow key={s.relPath} scene={s}
								expanded={expanded === s.relPath}
								canPromote={a === 'live'}
								promotedSet={promoted}
								onPromote={(c, i) => promoteBlock(s, c, i)}
								onToggle={() => setExpanded(prev => prev === s.relPath ? null : s.relPath)} />
						))}
					</div>
				</div>
			)}
		</>
	);
}

function DiffSceneRow({ scene, expanded, canPromote, promotedSet, onPromote, onToggle }: {
	scene: SceneDiff; expanded: boolean; canPromote: boolean;
	promotedSet: Set<string>; onPromote: (c: ParagraphChange, i: number) => void;
	onToggle: () => void;
}) {
	const unchanged = scene.added + scene.removed + scene.modified === 0;
	return (
		<div className={'diff-scene' + (unchanged ? ' diff-scene-unchanged' : '')}>
			<button className="diff-scene-h" onClick={onToggle}>
				<span className="diff-arrow">{expanded ? '▾' : '▸'}</span>
				<span className="diff-title">{scene.title}</span>
				<span className="diff-rel">{scene.relPath}</span>
				<span className="spacer" />
				<span className="diff-stats">
					{scene.added > 0 && <span className="diff-added">+{scene.added}</span>}
					{scene.modified > 0 && <span className="diff-modified">~{scene.modified}</span>}
					{scene.removed > 0 && <span className="diff-removed">−{scene.removed}</span>}
					{scene.wordDelta !== 0 && <span className="diff-words">{scene.wordDelta >= 0 ? '+' : ''}{scene.wordDelta}w</span>}
					{unchanged && <span className="diff-stat" style={{ color: 'var(--ok-sage)' }}>unchanged</span>}
				</span>
			</button>
			{expanded && (
				<div className="diff-scene-body">
					{scene.paragraphs.map((p, i) => (
						<ParaChange key={i} change={p}
							canPromote={canPromote && p.kind !== 'kept'}
							promoted={promotedSet.has(scene.relPath + ':' + i)}
							onPromote={() => onPromote(p, i)} />
					))}
				</div>
			)}
		</div>
	);
}

function ParaChange({ change, canPromote, promoted, onPromote }: {
	change: ParagraphChange; canPromote: boolean; promoted: boolean; onPromote: () => void;
}) {
	if (change.kind === 'kept') {
		return null;     // Hide unchanged paragraphs to focus the eye on edits
	}
	const renderPromote = () => canPromote && (
		<button className={'diff-promote' + (promoted ? ' done' : '')}
			onClick={onPromote} disabled={promoted}
			title="Apply this change to the live manuscript">
			{promoted ? '✓ promoted' : '→ promote'}
		</button>
	);
	if (change.kind === 'added') {
		return (
			<div className="diff-para diff-para-added">
				<div className="diff-mark">+</div>
				<div className="diff-text">{change.newText}</div>
				{renderPromote()}
			</div>
		);
	}
	if (change.kind === 'removed') {
		return (
			<div className="diff-para diff-para-removed">
				<div className="diff-mark">−</div>
				<div className="diff-text">{change.oldText}</div>
				{renderPromote()}
			</div>
		);
	}
	// modified
	return (
		<div className="diff-para diff-para-modified">
			<div className="diff-mark">~</div>
			<div className="diff-text">
				<div className="diff-old">{change.oldText}</div>
				<div className="diff-new">{change.newText}</div>
			</div>
			{renderPromote()}
		</div>
	);
}
