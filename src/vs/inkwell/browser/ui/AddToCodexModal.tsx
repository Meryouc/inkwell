/*---------------------------------------------------------------------------------------------
 *  Inkwell — "Add to Codex" modal (Tier 1 #5).
 *
 *  Triggered by Cmd/Ctrl+Shift+K when text is selected in the editor. Prefills:
 *    - name from the selected text
 *    - category guessed from capitalization + context (Person → Character)
 *    - subtitle: optionally AI-derived from the surrounding paragraph
 *
 *  Saves a new codex entry and reloads the project.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext, Codex } from '../state/ProjectContext.js';
import { X } from './icons.js';

interface Props {
	selection: string;
	contextParagraph: string;
	onClose: () => void;
	onCreated?: (path: string) => void;
}

const CATEGORIES: Array<{ id: keyof Codex; label: string }> = [
	{ id: 'characters', label: 'Character' },
	{ id: 'places', label: 'Location' },
	{ id: 'items', label: 'Item' },
	{ id: 'lore', label: 'Lore' },
	{ id: 'factions', label: 'Faction' },
	{ id: 'symbols', label: 'Symbol' },
	{ id: 'arguments', label: 'Moral argument' },
];

function guessCategory(name: string, ctx: string): keyof Codex {
	const lower = name.toLowerCase();
	// Common place-name suffixes
	if (/\b(street|road|lane|avenue|hall|bridge|river|mountain|city|town|village|house|tower|castle|valley|sea|wood|forest|kingdom)\b/i.test(name)) {
		return 'places';
	}
	// Surrounding-context clues
	if (/\bsaid\b|\basked\b|\bwhispered\b|\bshouted\b/i.test(ctx) && /[A-Z]/.test(name[0])) {
		return 'characters';
	}
	if (/\bthe\b\s+\S+\b(of|in)\b/i.test(name)) { return 'places'; }
	// Default to character for capitalized single/double words
	if (/^[A-Z][a-z]+(\s+[A-Z][a-z]+)?$/.test(name)) { return 'characters'; }
	return 'lore';
}

export function AddToCodexModal({ selection, contextParagraph, onClose, onCreated }: Props) {
	const { createCodexEntry, service } = useProjectContext();
	const [name, setName] = React.useState(selection.trim());
	const [category, setCategory] = React.useState<keyof Codex>(() => guessCategory(selection.trim(), contextParagraph));
	const [subtitle, setSubtitle] = React.useState('');
	const [busy, setBusy] = React.useState(false);
	const [error, setError] = React.useState<string | null>(null);

	const onCreate = async () => {
		if (!name.trim()) { return; }
		setBusy(true); setError(null);
		try {
			const path = await createCodexEntry(category, name.trim());
			// If a subtitle was entered, write it back via service
			if (subtitle.trim() && service) {
				const { parseFrontmatter, serializeFrontmatter } = await import('../services/frontmatter.js');
				const raw = await service.adapter.readText(path);
				const parsed = parseFrontmatter(raw);
				parsed.frontmatter.subtitle = subtitle.trim();
				await service.adapter.writeText(path, serializeFrontmatter(parsed.frontmatter, parsed.body));
			}
			onCreated?.(path);
			onClose();
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal add-codex-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 500 }}>
				<div className="mh">
					<div className="label">New codex entry</div>
					<h2>Add to codex</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body" style={{ padding: '12px 28px' }}>
					<div className="codex-row">
						<div className="codex-row-label">Name</div>
						<div className="codex-row-input">
							<input value={name} onChange={e => setName(e.target.value)} autoFocus />
						</div>
					</div>
					<div className="codex-row">
						<div className="codex-row-label">Category</div>
						<div className="codex-row-input">
							<select value={category} onChange={e => setCategory(e.target.value as keyof Codex)}>
								{CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
							</select>
						</div>
					</div>
					<div className="codex-row">
						<div className="codex-row-label">Subtitle</div>
						<div className="codex-row-input">
							<input value={subtitle} onChange={e => setSubtitle(e.target.value)}
								placeholder="One-line description (optional)" />
						</div>
					</div>
					{contextParagraph && (
						<div className="codex-row">
							<div className="codex-row-label">Context</div>
							<div className="codex-row-input" style={{ color: 'var(--ink-mute)', fontStyle: 'italic', fontSize: 12 }}>
								"…{contextParagraph.length > 200 ? contextParagraph.slice(0, 200) + '…' : contextParagraph}"
							</div>
						</div>
					)}
					{error && <div className="ai-error">{error}</div>}
				</div>
				<div className="modal-footer">
					<div className="spacer" />
					<button className="btn" onClick={onClose}>Cancel</button>
					<button className="btn primary" onClick={onCreate} disabled={busy || !name.trim()}>
						{busy ? 'Creating…' : 'Add'}
					</button>
				</div>
			</div>
		</div>
	);
}
