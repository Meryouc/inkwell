/*---------------------------------------------------------------------------------------------
 *  Inkwell — command palette.
 *
 *  Cmd/Ctrl+P opens a quick switcher of every scene + codex entry + command.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProject } from '../state/ProjectContext.js';
import { useAppState, Mode } from './App.js';

interface Item {
	kind: 'scene' | 'codex' | 'mode' | 'command';
	label: string;
	meta?: string;
	aliases?: string;   // extra keywords folded into the fuzzy haystack
	onPick: () => void;
}

export function CommandPalette() {
	const project = useProject();
	const { setMode, openScene, openCodexEntry, openDialog } = useAppState();
	const [open, setOpen] = React.useState(false);
	const [query, setQuery] = React.useState('');
	const [active, setActive] = React.useState(0);
	const inputRef = React.useRef<HTMLInputElement>(null);

	React.useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if ((e.metaKey || e.ctrlKey) && e.key === 'p') {
				e.preventDefault();
				setOpen(o => !o);
				setQuery('');
				setActive(0);
				setTimeout(() => inputRef.current?.focus(), 30);
			}
			if (e.key === 'Escape' && open) { setOpen(false); }
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [open]);

	const items: Item[] = React.useMemo(() => {
		const out: Item[] = [];
		const modes: Mode[] = ['Plan', 'Write', 'Edit'];
		for (const m of modes) { out.push({ kind: 'mode', label: `Mode: ${m}`, onPick: () => setMode(m) }); }
		out.push({ kind: 'command', label: 'Settings', aliases: 'preferences options config theme api key', onPick: () => openDialog('settings') });
		out.push({ kind: 'command', label: 'Export', aliases: 'epub pdf docx rtf', onPick: () => openDialog('export') });
		out.push({ kind: 'command', label: 'Keyboard shortcuts', aliases: 'hotkeys keys help', onPick: () => openDialog('shortcuts') });
		out.push({ kind: 'command', label: 'About Inkwell', aliases: 'version credits license', onPick: () => openDialog('about') });

		if (project) {
			for (const a of project.manuscript) {
				for (const c of a.chapters) {
					for (const s of c.scenes) {
						out.push({
							kind: 'scene',
							label: s.title,
							meta: `${a.title} · ${c.title}`,
							onPick: () => openScene(s.path),
						});
					}
				}
			}
			const groups = ['characters', 'places', 'items', 'lore', 'factions'] as const;
			for (const g of groups) {
				for (const e of project.codex[g]) {
					out.push({
						kind: 'codex',
						label: e.name,
						meta: g + (e.role ? ` · ${e.role}` : ''),
						onPick: () => openCodexEntry({ path: e.path, category: g }),
					});
				}
			}
		}
		return out;
	}, [project, setMode, openScene, openCodexEntry, openDialog]);

	const filtered = React.useMemo(() => {
		const q = query.toLowerCase().trim();
		if (!q) { return items.slice(0, 30); }
		// Fuzzy: keep items where all chars of q appear in order in label
		const scored = items.map(it => ({ it, score: fuzzyScore(it.label.toLowerCase() + ' ' + (it.meta ?? '').toLowerCase() + ' ' + (it.aliases ?? '').toLowerCase(), q) }))
			.filter(x => x.score >= 0)
			.sort((a, b) => a.score - b.score);
		return scored.slice(0, 30).map(x => x.it);
	}, [items, query]);

	React.useEffect(() => { setActive(0); }, [query]);

	if (!open) { return null; }

	const pick = (i: number) => {
		const it = filtered[i];
		if (!it) { return; }
		setOpen(false);
		it.onPick();
	};

	const onInputKey = (e: React.KeyboardEvent) => {
		if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, filtered.length - 1)); }
		if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
		if (e.key === 'Enter') { e.preventDefault(); pick(active); }
	};

	return (
		<div className="cmd-veil" onClick={() => setOpen(false)}>
			<div className="cmd" onClick={e => e.stopPropagation()}>
				<input
					ref={inputRef}
					value={query}
					onChange={e => setQuery(e.target.value)}
					onKeyDown={onInputKey}
					placeholder="Jump to scene · codex entry · mode · command…"
				/>
				<div className="cmd-list">
					{filtered.length === 0
						? <div className="cmd-empty">No matches.</div>
						: filtered.map((it, i) => (
							<button key={i}
								className={'cmd-item' + (i === active ? ' active' : '')}
								onMouseEnter={() => setActive(i)}
								onMouseDown={() => pick(i)}>
								<span className={'cmd-tag ' + it.kind}>{it.kind}</span>
								<span className="cmd-label">{it.label}</span>
								{it.meta && <span className="cmd-meta">{it.meta}</span>}
							</button>
						))}
				</div>
				<div className="cmd-footer">
					<span><span className="kbd">↑↓</span> navigate · <span className="kbd">↵</span> open · <span className="kbd">Esc</span> close</span>
				</div>
			</div>
		</div>
	);
}

// Returns score (lower = better), or -1 if no match.
function fuzzyScore(haystack: string, needle: string): number {
	let hi = 0;
	let lastMatch = -1;
	let gaps = 0;
	for (const c of needle) {
		const next = haystack.indexOf(c, hi);
		if (next < 0) { return -1; }
		if (lastMatch >= 0) { gaps += next - lastMatch - 1; }
		lastMatch = next;
		hi = next + 1;
	}
	return gaps + hi - needle.length;
}
