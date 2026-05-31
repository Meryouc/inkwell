/*---------------------------------------------------------------------------------------------
 *  Inkwell — Plan view (M4).
 *
 *  Real CRUD: create acts/chapters/scenes, inline-edit titles/summaries,
 *  cycle status pill, drag-drop scene cards within or across chapters.
 *  Uses native HTML5 drag-drop (no @dnd-kit) for zero-dep portability.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProject, useProjectContext, Act, Chapter, SceneCard, Frontmatter, Codex } from '../../state/ProjectContext.js';
import { useAppState, PlanSubMode } from '../App.js';
import { Grip, More } from '../icons.js';
import { getDefaultFileAdapter } from '../../services/fileAdapter.js';
import { parseFrontmatter, serializeFrontmatter } from '../../services/frontmatter.js';
import { BeatSheetView } from '../BeatSheetView.js';
import { SceneMetadataModal } from '../SceneMetadataModal.js';
import { DraftsView } from '../DraftsDialog.js';
import { InsightsView } from '../InsightsView.js';
import { prompt, confirm } from '../Dialogs.js';

type SubMode = PlanSubMode;
type DragPayload = { scenePath: string; fromActDir: string; fromChapterDir: string } | null;

export function PlanView() {
	const project = useProject();
	const { state, openScene, setPlanSubMode } = useAppState();
	const { createScene, createChapter, createAct, reload, service } = useProjectContext();
	const view = state.planSubMode;
	const setView = setPlanSubMode;
	const dragRef = React.useRef<DragPayload>(null);

	if (!project || !service) { return null; }
	const acts = project.manuscript;

	const handleNewAct = async () => {
		const title = await prompt('Title of the new act?', `Act ${acts.length + 1}`);
		if (!title) { return; }
		await createAct(title);
	};

	const handleQuickNewScene = async () => {
		if (acts.length === 0) {
			await createAct('Act One');
		}
		const a = project.manuscript[0];
		if (!a || a.chapters.length === 0) { return; }
		const ch = a.chapters[a.chapters.length - 1];
		const title = await prompt('Scene title?', 'New scene');
		if (!title) { return; }
		await createScene(ch.dir, Number(ch.id.match(/\d+/)?.[0] ?? 1), title);
	};

	// Move scene across chapters: rewrite frontmatter + rename file into target dir.
	const moveScene = async (scenePath: string, targetChapterDir: string) => {
		const fa = getDefaultFileAdapter();
		try {
			const raw = await fa.readText(scenePath);
			const { frontmatter, body } = parseFrontmatter(raw);
			const filename = fa.basename(scenePath);
			const newPath = fa.join(targetChapterDir, filename);
			if (newPath === scenePath) { return; }
			if (await fa.exists(newPath)) {
				throw new Error(`Cannot move "${filename}": the target chapter already contains a file with that name.`);
			}
			// Determine new order = max + 1
			const existing = await fa.listEntries(targetChapterDir);
			let max = 0;
			for (const f of existing) {
				const m = f.match(/^(\d+)/);
				if (m) { max = Math.max(max, Number(m[1])); }
			}
			frontmatter.order = max + 1;
			await fa.writeText(scenePath, serializeFrontmatter(frontmatter, body));
			await fa.rename(scenePath, newPath);
			await reload();
		} catch (e) {
			console.error('Move failed', e);
		}
	};

	const reorderInChapter = async (scenePath: string, beforePath: string | null, chapter: Chapter) => {
		const order = [...chapter.scenes.map(s => s.path)];
		const fromIdx = order.indexOf(scenePath);
		if (fromIdx < 0) { return; }
		order.splice(fromIdx, 1);
		const toIdx = beforePath ? order.indexOf(beforePath) : order.length;
		order.splice(toIdx < 0 ? order.length : toIdx, 0, scenePath);
		const fa = getDefaultFileAdapter();
		for (let i = 0; i < order.length; i++) {
			const p = order[i];
			try {
				const raw = await fa.readText(p);
				const { frontmatter, body } = parseFrontmatter(raw);
				frontmatter.order = i + 1;
				await fa.writeText(p, serializeFrontmatter(frontmatter, body));
			} catch { /* skip */ }
		}
		await reload();
	};

	return (
		<div className="plan">
			<div className="plan-toolbar">
				<div className="crumb">
					<span className="muted">Manuscript</span> · Plan
				</div>
				<div className="spacer" />
				<div className="seg">
					{(['Grid', 'Corkboard', 'Matrix', 'Outline', 'Beats', 'Insights', 'Drafts'] as SubMode[]).map(v => (
						<button key={v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>{v}</button>
					))}
				</div>
				<button className="btn" onClick={handleNewAct}>+ New act</button>
				<button className="btn primary" onClick={handleQuickNewScene}>+ New scene</button>
			</div>

			<div className="plan-scroll">
				{view === 'Grid' && acts.map(act => (
					<ActSection
						key={act.id}
						act={act}
						focusedScenePath={state.currentScenePath}
						onOpenScene={openScene}
						onMoveScene={moveScene}
						onReorder={reorderInChapter}
						dragRef={dragRef}
					/>
				))}
				{view === 'Corkboard' && <CorkboardView acts={acts} onOpenScene={openScene} />}
				{view === 'Matrix' && <MatrixView acts={acts} />}
				{view === 'Outline' && <OutlineView acts={acts} onOpenScene={openScene} />}
				{view === 'Beats' && <BeatSheetView />}
				{view === 'Insights' && <InsightsView />}
				{view === 'Drafts' && <DraftsView />}
			</div>
		</div>
	);
}

