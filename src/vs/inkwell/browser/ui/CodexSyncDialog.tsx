/*---------------------------------------------------------------------------------------------
 *  Inkwell — Continuous Codex Sync dialog.
 *
 *  Scans the manuscript for proper nouns that look like missing codex entries
 *  and offers them as proposals. Click "Add" → creates a codex entry with a
 *  guessed category, subtitle is empty (user fills in later). Click "Ignore"
 *  → entry is added to a persistent ignore list so we don't keep suggesting
 *  the same false positive.
 *
 *  This is the differentiator the Gemini research highlighted: Sudowrite's
 *  Story Bible and NovelCrafter's Codex both stop at canonical names. Inkwell
 *  proposes them.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { proposeCodexUpdates, CodexProposal } from '../services/codexSync.js';
import { X } from './icons.js';

const IGNORE_KEY = 'inkwell.codexSyncIgnore';

function readIgnore(): Set<string> {
	try {
		const raw = localStorage.getItem(IGNORE_KEY);
		if (!raw) { return new Set(); }
		return new Set(JSON.parse(raw) as string[]);
	} catch { return new Set(); }
}
function writeIgnore(s: Set<string>): void {
	try { localStorage.setItem(IGNORE_KEY, JSON.stringify(Array.from(s))); } catch { /* skip */ }
}

export function CodexSyncDialog({ onClose }: { onClose: () => void }) {
	const { project, service, createCodexEntry } = useProjectContext();
	const [proposals, setProposals] = React.useState<CodexProposal[]>([]);
	const [busy, setBusy] = React.useState(false);
	const [ignore, setIgnore] = React.useState<Set<string>>(() => readIgnore());

	const scan = React.useCallback(async () => {
		if (!project || !service) { return; }
		setBusy(true);
		try {
			const all = await proposeCodexUpdates(project, service.adapter);
			setProposals(all.filter(p => !ignore.has(p.name.toLowerCase())));
		} finally { setBusy(false); }
	}, [project, service, ignore]);

	React.useEffect(() => { scan(); }, [scan]);

	const accept = async (p: CodexProposal) => {
		await createCodexEntry(p.guessCategory, p.name);
		setProposals(ps => ps.filter(x => x.name !== p.name));
	};

	const dismiss = (name: string) => {
		const next = new Set(ignore);
		next.add(name.toLowerCase());
		writeIgnore(next);
		setIgnore(next);
		setProposals(ps => ps.filter(p => p.name !== name));
	};

	const acceptAll = async () => {
		setBusy(true);
		try {
			for (const p of proposals) {
				await createCodexEntry(p.guessCategory, p.name);
			}
			setProposals([]);
		} finally { setBusy(false); }
	};

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal codex-sync-modal" onClick={e => e.stopPropagation()}>
				<div className="mh">
					<div className="label">worldbuilding</div>
					<h2>Continuous worldbuilding sync</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body codex-sync-body">
					<p style={{ color: 'var(--ink-mute)', fontStyle: 'italic', marginTop: 0 }}>
						Names and places mentioned in your prose that aren't yet in the codex.
						Accept to create an entry with a guessed category; ignore to silence the suggestion permanently.
					</p>
					<div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
						<button className="btn" onClick={scan} disabled={busy}>{busy ? 'Scanning…' : 'Re-scan'}</button>
						{proposals.length > 0 && (
							<button className="btn primary" onClick={acceptAll} disabled={busy}>
								Accept all ({proposals.length})
							</button>
						)}
						<div className="spacer" />
						<button className="btn ghost" onClick={() => { writeIgnore(new Set()); setIgnore(new Set()); scan(); }}>
							Clear ignore list
						</button>
					</div>
					{busy && proposals.length === 0 && (
						<div style={{ color: 'var(--ink-mute)' }}>Scanning manuscript…</div>
					)}
					{!busy && proposals.length === 0 && (
						<div style={{ color: 'var(--ok-sage)', fontStyle: 'italic' }}>
							No new entities detected. Your codex is in sync with the manuscript. ✓
						</div>
					)}
					<div className="codex-sync-list">
						{proposals.map(p => (
							<div key={p.name} className="codex-sync-row">
								<div className="codex-sync-name">
									<strong>{p.name}</strong>
									<span className="codex-sync-cat">{p.guessCategory}</span>
									<span className="codex-sync-count">×{p.mentions}</span>
								</div>
								<div className="codex-sync-snippets">
									{p.contextSnippets.slice(0, 2).map((s, i) => (
										<div key={i} className="codex-sync-snippet">"{s}"</div>
									))}
								</div>
								<div className="codex-sync-actions">
									<button className="btn primary" onClick={() => accept(p)}>+ Add as {p.guessCategory.replace(/s$/, '')}</button>
									<button className="btn ghost" onClick={() => dismiss(p.name)}>Ignore</button>
								</div>
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}
