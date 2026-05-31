/*---------------------------------------------------------------------------------------------
 *  Inkwell — Insights view (replaces the static Relations graph).
 *
 *  Three tabs, all driven by deterministic NLP over the prose on disk:
 *    People  — co-occurrence force graph + presence timeline per character
 *    Plot    — promises/payoffs + scenes that look like near-duplicates
 *    Voice   — per-POV stylometry table
 *
 *  No LLM. No network. Re-runs when the manuscript changes.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProject, useProjectContext } from '../state/ProjectContext.js';
import { useAppState } from './App.js';
import {
	buildInsights,
	type InsightsModel,
	type PresenceData,
	type CoOccurrenceEdge,
} from '../services/insightsService.js';
import {
	analyzeProseRisks,
	type ProseRisksModel,
	type Finding,
} from '../services/proseRisksService.js';
import {
	readEditorialDecisions,
	saveEditorialDecision,
	type EditorialDecision,
	type EditorialDecisionKind,
} from '../services/editorialDecisionService.js';
import { prompt as askPrompt } from './Dialogs.js';

type Tab = 'People' | 'Plot' | 'Voice' | 'Pattern review';

export function InsightsView() {
	const project = useProject();
	const { service } = useProjectContext();
	const [tab, setTab] = React.useState<Tab>('People');
	const [model, setModel] = React.useState<InsightsModel | null>(null);
	const [risks, setRisks] = React.useState<ProseRisksModel | null>(null);
	const [loading, setLoading] = React.useState(true);
	const [err, setErr] = React.useState<string | null>(null);

	// Cancellation guard — if the user navigates away mid-analysis (or kicks
	// off a fresh refresh) the in-flight work must not commit its result. The
	// previous code kept analyzing 41 scenes in the background after a Plan→
	// Write switch, stealing cycles and warning React about state updates on
	// an unmounted component.
	const runIdRef = React.useRef(0);
	const run = React.useCallback(async () => {
		if (!project || !service) { return; }
		const myId = ++runIdRef.current;
		setLoading(true); setErr(null);
		const t0 = performance.now();
		try {
			const [m, r] = await Promise.all([
				buildInsights(project, service.adapter),
				analyzeProseRisks(project, service.adapter),
			]);
			if (myId !== runIdRef.current) { return; }
			setModel(m);
			setRisks(r);
			// eslint-disable-next-line no-console
			console.log(`[insights] built in ${Math.round(performance.now() - t0)}ms - ${r.totals.findings} prose-pattern candidates across ${r.totals.scenesScanned} scenes`);
		} catch (e) {
			if (myId !== runIdRef.current) { return; }
			setErr(e instanceof Error ? e.message : String(e));
		} finally {
			if (myId === runIdRef.current) { setLoading(false); }
		}
	}, [project, service]);

	React.useEffect(() => {
		void run();
		// Bumping the run id on unmount drops the in-flight result. The
		// analysis itself can't be aborted (no AbortController plumbed in
		// yet), but its setState will no-op so the UI stays consistent.
		return () => { runIdRef.current++; };
	}, [run]);

	if (loading && !model) {
		return <div className="ins-loading">Analyzing manuscript…</div>;
	}
	if (err) {
		return <div className="ins-empty"><h3>Could not analyze.</h3><p>{err}</p><button className="btn" onClick={() => void run()}>Retry</button></div>;
	}
	if (!model || model.totalScenes === 0) {
		return <div className="ins-empty"><h3>Nothing to analyze yet.</h3><p>Write a few scenes and add some characters or places to Worldbuilding, then come back.</p></div>;
	}

	return (
		<div className="insights">
			<div className="ins-toolbar">
				<div className="ins-title">
					<div className="t">Insights</div>
					<div className="sub">
						{model.totalScenes} scene{model.totalScenes === 1 ? '' : 's'} · {model.totalWords.toLocaleString()} words
						{model.skippedNoBody > 0 && ` · ${model.skippedNoBody} empty`}
					</div>
				</div>
				<div className="ins-tabs">
					{(['People', 'Plot', 'Voice', 'Pattern review'] as Tab[]).map(t => (
						<button key={t} className={'ins-tab' + (tab === t ? ' active' : '')} onClick={() => setTab(t)}>{t}</button>
					))}
				</div>
				<button className="btn ghost" onClick={() => void run()} title="Re-run analysis from disk">Refresh</button>
			</div>
			<div className="ins-body">
				{tab === 'People' && <PeopleTab model={model} />}
				{tab === 'Plot' && <PlotTab model={model} />}
				{tab === 'Voice' && <VoiceTab model={model} />}
				{tab === 'Pattern review' && <ProseRisksTab risks={risks} />}
			</div>
		</div>
	);
}

// ─── People tab ──────────────────────────────────────────────────────────

function PeopleTab({ model }: { model: InsightsModel }) {
	const { openCodexEntry } = useAppState();
	const [selected, setSelected] = React.useState<string | null>(null);

	const layout = React.useMemo(() => layoutCoOccurrence(model.presence, model.coOccurrence), [model]);
	const selectedPresence = selected ? model.presence.find(p => p.entryPath === selected) ?? null : null;

	if (model.presence.length === 0) {
		return <div className="ins-empty inline"><p>No codex entries are mentioned in the prose yet.</p></div>;
	}

	return (
		<div className="ins-people">
			<div className="ins-graph-card">
				<div className="ins-card-h">
					<div className="t">Co-occurrence graph</div>
					<div className="sub">Edges weighted by how often two characters appear in the same scene. Node size = total mentions. Click a node to see when they're on the page.</div>
				</div>
				<svg viewBox="0 0 880 540" className="ins-graph-svg">
					{layout.edges.map((e, i) => {
						const a = layout.nodes.find(n => n.id === e.a);
						const b = layout.nodes.find(n => n.id === e.b);
						if (!a || !b) { return null; }
						const w = Math.min(4, 0.4 + e.weight * 0.35);
						const op = Math.min(0.85, 0.18 + e.weight * 0.05);
						return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--ink-mute)" strokeOpacity={op} strokeWidth={w} />;
					})}
					{layout.nodes.map(n => {
						const r = 5 + Math.sqrt(n.totalMentions) * 1.6;
						const isSel = selected === n.id;
						return (
							<g key={n.id} style={{ cursor: 'pointer' }} onClick={() => setSelected(isSel ? null : n.id)}>
								<circle cx={n.x} cy={n.y} r={r}
									fill={CATEGORY_COLOR[n.category] ?? 'var(--ink)'}
									stroke={isSel ? 'var(--gold-deep)' : 'var(--paper)'}
									strokeWidth={isSel ? 3 : 2} />
								<text x={n.x + r + 4} y={n.y + 4} fontFamily="var(--serif)" fontSize="12.5" fill="var(--ink)">{n.name}</text>
							</g>
						);
					})}
				</svg>
				<div className="ins-legend">
					{Object.entries(CATEGORY_COLOR).map(([cat, col]) => (
						<span key={cat}><span className="swatch" style={{ background: col }} /> {cat}</span>
					))}
				</div>
			</div>

			<div className="ins-side">
				<div className="ins-card-h">
					<div className="t">Presence timeline</div>
					<div className="sub">{selectedPresence ? selectedPresence.entryName : 'Click a node in the graph.'}</div>
				</div>
				{selectedPresence ? (
					<PresenceDetail
						data={selectedPresence}
						sceneCount={model.totalScenes}
						scenes={model.scenes}
						onOpenEntry={() => openCodexEntry({ path: selectedPresence.entryPath, category: selectedPresence.category as never })}
					/>
				) : (
					<TopEntriesList presence={model.presence} onPick={p => setSelected(p.entryPath)} />
				)}
			</div>
		</div>
	);
}

function PresenceDetail({
	data, sceneCount, scenes, onOpenEntry,
}: {
	data: PresenceData; sceneCount: number; scenes: InsightsModel['scenes']; onOpenEntry: () => void;
}) {
	const firstTitle = scenes[data.firstSceneIdx]?.title ?? '?';
	const lastTitle = scenes[data.lastSceneIdx]?.title ?? '?';
	const absenceStartTitle = data.longestAbsenceAfter !== null ? scenes[data.longestAbsenceAfter]?.title : null;

	return (
		<>
			<div className="ins-stat-row">
				<div className="stat"><span className="lab">Total mentions</span><span className="val">{data.totalMentions}</span></div>
				<div className="stat"><span className="lab">Scenes appeared</span><span className="val">{data.appearances.length} / {sceneCount}</span></div>
				<div className="stat"><span className="lab">Longest absence</span><span className="val">{data.longestAbsence} scenes</span></div>
			</div>
			<div className="ins-strip" title="Each tick is one scene in manuscript order. Filled = appears.">
				{Array.from({ length: sceneCount }).map((_, i) => {
					const here = data.appearances.find(a => a.sceneIdx === i);
					const cls = here ? 'on' : (i >= data.firstSceneIdx && i <= data.lastSceneIdx ? 'gap' : 'off');
					return <span key={i} className={'tick ' + cls} title={`${scenes[i]?.title ?? ''}${here ? ` · ${here.mentionCount} mention${here.mentionCount === 1 ? '' : 's'}` : ''}`} />;
				})}
			</div>
			<div className="ins-notes">
				<div>First: <em>{firstTitle}</em></div>
				<div>Last: <em>{lastTitle}</em></div>
				{absenceStartTitle && data.longestAbsence >= 3 && (
					<div className="warn">{data.longestAbsence}-scene gap starting after <em>{absenceStartTitle}</em></div>
				)}
			</div>
			<button className="btn ghost" onClick={onOpenEntry} style={{ marginTop: 12 }}>Open entry</button>
		</>
	);
}

function TopEntriesList({ presence, onPick }: { presence: PresenceData[]; onPick: (p: PresenceData) => void }) {
	return (
		<div className="ins-top-list">
			<div className="lab">Most mentioned</div>
			{presence.slice(0, 12).map(p => (
				<button key={p.entryPath} className="ins-top-row" onClick={() => onPick(p)}>
					<span className="dot" style={{ background: CATEGORY_COLOR[p.category] ?? 'var(--ink)' }} />
					<span className="name">{p.entryName}</span>
					<span className="count">{p.totalMentions}</span>
				</button>
			))}
		</div>
	);
}

// ─── Plot tab ────────────────────────────────────────────────────────────

function PlotTab({ model }: { model: InsightsModel }) {
	const orphaned = model.promises.filter(p => p.status === 'orphaned');
	const resolved = model.promises.filter(p => p.status === 'resolved');

	return (
		<div className="ins-plot">
			<div className="ins-card">
				<div className="ins-card-h">
					<div className="t">Promises &amp; payoffs</div>
					<div className="sub">From scene frontmatter <code>promises:</code> and <code>payoffs:</code>. Orphaned promises are setups never paid off.</div>
				</div>
				<div className="ins-stat-row">
					<div className="stat"><span className="lab">Resolved</span><span className="val">{resolved.length}</span></div>
					<div className="stat warn"><span className="lab">Orphaned</span><span className="val">{orphaned.length}</span></div>
				</div>
				{orphaned.length === 0 && resolved.length === 0 && (
					<div className="ins-hint">No promises declared yet. Add <code>promises:</code> to a scene's frontmatter to start tracking setups.</div>
				)}
				{orphaned.length > 0 && (
					<div className="ins-promise-block">
						<div className="lab warn">Orphaned</div>
						{orphaned.map((p, i) => (
							<div key={i} className="ins-promise orphan">
								<div className="txt">{p.text}</div>
								<div className="meta">Set up in <em>{model.scenes[p.setupSceneIdx]?.title}</em></div>
							</div>
						))}
					</div>
				)}
				{resolved.length > 0 && (
					<div className="ins-promise-block">
						<div className="lab">Resolved</div>
						{resolved.map((p, i) => (
							<div key={i} className="ins-promise resolved">
								<div className="txt">{p.text}</div>
								<div className="meta">
									<em>{model.scenes[p.setupSceneIdx]?.title}</em> → <em>{p.payoffSceneIdx !== null ? model.scenes[p.payoffSceneIdx]?.title : '?'}</em>
								</div>
							</div>
						))}
					</div>
				)}
			</div>

			<div className="ins-card">
				<div className="ins-card-h">
					<div className="t">Similar scenes</div>
					<div className="sub">Pairs with high TF-IDF cosine similarity. Often a sign you wrote two versions of the same beat — or a sign of intentional thematic echo.</div>
				</div>
				{model.similarPairs.length === 0 ? (
					<div className="ins-hint">No scene pairs cross the similarity threshold — each scene reads as distinct.</div>
				) : (
					<table className="ins-table">
						<thead><tr><th>Scene A</th><th>Scene B</th><th style={{ textAlign: 'right' }}>Similarity</th></tr></thead>
						<tbody>
							{model.similarPairs.map((p, i) => (
								<tr key={i}>
									<td><em>{model.scenes[p.aSceneIdx]?.title}</em></td>
									<td><em>{model.scenes[p.bSceneIdx]?.title}</em></td>
									<td style={{ textAlign: 'right' }}>{Math.round(p.similarity * 100)}%</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</div>
		</div>
	);
}

// ─── Voice tab ───────────────────────────────────────────────────────────

function VoiceTab({ model }: { model: InsightsModel }) {
	if (model.povStats.length === 0) {
		return (
			<div className="ins-empty inline">
				<p>No scenes have a <code>pov:</code> declared in frontmatter, so there's nothing to compare.</p>
				<p className="hint">Set <code>pov: "Mara"</code> in a scene to enable voice analysis.</p>
			</div>
		);
	}
	return (
		<div className="ins-voice">
			<div className="ins-card">
				<div className="ins-card-h">
					<div className="t">Stylometric profile by POV</div>
					<div className="sub">Voice consistency check. Large swings in avg sentence length or type-token ratio between POVs can be intentional — or accidental drift.</div>
				</div>
				<table className="ins-table">
					<thead>
						<tr>
							<th>POV</th>
							<th style={{ textAlign: 'right' }}>Scenes</th>
							<th style={{ textAlign: 'right' }}>Words</th>
							<th style={{ textAlign: 'right' }} title="Mean sentence length, in tokens">Avg sentence</th>
							<th style={{ textAlign: 'right' }} title="Mean token character length">Avg word</th>
							<th style={{ textAlign: 'right' }} title="Unique tokens ÷ total tokens. Closer to 1 = more varied vocabulary.">TTR</th>
							<th>Top content words</th>
						</tr>
					</thead>
					<tbody>
						{model.povStats.map(s => (
							<tr key={s.pov}>
								<td><strong>{s.pov}</strong></td>
								<td style={{ textAlign: 'right' }}>{s.sceneCount}</td>
								<td style={{ textAlign: 'right' }}>{s.wordCount.toLocaleString()}</td>
								<td style={{ textAlign: 'right' }}>{s.avgSentenceLen}</td>
								<td style={{ textAlign: 'right' }}>{s.avgWordLen}</td>
								<td style={{ textAlign: 'right' }}>{s.typeTokenRatio}</td>
								<td>{s.topWords.map(w => w.word).join(', ')}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</div>
	);
}

// ─── Pattern-review tab ────────────────────────────────────────────────
//
// Deterministic NLP findings from proseRisksService. The doctrine here is:
// signal, never convict. Every finding shows its diagnostic code, the one-
// line definition, the rationale, and — when present — a diegetic-exception
// hint so the writer can preserve, revise, or defend. No auto-fixes.

function ProseRisksTab({ risks }: { risks: ProseRisksModel | null }) {
	const { openScene } = useAppState();
	const { service } = useProjectContext();
	const [selectedScene, setSelectedScene] = React.useState<string | null>(null);
	const [decisions, setDecisions] = React.useState<EditorialDecision[]>([]);

	React.useEffect(() => {
		if (!service) { setDecisions([]); return; }
		void readEditorialDecisions(service.adapter, service.projectRoot).then(setDecisions);
	}, [service]);

	if (!risks) {
		return <div className="ins-loading">Scanning prose for rereading candidates...</div>;
	}
	if (risks.scenes.length === 0) {
		return <div className="ins-empty inline"><p>Nothing to scan — no scene bodies on disk.</p></div>;
	}

	const observationCount = (scene: ProseRisksModel['scenes'][number]) => scene.findings.reduce((n, f) => n + f.count, 0);
	const pendingCount = (scene: ProseRisksModel['scenes'][number]) => scene.findings.reduce((n, f) => n + (f.authorProtection ? 0 : f.count), 0);
	const sortedScenes = [...risks.scenes].sort((a, b) => pendingCount(b) - pendingCount(a) || observationCount(b) - observationCount(a));
	const focus = selectedScene
		? risks.scenes.find(s => s.scenePath === selectedScene) ?? sortedScenes[0]
		: sortedScenes[0];
	const findingKey = (scenePath: string, finding: Finding) =>
		`pattern-review|${scenePath}|${finding.patternId}|${finding.firstLine}|${finding.snippet}`;
	const decide = async (scenePath: string, finding: Finding, decision: EditorialDecisionKind) => {
		if (!service) { return; }
		let reason: string | undefined;
		if (decision === 'protect') {
			const entered = await askPrompt('What is deliberately protected here?', '');
			if (entered === null) { return; }
			reason = entered.trim() || undefined;
		}
		const next = await saveEditorialDecision(service.adapter, service.projectRoot, {
			findingKey: findingKey(scenePath, finding),
			decision,
			source: 'pattern-review',
			ruleId: finding.patternId,
			ruleLabel: finding.label,
			scenePath,
			excerpt: finding.snippet,
			reason,
		});
		setDecisions(next);
	};

	return (
		<div className="ins-risks">
			<div className="ins-card" style={{ marginBottom: 16 }}>
				<div className="ins-card-h">
					<div className="t">Pattern review</div>
					<div className="sub">
						Deterministic rereading candidates, not a quality score. Concentration triggers are provisional until compared with your own project and POV baselines. Preserve, revise, or dismiss by intent.
					</div>
				</div>
				<div className="ins-stat-row">
					<div className="stat"><span className="lab">Scenes scanned</span><span className="val">{risks.totals.scenesScanned}</span></div>
					<div className="stat"><span className="lab">Words</span><span className="val">{risks.totals.totalWords.toLocaleString()}</span></div>
					<div className="stat"><span className="lab">Candidates</span><span className="val">{(risks.totals.findings - risks.totals.contextualized).toLocaleString()}</span></div>
					<div className="stat"><span className="lab">Contextualized</span><span className="val">{risks.totals.contextualized.toLocaleString()}</span></div>
					<div className="stat"><span className="lab">Scenes to review</span><span className="val">{risks.totals.scenesWithCandidates}</span></div>
					<div className="stat"><span className="lab">Language</span><span className="val" style={{ fontFamily: 'var(--mono)', fontSize: 14 }}>{risks.language}</span></div>
				</div>
			</div>

			<div className="ins-risks-grid">
				<div className="ins-risks-scenes">
					<div className="ins-card-h"><div className="t">Scenes (by candidate count)</div></div>
					{sortedScenes.slice(0, 60).map(s => (
						<button key={s.scenePath}
							className={'ins-risk-scene-row' + (focus?.scenePath === s.scenePath ? ' on' : '')}
							onClick={() => setSelectedScene(s.scenePath)}
							title={`${s.findings.length} unique pattern candidate(s) surfaced`}>
							<span className="title"><em>{s.sceneTitle}</em></span>
							<span className="count">{s.findings.length}</span>
							<span className="score">{pendingCount(s)}</span>
						</button>
					))}
					{sortedScenes.length > 60 && (
						<div className="ins-hint" style={{ paddingTop: 6 }}>Showing top 60 of {sortedScenes.length} scenes.</div>
					)}
				</div>

				<div className="ins-risks-detail">
					{focus ? (
						<>
							<div className="ins-card-h">
								<div className="t">
									<em>{focus.sceneTitle}</em>{' '}
									<span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-faint)' }}>
										{pendingCount(focus)} to consider · {observationCount(focus)} surfaced
									</span>
								</div>
								<div className="sub">
									{focus.wordCount.toLocaleString()} words · {focus.sentenceCount} sentence{focus.sentenceCount === 1 ? '' : 's'} · sentence-CV {focus.sentenceCV.toFixed(2)}
								</div>
								<div style={{ marginTop: 6 }}>
									<button className="btn ghost" onClick={() => openScene(focus.scenePath)}>Open scene</button>
								</div>
							</div>
							{(focus.protectedRegister || focus.protectedMotifs.length || focus.intentionalRepetitions.length) ? (
								<div className="ins-protection-note">
									<strong>Author context.</strong>
									{focus.protectedRegister && <> Register: {focus.protectedRegister}.</>}
									{focus.protectedMotifs.length > 0 && <> Protected motifs: {focus.protectedMotifs.join(', ')}.</>}
									{focus.intentionalRepetitions.length > 0 && <> Deliberate repeats: {focus.intentionalRepetitions.join(', ')}.</>}
								</div>
							) : null}

							{focus.findings.length === 0 ? (
								<div className="ins-hint">No surfaced patterns in this scene. Strange sentences and earned compressions still live here; the tool can only see what is listed in the pattern bank.</div>
							) : (
								<div className="ins-findings">
									{focus.findings.map((f, i) => (
										<FindingCard
											key={i}
											f={f}
											recorded={decisions.find(item => item.findingKey === findingKey(focus.scenePath, f))}
											onDecision={decision => void decide(focus.scenePath, f, decision)}
										/>
									))}
								</div>
							)}
						</>
					) : null}
				</div>
			</div>

			{risks.totals.topPatterns.length > 0 && (
				<div className="ins-card" style={{ marginTop: 16 }}>
					<div className="ins-card-h"><div className="t">Most-recurring patterns across the manuscript</div></div>
					<table className="ins-table">
						<thead><tr><th>Pattern</th><th>Code</th><th style={{ textAlign: 'right' }}>Total hits</th></tr></thead>
						<tbody>
							{risks.totals.topPatterns.map(p => (
								<tr key={p.patternId}>
									<td>{p.label}</td>
									<td><span className="ins-code-badge">{p.code}</span></td>
									<td style={{ textAlign: 'right' }}>{p.count}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}

function FindingCard({ f, recorded, onDecision }: {
	f: Finding;
	recorded?: EditorialDecision;
	onDecision: (decision: EditorialDecisionKind) => void;
}) {
	const [expanded, setExpanded] = React.useState(false);
	const actions: Array<{ id: EditorialDecisionKind; label: string }> = [
		{ id: 'keep', label: 'Keep' },
		{ id: 'revise', label: 'Revise' },
		{ id: 'cut', label: 'Cut' },
		{ id: 'no-action', label: 'No action' },
		{ id: 'protect', label: 'Protect voice' },
	];
	return (
		<div className={'ins-finding' + (recorded ? ' decided' : '')}>
			<div className="ins-finding-h">
				<span className="ins-code-badge" title={f.codeName}>{f.code}</span>
				<span className="label">{f.label}</span>
				<span className="count">×{f.count}</span>
				{f.severity && <span className={'ins-sev ins-sev-' + f.severity}>{f.severity}</span>}
			</div>
			<div className="ins-finding-snippet">{f.snippet}</div>
			<div className="clinic-decisions">
				{actions.map(action => (
					<button
						key={action.id}
						className={recorded?.decision === action.id ? 'on' : ''}
						onClick={() => onDecision(action.id)}
					>{action.label}</button>
				))}
				{recorded?.reason && <em title={recorded.reason}>protected note saved</em>}
			</div>
			{f.authorProtection && (
				<div className="ins-author-protection">
					<strong>Contextualized:</strong> {f.authorProtection}. Kept visible, removed from the unresolved recurrence count.
				</div>
			)}
			<button className="link-btn" onClick={() => setExpanded(v => !v)} style={{ marginTop: 4 }}>
				{expanded ? 'Hide details' : 'Why this was surfaced'}
			</button>
			{expanded && (
				<div className="ins-finding-why">
					<div><strong>{f.code}</strong> — <em>{f.codeName}</em></div>
					<div style={{ marginTop: 4 }}>{f.rationale}</div>
					{f.diegeticHint && (
						<div className="ins-diegetic">
							<strong>Diegetic exception:</strong> {f.diegeticHint}
						</div>
					)}
					{f.firstLine > 0 && (
						<div style={{ marginTop: 4, fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-faint)' }}>
							First match around body line {f.firstLine}.
						</div>
					)}
				</div>
			)}
		</div>
	);
}

// ─── Co-occurrence layout (pure SVG, ~100 iterations) ───────────────────
//
// We can't import d3-force without bloating the bundle, so this is a small
// hand-rolled spring sim: nodes repel, edges pull, all points drift toward
// center. Initial seed scatters by category to give the layout a head start.

interface LayoutNode {
	id: string;
	name: string;
	category: string;
	totalMentions: number;
	x: number;
	y: number;
}

interface LayoutEdge { a: string; b: string; weight: number }

const CATEGORY_COLOR: Record<string, string> = {
	characters: 'var(--ink)',
	places: 'var(--ok-sage)',
	items: 'var(--gold)',
	lore: 'var(--warn-amber)',
	factions: 'var(--warn-red)',
	symbols: 'var(--gold-deep)',
	arguments: 'var(--ink-mute)',
};

function layoutCoOccurrence(presence: PresenceData[], edges: CoOccurrenceEdge[]): { nodes: LayoutNode[]; edges: LayoutEdge[] } {
	const W = 880, H = 540;
	const cx = W / 2, cy = H / 2;

	// Only nodes that appear in the prose. Cap to top 30 to keep the graph
	// legible — beyond that the spring sim spaghettis and the user can't read.
	const top = presence.slice(0, 30);
	const allowed = new Set(top.map(p => p.entryPath));

	const nodes: LayoutNode[] = top.map((p, i) => {
		const angle = (i / Math.max(1, top.length)) * Math.PI * 2;
		const r = 180 + Math.random() * 40;
		return {
			id: p.entryPath, name: p.entryName, category: p.category, totalMentions: p.totalMentions,
			x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r,
		};
	});

	const byId = new Map(nodes.map(n => [n.id, n]));
	const filteredEdges = edges.filter(e => allowed.has(e.a) && allowed.has(e.b));

	for (let iter = 0; iter < 120; iter++) {
		// Repulsion
		for (let i = 0; i < nodes.length; i++) {
			for (let j = i + 1; j < nodes.length; j++) {
				const a = nodes[i], b = nodes[j];
				const dx = b.x - a.x, dy = b.y - a.y;
				const d2 = Math.max(60, dx * dx + dy * dy);
				const f = 3500 / d2;
				const len = Math.sqrt(d2);
				a.x -= (dx / len) * f; a.y -= (dy / len) * f;
				b.x += (dx / len) * f; b.y += (dy / len) * f;
			}
		}
		// Attraction along edges, scaled by weight (capped so a single hot pair
		// doesn't collapse the rest).
		for (const e of filteredEdges) {
			const a = byId.get(e.a)!; const b = byId.get(e.b)!;
			if (!a || !b) { continue; }
			const w = Math.min(8, e.weight);
			const dx = b.x - a.x, dy = b.y - a.y;
			const f = 0.008 + w * 0.0035;
			a.x += dx * f; a.y += dy * f;
			b.x -= dx * f; b.y -= dy * f;
		}
		// Gentle pull to center
		for (const n of nodes) {
			n.x += (cx - n.x) * 0.004;
			n.y += (cy - n.y) * 0.004;
		}
	}

	// Clamp to viewport
	for (const n of nodes) {
		n.x = Math.max(40, Math.min(W - 40, n.x));
		n.y = Math.max(30, Math.min(H - 30, n.y));
	}

	return { nodes, edges: filteredEdges };
}