// Compact word count for scene-card headers — under 1k stays exact (`847 w`),
// 1k-99k abbreviated to one decimal (`1.8k w`), 100k+ rounded (`104k w`).
function formatWordCount(n: number): string {
	if (n < 1000) { return `${n} w`; }
	if (n < 100_000) { return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k w`; }
	return `${Math.round(n / 1000)}k w`;
}

function ActSection({
	act, focusedScenePath, onOpenScene, onMoveScene, onReorder, dragRef,
}: {
	act: Act;
	focusedScenePath: string | null;
	onOpenScene: (p: string) => void;
	onMoveScene: (scenePath: string, targetChapterDir: string) => void;
	onReorder: (scenePath: string, beforePath: string | null, chapter: Chapter) => void;
	dragRef: React.MutableRefObject<DragPayload>;
}) {
	const { createChapter } = useProjectContext();
	const totalScenes = act.chapters.reduce((n, c) => n + c.scenes.length, 0);

	const handleNewChapter = async () => {
		const title = await prompt('Chapter title?', `Chapter ${act.chapters.length + 1}`);
		if (!title) { return; }
		await createChapter(act.dir, title);
	};

	return (
		<section className={'act-section' + (act.isImplicit ? ' implicit' : '')}>
			{!act.isImplicit && (
				<div className="act-h">
					<div>
						<div className="label">Act</div>
						<div className="title">{act.title}</div>
					</div>
					<div className="spacer" />
					<div className="meta">
						{act.chapters.length} chapter{act.chapters.length === 1 ? '' : 's'} · {act.wordCount.toLocaleString()} words · {totalScenes} scene{totalScenes === 1 ? '' : 's'}
					</div>
					<button className="btn ghost" onClick={handleNewChapter}>+ New chapter</button>
				</div>
			)}
			{act.isImplicit && (
				<div className="act-h subtle">
					<div className="meta">
						{act.wordCount.toLocaleString()} words · {totalScenes} scene{totalScenes === 1 ? '' : 's'}
					</div>
					<div className="spacer" />
					<button className="btn ghost" onClick={handleNewChapter}>+ New chapter</button>
				</div>
			)}
			<div className="chapter-row">
				{act.chapters.map(ch => (
					<ChapterColumn
						key={ch.id}
						act={act}
						chapter={ch}
						focusedScenePath={focusedScenePath}
						onOpenScene={onOpenScene}
						onMoveScene={onMoveScene}
						onReorder={onReorder}
						dragRef={dragRef}
						hideHeader={act.isImplicit === true && act.chapters.length === 1 && ch.id === 'manuscript'}
					/>
				))}
			</div>
		</section>
	);
}

function ChapterColumn({
	act, chapter, focusedScenePath, onOpenScene, onMoveScene, onReorder, dragRef, hideHeader,
}: {
	act: Act;
	chapter: Chapter;
	focusedScenePath: string | null;
	onOpenScene: (p: string) => void;
	onMoveScene: (scenePath: string, targetChapterDir: string) => void;
	onReorder: (scenePath: string, beforePath: string | null, chapter: Chapter) => void;
	dragRef: React.MutableRefObject<DragPayload>;
	hideHeader?: boolean;
}) {
	const { createScene } = useProjectContext();
	const [overEnd, setOverEnd] = React.useState(false);

	const handleNewScene = async () => {
		const title = await prompt('Scene title?', `Scene ${chapter.scenes.length + 1}`);
		if (!title) { return; }
		await createScene(chapter.dir, Number(chapter.id.match(/\d+/)?.[0] ?? 1), title);
	};

	const onDragOver = (e: React.DragEvent) => {
		if (dragRef.current) { e.preventDefault(); setOverEnd(true); }
	};
	const onDragLeave = () => setOverEnd(false);
	const onDrop = (e: React.DragEvent) => {
		e.preventDefault();
		const payload = dragRef.current;
		setOverEnd(false);
		dragRef.current = null;
		if (!payload) { return; }
		if (payload.fromChapterDir === chapter.dir) {
			onReorder(payload.scenePath, null, chapter);
		} else {
			onMoveScene(payload.scenePath, chapter.dir);
		}
	};

	return (
		<div className="ch-col" onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
			{!hideHeader && (
				<div className="ch-h">
					<div className="title">{chapter.title}</div>
					<div className="meta">{chapter.wordCount.toLocaleString()} words · {chapter.scenes.length} scene{chapter.scenes.length === 1 ? '' : 's'}</div>
				</div>
			)}
			{chapter.scenes.map(sc => (
				<SceneCardView
					key={sc.path}
					scene={sc}
					act={act}
					chapter={chapter}
					focused={sc.path === focusedScenePath}
					onOpen={onOpenScene}
					onReorderHere={(droppedPath) => onReorder(droppedPath, sc.path, chapter)}
					onMoveHere={(droppedPath) => onMoveScene(droppedPath, chapter.dir)}
					dragRef={dragRef}
				/>
			))}
			<button className={'scene-add' + (overEnd ? ' over' : '')} onClick={handleNewScene}>+ New scene</button>
		</div>
	);
}

function SceneCardView({
	scene, act, chapter, focused, onOpen, onReorderHere, onMoveHere, dragRef,
}: {
	scene: SceneCard;
	act: Act;
	chapter: Chapter;
	focused: boolean;
	onOpen: (p: string) => void;
	onReorderHere: (droppedPath: string) => void;
	onMoveHere: (droppedPath: string) => void;

	dragRef: React.MutableRefObject<DragPayload>;
}) {
	const { service, reload, project } = useProjectContext();
	const { openCodexEntry } = useAppState();
	const fa = getDefaultFileAdapter();
	const [editingTitle, setEditingTitle] = React.useState(false);
	const [editingSummary, setEditingSummary] = React.useState(false);
	const [draftTitle, setDraftTitle] = React.useState(scene.title);
	const [draftSummary, setDraftSummary] = React.useState(scene.summary);
	const [overTop, setOverTop] = React.useState(false);
	const [menuOpen, setMenuOpen] = React.useState(false);
	const [metaOpen, setMetaOpen] = React.useState(false);

	React.useEffect(() => { setDraftTitle(scene.title); setDraftSummary(scene.summary); }, [scene.title, scene.summary]);

	const openChipEntry = (e: React.MouseEvent, name: string, preferCategories: Array<keyof Codex>) => {
		e.stopPropagation();
		if (!project) { return; }
		const lower = name.toLowerCase();
		const ordered: Array<keyof Codex> = [...preferCategories, 'characters', 'places', 'items', 'lore', 'factions', 'symbols', 'arguments'];
		const seen = new Set<keyof Codex>();
		for (const cat of ordered) {
			if (seen.has(cat)) { continue; }
			seen.add(cat);
			const entry = project.codex[cat]?.find(en => en.name.toLowerCase() === lower
				|| (en.aliases ?? []).some(a => a.toLowerCase() === lower));
			if (entry) { openCodexEntry({ path: entry.path, category: cat }); return; }
		}
	};

	const persistFm = async (mutator: (fm: Frontmatter) => Frontmatter) => {
		if (!service) { return; }
		try {
			const raw = await fa.readText(scene.path);
			const { frontmatter, body } = parseFrontmatter(raw);
			const next = mutator(frontmatter);
			await fa.writeText(scene.path, serializeFrontmatter(next, body));
			await reload();
		} catch (e) { console.error('persistFm', e); }
	};

	const onDragStart = (e: React.DragEvent) => {
		dragRef.current = { scenePath: scene.path, fromActDir: act.dir, fromChapterDir: chapter.dir };
		e.dataTransfer.effectAllowed = 'move';
	};
	const onDragOver = (e: React.DragEvent) => {
		if (!dragRef.current || dragRef.current.scenePath === scene.path) { return; }
		e.preventDefault();
		e.stopPropagation();
		setOverTop(true);
	};
	const onDragLeave = () => setOverTop(false);
	const onDrop = (e: React.DragEvent) => {
		e.preventDefault();
		e.stopPropagation();
		const payload = dragRef.current;
		setOverTop(false);
		dragRef.current = null;
		if (!payload) { return; }
		if (payload.fromChapterDir === chapter.dir) {
			onReorderHere(payload.scenePath);
		} else {
			onMoveHere(payload.scenePath);
		}
	};

	const cycleStatus = () => {
		const seq: SceneCard['status'][] = ['draft', 'revised', 'polished', 'locked'];
		const next = seq[(seq.indexOf(scene.status) + 1) % seq.length];
		persistFm(fm => ({ ...fm, status: next }));
	};

	const handleDelete = async () => {
		if (!await confirm(`Move scene "${scene.title}" to Trash? It can be recovered from the project .inkwell/trash folder.`, { confirmLabel: 'Move to Trash', danger: true })) { return; }
		if (!service) { return; }
		try {
			await service.deleteFile(scene.path);
			await reload();
		} catch (e) { console.error('delete', e); }
	};

	return (
		<div
			className={'scene status-' + scene.status + (focused ? ' focused' : '') + (overTop ? ' drop-target' : '')}
			draggable
			onDragStart={onDragStart}
			onDragOver={onDragOver}
			onDragLeave={onDragLeave}
			onDrop={onDrop}
			onClick={() => { if (!editingTitle && !editingSummary) { onOpen(scene.path); } }}
		>
			<div className="scene-h">
				<span className="handle"><Grip /></span>
				{editingTitle ? (
					<input
						autoFocus
						className="scene-title-input"
						value={draftTitle}
						onChange={e => setDraftTitle(e.target.value)}
						onBlur={() => { setEditingTitle(false); persistFm(fm => ({ ...fm, title: draftTitle })); }}
						onKeyDown={e => {
							if (e.key === 'Enter') { (e.currentTarget as HTMLInputElement).blur(); }
							if (e.key === 'Escape') { setDraftTitle(scene.title); setEditingTitle(false); }
						}}
						onClick={e => e.stopPropagation()}
					/>
				) : (
					<span className="title">
						{scene.title}
					</span>
				)}
				<span className="scene-meta-inline">
					{scene.pov && <span className="m-chip pov" title={`POV: ${scene.pov}`}>{scene.pov}</span>}
					{scene.chapter > 0 && <span className="m-chip ch" title={`Chapter ${scene.chapter}`}>Ch {scene.chapter}</span>}
					<span className="wc">{formatWordCount(scene.wordCount)}</span>
				</span>
				<span className="menu" onClick={e => { e.stopPropagation(); setMenuOpen(o => !o); }}>
					<More size={14} />
				</span>
				{menuOpen && (
					<div className="scene-menu" onClick={e => e.stopPropagation()}>
						<button onClick={() => { setMenuOpen(false); setEditingTitle(true); }}>Rename</button>
						<button onClick={() => { setMenuOpen(false); setEditingSummary(true); }}>Edit summary</button>
						<button onClick={() => { setMenuOpen(false); setMetaOpen(true); }}>Metadata…</button>
						<button onClick={() => { setMenuOpen(false); handleDelete(); }}>Delete</button>
					</div>
				)}
				{metaOpen && <SceneMetadataModal scenePath={scene.path} onClose={() => setMetaOpen(false)} />}
			</div>
			{editingSummary ? (
				<textarea
					autoFocus
					className="scene-summary-input"
					rows={3}
					value={draftSummary}
					onChange={e => setDraftSummary(e.target.value)}
					onBlur={() => { setEditingSummary(false); persistFm(fm => ({ ...fm, summary: draftSummary })); }}
					onClick={e => e.stopPropagation()}
					onKeyDown={e => {
						if (e.key === 'Escape') { setDraftSummary(scene.summary); setEditingSummary(false); }
					}}
				/>
			) : (
				<div className="scene-summary">
					{scene.summary || <span style={{ color: 'var(--ink-faint)' }}>Add summary…</span>}
				</div>
			)}
			<div className="scene-meta">
				<span className={`pill status ${scene.status}`} onClick={e => { e.stopPropagation(); cycleStatus(); }} title="Click to cycle: Draft → Revised → Polished → Locked">
					<span className="dot" />
					{scene.status[0].toUpperCase() + scene.status.slice(1)}
				</span>
				{scene.beat && (
					<span className="pill beat">
						<span className="glyph">✦</span> {scene.beat}
					</span>
				)}
				{scene.pov && <span className="pill pov">POV: {scene.pov}</span>}
				{(scene.revisionMustChange || scene.revisionMustSurvive || scene.revisionEarns) && (
					<span className="pill intent" title={scene.revisionMustChange || scene.revisionMustSurvive || scene.revisionEarns}>
						Revision intent
					</span>
				)}
				{(scene.protectedRegister || scene.protectedMotifs?.length || scene.intentionalRepetitions?.length) ? (
					<span className="pill protected" title={scene.protectedRegister || 'Protected motif or intentional repetition'}>
						Protected
					</span>
				) : null}
			</div>
			{(scene.charactersPresent.length > 0 || scene.location) && (
				<div className="scene-codex">
					{scene.charactersPresent.map(c => (
						<span
							className="chip"
							key={c}
							title={`Open codex entry: ${c}`}
							onClick={e => openChipEntry(e, c, ['characters'])}
						>
							<span className="glyph">◇</span> {c}
						</span>
					))}
					{scene.location && (
						<span
							className="chip"
							title={`Open codex entry: ${scene.location}`}
							onClick={e => openChipEntry(e, scene.location!, ['places'])}
						>
							<span className="glyph">◇</span> {scene.location}
						</span>
					)}
				</div>
			)}
		</div>
	);
}

/**
 * Corkboard — Scrivener-style colored index cards laid out in chapter rows.
 * Color is by scene status (draft/revised/polished/locked) with optional
 * grouping by beat. Click to open; editing is available from the card menu.
 */
function CorkboardView({ acts, onOpenScene }: { acts: Act[]; onOpenScene: (p: string) => void }) {
	const [groupBy, setGroupBy] = React.useState<'status' | 'beat' | 'pov'>('status');

	const colorOf = (s: SceneCard): string => {
		if (groupBy === 'status') {
			switch (s.status) {
				case 'draft': return 'var(--paper-deep)';
				case 'revised': return 'var(--gold-tint)';
				case 'polished': return 'var(--ok-sage-tint, #cfddc0)';
				case 'locked': return 'var(--rule-warm, #c2b89e)';
			}
		}
		if (groupBy === 'beat') {
			const b = (s.beat ?? '').toLowerCase();
			if (b.includes('midpoint')) { return 'var(--gold)'; }
			if (b.includes('catalyst') || b.includes('break')) { return 'var(--warn-amber)'; }
			if (b.includes('all is lost') || b.includes('dark')) { return 'var(--warn-red)'; }
			if (b.includes('opening')) { return 'var(--ok-sage)'; }
			if (b.includes('final')) { return 'var(--ok-sage)'; }
			return 'var(--paper-deep)';
		}
		// pov
		if (!s.pov) { return 'var(--paper-deep)'; }
		// Stable hash → hue
		let h = 0;
		for (let i = 0; i < s.pov.length; i++) { h = (h * 31 + s.pov.charCodeAt(i)) % 360; }
		return `hsl(${h}, 40%, 80%)`;
	};

	return (
		<div className="corkboard">
			<div className="corkboard-toolbar">
				<span className="corkboard-label">Color by:</span>
				<div className="corkboard-seg">
					{(['status', 'beat', 'pov'] as const).map(g => (
						<button key={g} className={groupBy === g ? 'on' : ''} onClick={() => setGroupBy(g)}>{g}</button>
					))}
				</div>
				<div className="corkboard-legend">
					{groupBy === 'status' && <>
						<span><span className="sw" style={{ background: 'var(--paper-deep)' }} /> Draft</span>
						<span><span className="sw" style={{ background: 'var(--gold-tint)' }} /> Revised</span>
						<span><span className="sw" style={{ background: 'var(--ok-sage-tint, #cfddc0)' }} /> Polished</span>
						<span><span className="sw" style={{ background: 'var(--rule-warm, #c2b89e)' }} /> Locked</span>
					</>}
					{groupBy === 'beat' && <>
						<span><span className="sw" style={{ background: 'var(--ok-sage)' }} /> Opening / Final</span>
						<span><span className="sw" style={{ background: 'var(--warn-amber)' }} /> Catalyst / Break</span>
						<span><span className="sw" style={{ background: 'var(--gold)' }} /> Midpoint</span>
						<span><span className="sw" style={{ background: 'var(--warn-red)' }} /> All is lost</span>
					</>}
					{groupBy === 'pov' && <span style={{ color: 'var(--ink-faint)', fontStyle: 'italic' }}>One color per POV character (stable hash)</span>}
				</div>
			</div>
			<div className="corkboard-scroll">
				{acts.map(act => (
					<div key={act.id} className="corkboard-act">
						<div className="corkboard-act-h">{act.title}</div>
						{act.chapters.map(ch => (
							<div key={ch.id} className="corkboard-row">
								<div className="corkboard-row-h">{ch.title}</div>
								<div className="corkboard-cards">
									{ch.scenes.map(s => (
										<button key={s.path} className="corkboard-card"
											style={{ background: colorOf(s) }}
											onClick={() => onOpenScene(s.path)}>
											<div className="cb-card-title">{s.title}</div>
											{s.beat && <div className="cb-card-beat">{s.beat}</div>}
											{s.summary && <div className="cb-card-summary">{s.summary.length > 120 ? s.summary.slice(0, 117) + '…' : s.summary}</div>}
											<div className="cb-card-foot">
												<span className="cb-card-wc">{s.wordCount.toLocaleString()}w</span>
												{s.pov && <span className="cb-card-pov">{s.pov}</span>}
											</div>
										</button>
									))}
								</div>
							</div>
						))}
					</div>
				))}
			</div>
		</div>
	);
}

function MatrixView({ acts }: { acts: Act[] }) {
	const subplots = ['Main arc', 'Subplot A', 'Subplot B'];
	const allScenes = acts.flatMap(a => a.chapters.flatMap(c => c.scenes.map(s => ({ ...s, chapter: c.title }))));
	const { openScene } = useAppState();
	return (
		<div className="matrix">
			<table>
				<thead>
					<tr>
						<th></th>
						{allScenes.map(s => (
							<th key={s.path} style={{ minWidth: 110 }} onClick={() => openScene(s.path)}>
								{s.title}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{subplots.map(sp => (
						<tr key={sp}>
							<td className="row-label">{sp}</td>
							{allScenes.map(s => (
								<td key={s.path}>
									{s.charactersPresent.length > 0 && sp === 'Main arc' ? '●' : '—'}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

function OutlineView({ acts, onOpenScene }: { acts: Act[]; onOpenScene: (p: string) => void }) {
	return (
		<div className="outline">
			{acts.map(a => (
				<div className="outline-act" key={a.id}>
					<div className="ah">
						{a.title}
						<span className="sub">{a.chapters.length} chapters · {a.wordCount.toLocaleString()} words</span>
					</div>
					{a.chapters.map(ch => (
						<div className="outline-chapter" key={ch.id}>
							<div className="ch">{ch.title}
								<span className="sub">{ch.wordCount.toLocaleString()} words</span>
							</div>
							{ch.scenes.map(sc => (
								<div className="outline-scene" key={sc.path} onClick={() => onOpenScene(sc.path)}>
									<span className="dot" />
									<span>{sc.title}</span>
									<span className="summary"> — {sc.summary}</span>
								</div>
							))}
						</div>
					))}
				</div>
			))}
		</div>
	);
}
