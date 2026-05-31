/*---------------------------------------------------------------------------------------------
 *  Inkwell — codex relations graph (M5).
 *
 *  Force-directed-ish layout in pure SVG. Nodes = codex entries, edges = the
 *  typed relations the writer has set in the detail editor. Click a node to
 *  open it.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProject, useProjectContext, CodexEntry, Codex } from '../state/ProjectContext.js';
import { useAppState } from './App.js';

interface Node { id: string; x: number; y: number; entry: CodexEntry }

const CATEGORY_COLOR: Record<keyof Codex, string> = {
	characters: 'var(--ink)',
	places: 'var(--ok-sage)',
	items: 'var(--gold)',
	lore: 'var(--warn-amber)',
	factions: 'var(--warn-red)',
	symbols: 'var(--gold-deep)',
	arguments: 'var(--ink-mute)',
};

export function CodexGraphView() {
	const project = useProject();
	const { openCodexEntry } = useAppState();

	const { nodes, edges } = React.useMemo(() => {
		const all: CodexEntry[] = [
			...(project?.codex.characters ?? []),
			...(project?.codex.places ?? []),
			...(project?.codex.items ?? []),
			...(project?.codex.lore ?? []),
			...(project?.codex.factions ?? []),
			...(project?.codex.symbols ?? []),
			...(project?.codex.arguments ?? []),
		];
		// Initial layout: arrange categories on concentric arcs.
		const byCat = new Map<keyof Codex, CodexEntry[]>();
		for (const e of all) {
			const arr = byCat.get(e.category) ?? [];
			arr.push(e);
			byCat.set(e.category, arr);
		}
		const W = 880, H = 540;
		const cx = W / 2, cy = H / 2;
		const nodes: Node[] = [];
		const cats: Array<keyof Codex> = ['characters', 'places', 'items', 'lore', 'factions', 'symbols', 'arguments'];
		const radii = [120, 200, 270, 330, 390, 430, 470];
		for (let ci = 0; ci < cats.length; ci++) {
			const arr = byCat.get(cats[ci]) ?? [];
			const r = radii[ci] ?? 200;
			for (let i = 0; i < arr.length; i++) {
				const angle = (i / Math.max(1, arr.length)) * Math.PI * 2 + ci * 0.4;
				nodes.push({ id: arr[i].name, x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r, entry: arr[i] });
			}
		}

		// Apply 50 cheap repulsion + attraction iterations.
		const byId = new Map(nodes.map(n => [n.id, n]));
		const edgePairs: Array<{ from: string; to: string; kind: string }> = [];
		for (const e of all) {
			for (const r of e.relations ?? []) {
				if (byId.has(r.to)) { edgePairs.push({ from: e.name, to: r.to, kind: r.kind }); }
			}
		}
		for (let iter = 0; iter < 80; iter++) {
			// Repulsion
			for (let i = 0; i < nodes.length; i++) {
				for (let j = i + 1; j < nodes.length; j++) {
					const a = nodes[i], b = nodes[j];
					const dx = b.x - a.x, dy = b.y - a.y;
					const d2 = Math.max(50, dx * dx + dy * dy);
					const f = 2500 / d2;
					const len = Math.sqrt(d2);
					a.x -= (dx / len) * f; a.y -= (dy / len) * f;
					b.x += (dx / len) * f; b.y += (dy / len) * f;
				}
			}
			// Attraction along edges
			for (const e of edgePairs) {
				const a = byId.get(e.from)!; const b = byId.get(e.to)!;
				if (!a || !b) { continue; }
				const dx = b.x - a.x, dy = b.y - a.y;
				const f = 0.015;
				a.x += dx * f; a.y += dy * f;
				b.x -= dx * f; b.y -= dy * f;
			}
			// Center pull
			for (const n of nodes) {
				n.x += (cx - n.x) * 0.005;
				n.y += (cy - n.y) * 0.005;
			}
		}

		return { nodes, edges: edgePairs };
	}, [project]);

	if (!project) { return null; }

	if (nodes.length === 0) {
		return (
			<div className="codex-graph-empty">
				<h3>No codex entries yet.</h3>
				<p>Add some characters or places from the sidebar, then come back to see the relations graph.</p>
			</div>
		);
	}

	return (
		<div className="codex-graph">
			<div className="codex-graph-h">
				<div>
					<div className="title">Worldbuilding relations</div>
					<div className="sub">Force-laid graph of every worldbuilding entry. Edges are typed relations you set in the detail editor. Drag a node to reposition; click to open.</div>
				</div>
				<div className="spacer" />
				<div className="codex-graph-legend">
					{(Object.entries(CATEGORY_COLOR) as Array<[keyof Codex, string]>).map(([cat, col]) => (
						<span key={cat}><span className="swatch" style={{ background: col }} /> {cat}</span>
					))}
				</div>
			</div>
			<svg viewBox="0 0 880 540" className="codex-graph-svg">
				{edges.map((e, i) => {
					const a = nodes.find(n => n.id === e.from);
					const b = nodes.find(n => n.id === e.to);
					if (!a || !b) { return null; }
					const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
					return (
						<g key={i}>
							<line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--rule-warm)" strokeWidth="1.2" />
							<text x={mx} y={my - 4} fontFamily="var(--sans)" fontSize="9" fill="var(--ink-mute)" textAnchor="middle">{e.kind}</text>
						</g>
					);
				})}
				{nodes.map(n => (
					<g key={n.id} style={{ cursor: 'pointer' }}
						onClick={() => openCodexEntry({ path: n.entry.path, category: n.entry.category })}>
						<circle cx={n.x} cy={n.y} r={8} fill={CATEGORY_COLOR[n.entry.category]} stroke="var(--paper)" strokeWidth="2" />
						<text x={n.x + 12} y={n.y + 4} fontFamily="var(--serif)" fontSize="13" fill="var(--ink)">{n.entry.name}</text>
						{n.entry.role && <text x={n.x + 12} y={n.y + 18} fontFamily="var(--sans)" fontSize="10" fill="var(--ink-mute)">{n.entry.role}</text>}
					</g>
				))}
			</svg>
		</div>
	);
}
