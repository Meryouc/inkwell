/*---------------------------------------------------------------------------------------------
 *  Inkwell — Review view (M8 extended + M9 continuity).
 *
 *  Real JS-only diagnostics with continuity-engine integration, click-to-jump
 *  to scene, and AI-augmented editorial passes via the IAssistantProvider.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProject, useProjectContext } from '../../state/ProjectContext.js';
import { useAppState } from '../App.js';
import { computeProjectMetrics, ProjectMetrics } from '../../services/diagnostics.js';
import { runContinuity, ContinuityIssue } from '../../services/continuity.js';
import { getAssistantProvider, EditorialPass } from '../../services/aiProvider.js';
import { AUTHOR_CORPUS, genreProfile } from '../../services/authorCorpus.js';
import { getGenre } from '../../services/aiPresets.js';
import { readWellness } from '../../state/Wellness.js';
import { findEchoes, EchoHit } from '../../services/echoFinder.js';
import { ReviewPassPanel } from '../ReviewPassPanel.js';
import { runLineClinic, ClinicResult, LintHit } from '../../services/lineClinic.js';
import { runPovTenseLinter, SceneAssessment, DriftHit } from '../../services/povTenseLinter.js';
import { trackForeshadows, ThreadHit } from '../../services/foreshadowTracker.js';
import { findTypos, TypoHit } from '../../services/commonTypos.js';
import { getDefaultFileAdapter } from '../../services/fileAdapter.js';
import { parseFrontmatter } from '../../services/frontmatter.js';
import {
	readEditorialDecisions, saveEditorialDecision, type EditorialDecision,
	type EditorialDecisionKind,
} from '../../services/editorialDecisionService.js';
import { prompt as askPrompt } from '../Dialogs.js';

type Pass = 'Developmental' | 'Line' | 'Copy' | 'Continuity' | 'AI Passes';

export function ReviewView() {
	const project = useProject();
	const { service } = useProjectContext();
	const { openScene } = useAppState();
	const [pass, setPass] = React.useState<Pass>('Developmental');
	const [metrics, setMetrics] = React.useState<ProjectMetrics | null>(null);
	const [issues, setIssues] = React.useState<ContinuityIssue[]>([]);
	const [loading, setLoading] = React.useState(false);

	const recompute = React.useCallback(async () => {
		if (!project || !service) { return; }
		setLoading(true);
		try {
			const [m, i] = await Promise.all([
				computeProjectMetrics(project),
				runContinuity(project, service.adapter),
			]);
			setMetrics(m);
			setIssues(i);
		} finally {
			setLoading(false);
		}
	}, [project, service]);

	React.useEffect(() => { recompute(); }, [recompute]);

	const counts = {
		Developmental: metrics ? metrics.povShare.length : 0,
		Line: metrics ? metrics.scenes.reduce((a, s) => a + s.filterWordCount + s.cargoSentences, 0) : 0,
		Copy: 0,
		Continuity: issues.length,
		'AI Passes': 0,
	};

	return (
		<div className="review">
			<div className="review-tabs">
				{(['Developmental', 'Line', 'Copy', 'Continuity', 'AI Passes'] as Pass[]).map(p => (
					<button key={p}
						className={'review-tab' + (pass === p ? ' active' : '')}
						onClick={() => setPass(p)}>
						{p} <span className="count">{counts[p]}</span>
					</button>
				))}
				<div className="review-spacer" />
				<button className="btn review-pass" onClick={recompute} disabled={loading}>
					{loading ? 'Computing…' : 'Re-run pass'}
				</button>
			</div>

			<div className="review-body">
				<div className="review-ms">
					<ManuscriptSummary metrics={metrics} pass={pass} />
				</div>
				<div className="review-panel">
					<div className="diag-card editorial-doctrine">
						<strong>Evidence, not verdict.</strong> Diagnostics identify passages worth rereading.
						Keep or protect deliberate voice, motif, restraint, and register decisions.
					</div>
					{!metrics
						? <div style={{ fontFamily: 'var(--serif)', fontStyle: 'italic', color: 'var(--ink-mute)' }}>Computing diagnostics…</div>
						: pass === 'AI Passes' ? <ReviewPassPanel />
							: pass === 'Developmental' ? <DevelopmentalPanel metrics={metrics} openScene={openScene} />
								: pass === 'Line' ? <LinePanel metrics={metrics} openScene={openScene} />
									: pass === 'Continuity' ? <ContinuityPanel issues={issues} openScene={openScene} />
										: <CopyPanel />}
				</div>
			</div>
		</div>
	);
}

function ManuscriptSummary({ metrics, pass }: { metrics: ProjectMetrics | null; pass: Pass }) {
	if (!metrics || !metrics.scenes.length) {
		return <div style={{ fontFamily: 'var(--serif)', fontStyle: 'italic', color: 'var(--ink-mute)' }}>No scenes yet.</div>;
	}
	const total = metrics.scenes.length;
	const totals = metrics.scenes.reduce((acc, s) => ({
		filterWordCount: acc.filterWordCount + s.filterWordCount,
		fillerWordCount: acc.fillerWordCount + s.fillerWordCount,
		adverbCount: acc.adverbCount + s.adverbCount,
		passiveHints: acc.passiveHints + s.passiveHints,
		cargoSentences: acc.cargoSentences + s.cargoSentences,
	}), { filterWordCount: 0, fillerWordCount: 0, adverbCount: 0, passiveHints: 0, cargoSentences: 0 });

	return (
		<div className="editor">
			<div className="chapter-meta">Pass · {pass}</div>
			<h1>{pass === 'Continuity' ? 'Continuity check' : 'Diagnostics summary'}</h1>
			<p style={{ color: 'var(--ink-mute)', fontStyle: 'italic' }}>
				Computed across {total} scene{total === 1 ? '' : 's'} · {metrics.totalWords.toLocaleString()} words.
			</p>

			{pass === 'Line' && (
				<div style={{ marginTop: 24 }}>
					<p style={{ color: 'var(--ink-mute)', fontSize: 13 }}>
						Counts locate patterns for rereading. They are not defects and have no universal threshold.
					</p>
					<MetricRow label="Filter words (saw, felt, noticed, ...)" value={totals.filterWordCount} />
					<MetricRow label="Filler words (just, really, very, ...)" value={totals.fillerWordCount} />
					<MetricRow label="-ly adverbs" value={totals.adverbCount} />
					<MetricRow label="Passive-voice hints" value={totals.passiveHints} />
					<MetricRow label="Long multi-clause sentences (> 30 words)" value={totals.cargoSentences} />
				</div>
			)}

			{pass === 'Developmental' && (
				<div style={{ marginTop: 24 }}>
					<MetricRow label="Average sentence length" value={`${metrics.avgSentenceLength.toFixed(1)} words`} />
					<MetricRow label="Dialogue ratio" value={`${(metrics.dialogueRatio * 100).toFixed(1)}%`} />
					<MetricRow label="Reading ease (Flesch)" value={metrics.avgFlesch.toFixed(1)} />
					<MetricRow label="Distinct POVs" value={metrics.povShare.length || '(none tagged)'} />
				</div>
			)}

			{pass === 'Copy' && (
				<p style={{ color: 'var(--ink-mute)' }}>
					Start with offline spelling and typo checks below. Invoke an AI copy reading only for additional mechanical questions; it must not regularize voice or dialect.
				</p>
			)}

			{pass === 'Continuity' && (
				<p style={{ color: 'var(--ink-mute)' }}>
					Looks for attribute drift (codex vs prose), age impossibilities, double-presence, missing payoffs, silent speakers, and time-of-day regressions.
				</p>
			)}
		</div>
	);
}

function MetricRow({ label, value, warn }: { label: string; value: number | string; warn?: boolean }) {
	return (
		<div style={{
			display: 'flex',
			justifyContent: 'space-between',
			borderBottom: '1px solid var(--rule)',
			padding: '8px 0',
			fontFamily: 'var(--serif)',
			fontSize: 14,
		}}>
			<span style={{ color: 'var(--ink-soft)' }}>{label}</span>
			<span style={{
				color: warn ? 'var(--warn-amber)' : 'var(--ink)',
				fontVariantNumeric: 'tabular-nums',
				fontWeight: warn ? 600 : 400,
			}}>{value}</span>
		</div>
	);
}

function DevelopmentalPanel({ metrics, openScene }: { metrics: ProjectMetrics; openScene: (p: string) => void }) {
	const povColors = ['var(--ink)', 'var(--gold)', 'var(--ok-sage)', 'var(--warn-amber)', 'var(--warn-red)'];
	const expectedBeats = [
		{ pct: 1, name: 'Opening Image' },
		{ pct: 10, name: 'Catalyst' },
		{ pct: 20, name: 'Break into 2' },
		{ pct: 50, name: 'Midpoint' },
		{ pct: 75, name: 'All Is Lost' },
		{ pct: 99, name: 'Final Image' },
	];

	const maxPacing = Math.max(1, ...metrics.pacingPerScene.map(s => s.words));

	return (
		<>
			<div className="diag-card">
				<div className="h">
					Beat alignment <span className="sub">expected positions</span>
					<span className="badge">{metrics.scenes.length} scenes</span>
				</div>
				<div className="beat-track">
					<div className="axis" />
					{expectedBeats.map(b => (
						<div key={b.name} className="expected" style={{ left: `${b.pct}%` }} title={b.name} />
					))}
					{metrics.scenes.map((s, i) => {
						const pct = (i / Math.max(1, metrics.scenes.length - 1)) * 100;
						return (
							<div key={s.path} className="actual" style={{ left: `${pct}%` }} title={s.title} onClick={() => openScene(s.path)} />
						);
					})}
				</div>
				<div className="beat-legend">
					<span><span className="swatch" style={{ background: 'var(--gold)' }} /> Expected</span>
					<span><span className="swatch" style={{ background: 'var(--ink-soft)' }} /> Your scenes (click to open)</span>
				</div>
			</div>

			<div className="diag-card">
				<div className="h">POV distribution <span className="sub">word share per POV</span></div>
				{metrics.povShare.length === 0 ? (
					<div style={{ fontFamily: 'var(--serif)', fontStyle: 'italic', color: 'var(--ink-mute)' }}>
						No scene has a <code>pov:</code> frontmatter field yet.
					</div>
				) : (
					<>
						<div className="pov-bar">
							{metrics.povShare.map((p, i) => (
								<div key={p.name} style={{ width: `${p.pct}%`, background: povColors[i % povColors.length] }}>
									{p.pct >= 12 ? `${p.name} ${p.pct.toFixed(0)}%` : ''}
								</div>
							))}
						</div>
						<div className="pov-legend">
							{metrics.povShare.map((p, i) => (
								<span key={p.name}>
									<span className="swatch" style={{ background: povColors[i % povColors.length] }} />
									{p.name} {p.pct.toFixed(1)}%
								</span>
							))}
						</div>
					</>
				)}
			</div>

			<div className="diag-card">
				<div className="h">Pacing curve <span className="sub">words per scene · click a dot to open</span></div>
				<svg viewBox="0 0 600 100" className="spark" style={{ width: '100%', height: 100 }}>
					<polyline
						fill="none"
						stroke="var(--gold)"
						strokeWidth="1.5"
						points={metrics.pacingPerScene.map((s, i) =>
							`${(i / Math.max(1, metrics.pacingPerScene.length - 1)) * 600},${100 - (s.words / maxPacing) * 90}`
						).join(' ')}
					/>
					{metrics.pacingPerScene.map((s, i) => (
						<circle key={i}
							cx={(i / Math.max(1, metrics.pacingPerScene.length - 1)) * 600}
							cy={100 - (s.words / maxPacing) * 90}
							r="3"
							fill="var(--ink)"
							style={{ cursor: 'pointer' }}
							onClick={() => openScene(metrics.scenes[i].path)}>
							<title>{`${s.title} · ${s.words.toLocaleString()} words — click to open`}</title>
						</circle>
					))}
				</svg>
			</div>

			<ScenePurposeGrid />
			<StakesTempoChart />
			<ArcAuditCard />
			<ForeshadowCard />
			{!readWellness().noComparison && <AuthorComparisonCard metrics={metrics} />}

			<AiPassCard pass="developmental" metrics={metrics} />
		</>
	);
}

function ForeshadowCard() {
	const { project } = useProjectContext();
	const { openScene } = useAppState();
	const threads = React.useMemo(() => project ? trackForeshadows(project) : [], [project]);
	if (!project) { return null; }
	if (threads.length === 0) {
		return (
			<div className="diag-card">
				<div className="h">Foreshadow / payoff tracker <span className="sub">Chekhov check</span></div>
				<div style={{ color: 'var(--ink-mute)', fontStyle: 'italic' }}>
					No promise/payoff tags found. In scene metadata, add <code>promises: [tag]</code> when you plant something,
					and <code>payoffs: [tag]</code> when it fires.
				</div>
			</div>
		);
	}
	const unpaid = threads.filter(t => t.status === 'unpaid').length;
	const inverted = threads.filter(t => t.status === 'inverted').length;
	const late = threads.filter(t => t.status === 'late').length;
	return (
		<div className="diag-card">
			<div className="h">
				Foreshadow / payoff tracker
				<span className="sub">{threads.length} threads · {unpaid} unpaid · {inverted} inverted · {late} late</span>
			</div>
			<div className="foreshadow-grid">
				{threads.map(t => (
					<div key={t.tag} className={'foreshadow-row foreshadow-' + t.status}>
						<div className="foreshadow-tag">
							<span className={'foreshadow-dot foreshadow-dot-' + t.status} />
							<strong>{t.tag}</strong>
							<span className="foreshadow-status">{t.status}</span>
							{t.gap !== undefined && t.status !== 'paid' && (
								<span className="foreshadow-gap">{t.gap} scenes</span>
							)}
						</div>
						<div className="foreshadow-cells">
							<div className="foreshadow-cell">
								<div className="foreshadow-cell-h">setup{t.promises.length > 1 ? ` · ${t.promises.length}` : ''}</div>
								{t.promises.map((p, i) => (
									<button key={i} className="echo-jump" onClick={() => openScene(p.scenePath)}>
										{p.sceneTitle}
									</button>
								))}
								{t.promises.length === 0 && <em style={{ color: 'var(--warn-red)', fontSize: 11 }}>no setup — payoff appears without warning</em>}
							</div>
							<div className="foreshadow-cell">
								<div className="foreshadow-cell-h">payoff{t.payoffs.length > 1 ? ` · ${t.payoffs.length}` : ''}</div>
								{t.payoffs.map((p, i) => (
									<button key={i} className="echo-jump" onClick={() => openScene(p.scenePath)}>
										{p.sceneTitle}
									</button>
								))}
								{t.payoffs.length === 0 && <em style={{ color: 'var(--ink-mute)', fontSize: 11 }}>no tagged payoff yet - resolve, leave open, or remove by intent</em>}
							</div>
						</div>
					</div>
				))}
			</div>
		</div>
	);
}

function ArcAuditCard() {
	const { project, service } = useProjectContext();
	const { openScene } = useAppState();
	const [rows, setRows] = React.useState<Array<{ path: string; title: string; lie: boolean; want: boolean; need: boolean }>>([]);
	const [loading, setLoading] = React.useState(false);

	const protagonist = project?.codex.characters.find(c => c.role?.toLowerCase().includes('protag')) ?? project?.codex.characters[0];

	const run = React.useCallback(async () => {
		if (!project || !service || !protagonist) { return; }
		setLoading(true);
		try {
			const fa = service.adapter;
			const lieWords = wordsOf(protagonist.lie);
			const wantWords = wordsOf(protagonist.want);
			const needWords = wordsOf(protagonist.need);
			const out: typeof rows = [];
			for (const a of project.manuscript) {
				for (const c of a.chapters) {
					for (const s of c.scenes) {
						try {
							const raw = await fa.readText(s.path);
							const body = raw.replace(/<!--¶id:[a-z0-9]+-->/g, '').toLowerCase();
							out.push({
								path: s.path, title: s.title,
								lie: lieWords.some(w => body.includes(w)),
								want: wantWords.some(w => body.includes(w)),
								need: needWords.some(w => body.includes(w)),
							});
						} catch { /* skip */ }
					}
				}
			}
			setRows(out);
		} finally { setLoading(false); }
	}, [project, service, protagonist]);

	React.useEffect(() => { run(); }, [run]);

	if (!protagonist) {
		return (
			<div className="diag-card">
				<div className="h">Arc audit <span className="sub">Lie / Want / Need per scene</span></div>
				<div style={{ color: 'var(--ink-mute)', fontStyle: 'italic' }}>
					No protagonist set in the codex (no character with role containing "protagonist"). Add Lie / Truth / Want / Need to a character first.
				</div>
			</div>
		);
	}
	const lieCount = rows.filter(r => r.lie).length;
	const wantCount = rows.filter(r => r.want).length;
	const needCount = rows.filter(r => r.need).length;
	return (
		<div className="diag-card">
			<div className="h">Arc audit · {protagonist.name} <span className="sub">scenes where Lie / Want / Need vocabulary appears</span></div>
			{loading && <div style={{ color: 'var(--ink-faint)' }}>Scanning…</div>}
			<div style={{ display: 'flex', gap: 16, marginBottom: 12, fontFamily: 'var(--serif)', fontSize: 13 }}>
				<span>Lie touched: <strong>{lieCount}</strong></span>
				<span>Want pursued: <strong>{wantCount}</strong></span>
				<span>Need glimpsed: <strong>{needCount}</strong></span>
			</div>
			<table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'var(--serif)', fontSize: 12.5 }}>
				<thead>
					<tr style={{ color: 'var(--ink-mute)', textAlign: 'left', borderBottom: '1px solid var(--rule)' }}>
						<th style={{ padding: '6px 4px' }}>Scene</th>
						<th style={{ padding: '6px 4px', textAlign: 'center' }}>Lie</th>
						<th style={{ padding: '6px 4px', textAlign: 'center' }}>Want</th>
						<th style={{ padding: '6px 4px', textAlign: 'center' }}>Need</th>
					</tr>
				</thead>
				<tbody>
					{rows.map(r => (
						<tr key={r.path} style={{ borderBottom: '1px solid var(--rule)', cursor: 'pointer' }} onClick={() => openScene(r.path)}>
							<td style={{ padding: '5px 4px' }}>{r.title}</td>
							<td style={{ padding: '5px 4px', textAlign: 'center', color: r.lie ? 'var(--warn-amber)' : 'var(--ink-faint)' }}>{r.lie ? '●' : '○'}</td>
							<td style={{ padding: '5px 4px', textAlign: 'center', color: r.want ? 'var(--gold-deep)' : 'var(--ink-faint)' }}>{r.want ? '●' : '○'}</td>
							<td style={{ padding: '5px 4px', textAlign: 'center', color: r.need ? 'var(--ok-sage)' : 'var(--ink-faint)' }}>{r.need ? '●' : '○'}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

function wordsOf(s: string | undefined): string[] {
	if (!s) { return []; }
	return s.toLowerCase().match(/\b[\p{L}]{4,}\b/gu)?.filter(w => !['that', 'this', 'with', 'into', 'from', 'have', 'will', 'they', 'when', 'what', 'their', 'them', 'then'].includes(w)) ?? [];
}

function ScenePurposeGrid() {
	const { project } = useProjectContext();
	const { openScene } = useAppState();
	if (!project) { return null; }
	const all = project.manuscript.flatMap(a => a.chapters.flatMap(c => c.scenes));
	// "Purpose" inferred from frontmatter beat or scene length.
	const colorOf = (s: typeof all[number]): string => {
		if (s.beat?.toLowerCase().includes('midpoint')) { return 'var(--gold)'; }
		if (s.beat?.toLowerCase().includes('catalyst') || s.beat?.toLowerCase().includes('break')) { return 'var(--warn-amber)'; }
		if (s.beat?.toLowerCase().includes('all is lost') || s.beat?.toLowerCase().includes('dark')) { return 'var(--warn-red)'; }
		if (s.beat?.toLowerCase().includes('opening') || s.beat?.toLowerCase().includes('final')) { return 'var(--ok-sage)'; }
		if (s.wordCount === 0) { return 'var(--paper-deeper)'; }
		if (s.wordCount < 200) { return 'var(--rule-warm)'; }
		return 'var(--ink-soft)';
	};
	return (
		<div className="diag-card">
			<div className="h">Scene-purpose grid <span className="sub">each square is a scene · click to open</span></div>
			<div className="purpose-grid">
				{all.map(s => (
					<button key={s.path} className="purpose-cell" style={{ background: colorOf(s) }}
						title={`${s.title} · ${s.wordCount} words${s.beat ? ' · beat: ' + s.beat : ''}`}
						onClick={() => openScene(s.path)} />
				))}
			</div>
			<div className="purpose-legend">
				<span><span className="swatch" style={{ background: 'var(--ok-sage)' }} /> Opening/Final</span>
				<span><span className="swatch" style={{ background: 'var(--warn-amber)' }} /> Catalyst/Break</span>
				<span><span className="swatch" style={{ background: 'var(--gold)' }} /> Midpoint</span>
				<span><span className="swatch" style={{ background: 'var(--warn-red)' }} /> All Is Lost</span>
				<span><span className="swatch" style={{ background: 'var(--ink-soft)' }} /> Normal scene</span>
				<span><span className="swatch" style={{ background: 'var(--rule-warm)' }} /> Short scene (&lt;200 w)</span>
			</div>
		</div>
	);
}

function StakesTempoChart() {
	const { project } = useProjectContext();
	if (!project) { return null; }
	const all = project.manuscript.flatMap(a => a.chapters.flatMap(c => c.scenes));
	if (all.length === 0) { return null; }
	// Approximate "tempo" from word count (longer = slower) and "stakes" from beat name + character count.
	const W = 600, H = 100;
	const tempos = all.map(s => Math.min(1, s.wordCount / 2000));
	const stakes = all.map(s => {
		let v = 0.3;
		const b = (s.beat ?? '').toLowerCase();
		if (b.includes('catalyst') || b.includes('break')) { v = 0.65; }
		if (b.includes('midpoint')) { v = 0.7; }
		if (b.includes('all is lost') || b.includes('dark')) { v = 0.95; }
		if (b.includes('finale') || b.includes('climax')) { v = 1.0; }
		v += Math.min(0.2, s.charactersPresent.length * 0.05);
		return Math.min(1, v);
	});
	const pts = (arr: number[]) => arr.map((v, i) => `${(i / Math.max(1, arr.length - 1)) * W},${H - v * (H - 10) - 5}`).join(' ');
	return (
		<div className="diag-card">
			<div className="h">Stakes & tempo <span className="sub">heuristic from beat + length</span></div>
			<svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: H }}>
				<polyline fill="none" stroke="var(--gold)" strokeWidth="1.5" points={pts(stakes)} />
				<polyline fill="none" stroke="var(--ink-mute)" strokeWidth="1.2" strokeDasharray="3 3" points={pts(tempos)} />
			</svg>
			<div className="beat-legend">
				<span><span className="swatch" style={{ background: 'var(--gold)' }} /> Stakes</span>
				<span><span className="swatch" style={{ background: 'var(--ink-mute)' }} /> Tempo (dashed)</span>
			</div>
		</div>
	);
}

function AuthorComparisonCard({ metrics }: { metrics: ProjectMetrics }) {
	const totalAdverbs = metrics.scenes.reduce((a, s) => a + s.adverbCount, 0);
	const totalFilter = metrics.scenes.reduce((a, s) => a + s.filterWordCount, 0);
	const totalCargo = metrics.scenes.reduce((a, s) => a + s.cargoSentences, 0);
	const adverbPer1k = metrics.totalWords ? (totalAdverbs / metrics.totalWords) * 1000 : 0;
	const filterPer1k = metrics.totalWords ? (totalFilter / metrics.totalWords) * 1000 : 0;
	const cargoPct = metrics.totalSentences ? (totalCargo / metrics.totalSentences) * 100 : 0;

	const your = {
		id: 'your-draft',
		name: 'Your draft',
		avgSentenceLength: metrics.avgSentenceLength,
		dialogueRatio: metrics.dialogueRatio,
		adverbDensityPer1k: adverbPer1k,
		flesch: metrics.avgFlesch,
		filterPer1k,
		cargoSentencesPct: cargoPct,
	};
	const rows = [
		{ label: 'Avg sentence length', key: 'avgSentenceLength', fmt: (n: number) => n.toFixed(1) },
		{ label: 'Dialogue ratio', key: 'dialogueRatio', fmt: (n: number) => (n * 100).toFixed(0) + '%' },
		{ label: '-ly adverbs / 1k', key: 'adverbDensityPer1k', fmt: (n: number) => n.toFixed(1) },
		{ label: 'Filter words / 1k', key: 'filterPer1k', fmt: (n: number) => n.toFixed(1) },
		{ label: 'Cargo sentences', key: 'cargoSentencesPct', fmt: (n: number) => n.toFixed(0) + '%' },
		{ label: 'Flesch (ease)', key: 'flesch', fmt: (n: number) => n.toFixed(0) },
	] as const;

	const gp = genreProfile(getGenre());
	const profiles = gp ? [your, gp, ...AUTHOR_CORPUS] : [your, ...AUTHOR_CORPUS];

	return (
		<div className="diag-card author-corpus">
			<div className="h">Comparative style <span className="sub">reading context, not a target</span></div>
			<p style={{ color: 'var(--ink-mute)', fontSize: 12.5, marginTop: 0 }}>
				Corpus and genre profiles can reveal differences in register. Difference is not a correction request.
			</p>
			<div style={{ overflowX: 'auto' }}>
				<table className="author-table">
					<thead>
						<tr>
							<th></th>
							{profiles.map(p => <th key={p.id} className={p.id === 'your-draft' ? 'you' : ''}>{p.name}</th>)}
						</tr>
					</thead>
					<tbody>
						{rows.map(r => {
							const vals = profiles.map(p => (p as unknown as Record<string, number>)[r.key] ?? 0);
							const max = Math.max(...vals);
							return (
								<tr key={r.key}>
									<td className="lbl">{r.label}</td>
									{profiles.map((p, i) => {
										const v = (p as unknown as Record<string, number>)[r.key] ?? 0;
										const pct = max ? (v / max) * 100 : 0;
										return (
											<td key={p.id} className={p.id === 'your-draft' ? 'you' : ''}>
												<div className="author-bar"><div className="author-bar-fill" style={{ width: pct + '%' }} /></div>
												<span className="author-val">{r.fmt(v)}</span>
											</td>
										);
									})}
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
			<div className="author-notes">
				{AUTHOR_CORPUS.slice(0, 4).map(p => (
					<div key={p.id}><strong>{p.name}</strong> — {p.notes}</div>
				))}
			</div>
		</div>
	);
}

function LinePanel({ metrics, openScene }: { metrics: ProjectMetrics; openScene: (p: string) => void }) {
	// Histogram from actual per-scene sentence lengths (use avg as proxy if we don't have raw).
	const bins = [0, 5, 10, 15, 20, 25, 30, 40, 50, 100];
	const counts = new Array(bins.length - 1).fill(0);
	for (const s of metrics.scenes) {
		for (let n = 0; n < s.sentenceCount; n++) {
			const len = s.avgSentenceLength;
			for (let i = 0; i < bins.length - 1; i++) {
				if (len >= bins[i] && len < bins[i + 1]) { counts[i]++; break; }
			}
		}
	}
	const maxCount = Math.max(1, ...counts);

	return (
		<>
			<div className="diag-card">
				<div className="h">Sentence-length distribution <span className="sub">across {metrics.totalSentences} sentences</span></div>
				<div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 80 }}>
					{counts.map((c, i) => (
						<div key={i} title={`${bins[i]}–${bins[i + 1]} words: ${c}`} style={{
							flex: 1,
							height: `${(c / maxCount) * 100}%`,
							background: 'var(--gold)',
							borderRadius: '2px 2px 0 0',
						}} />
					))}
				</div>
				<div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--sans)', fontSize: 9, color: 'var(--ink-faint)', marginTop: 4 }}>
					{bins.map(b => <span key={b}>{b}</span>)}
				</div>
			</div>

			<div className="diag-card">
				<div className="h">Per-scene line stats <span className="sub">click a row to open</span></div>
				<table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'var(--serif)', fontSize: 12.5 }}>
					<thead>
						<tr style={{ color: 'var(--ink-mute)', textAlign: 'left', borderBottom: '1px solid var(--rule)' }}>
							<th style={{ padding: '6px 4px' }}>Scene</th>
							<th style={{ padding: '6px 4px', textAlign: 'right' }}>Words</th>
							<th style={{ padding: '6px 4px', textAlign: 'right' }}>Adverbs</th>
							<th style={{ padding: '6px 4px', textAlign: 'right' }}>Filter</th>
							<th style={{ padding: '6px 4px', textAlign: 'right' }}>Cargo</th>
							<th style={{ padding: '6px 4px', textAlign: 'right' }}>Flesch</th>
						</tr>
					</thead>
					<tbody>
						{metrics.scenes.map(s => (
							<tr key={s.path}
								style={{ borderBottom: '1px solid var(--rule)', cursor: 'pointer' }}
								onClick={() => openScene(s.path)}>
								<td style={{ padding: '6px 4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 160 }}>{s.title}</td>
								<td style={{ padding: '6px 4px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s.wordCount.toLocaleString()}</td>
								<td style={{ padding: '6px 4px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s.adverbCount}</td>
								<td style={{ padding: '6px 4px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s.filterWordCount}</td>
								<td style={{ padding: '6px 4px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s.cargoSentences}</td>
								<td style={{ padding: '6px 4px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s.fleschReadingEase.toFixed(0)}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<EchoFinderCard />
			<LineClinicCard />

			<AiPassCard pass="line" metrics={metrics} />
		</>
	);
}

function LineClinicCard() {
	const { project, service } = useProjectContext();
	const { openScene } = useAppState();
	const [result, setResult] = React.useState<ClinicResult | null>(null);
	const [busy, setBusy] = React.useState(false);
	const [activeTab, setActiveTab] = React.useState<keyof ClinicResult>('rue');
	const [decisions, setDecisions] = React.useState<Record<string, EditorialDecision>>({});

	const loadDecisions = React.useCallback(async () => {
		if (!service) { return; }
		const saved = await readEditorialDecisions(service.adapter, service.projectRoot);
		setDecisions(Object.fromEntries(saved.map(item => [item.findingKey, item])));
	}, [service]);

	const run = React.useCallback(async () => {
		if (!project || !service) { return; }
		setBusy(true);
		try { setResult(await runLineClinic(project, service.adapter)); }
		finally { setBusy(false); }
	}, [project, service]);

	React.useEffect(() => { run(); void loadDecisions(); }, [run, loadDecisions]);

	const keyFor = (hit: LintHit): string =>
		['line-clinic', hit.ruleId, hit.scenePath, hit.paragraphIdx, hit.match || hit.preview].join('|');

	const decide = async (hit: LintHit, decision: EditorialDecisionKind) => {
		if (!service) { return; }
		let reason: string | undefined;
		if (decision === 'protect') {
			const answer = await askPrompt('Why is this voice, motif, or register choice deliberate?', '');
			if (answer === null) { return; }
			reason = answer.trim() || undefined;
		}
		const saved = await saveEditorialDecision(service.adapter, service.projectRoot, {
			findingKey: keyFor(hit),
			decision,
			source: 'line-clinic',
			ruleId: hit.ruleId,
			ruleLabel: hit.ruleLabel,
			scenePath: hit.scenePath,
			paragraphIdx: hit.paragraphIdx,
			excerpt: hit.preview,
			reason,
		});
		setDecisions(Object.fromEntries(saved.map(item => [item.findingKey, item])));
	};

	const TABS: Array<{ id: keyof ClinicResult; label: string; sub: string }> = [
		{ id: 'rue', label: 'R.U.E.', sub: 'Resist the Urge to Explain (Browne)' },
		{ id: 'ingAs', label: '-ing / As openers', sub: 'Buried main action (Browne, Klinkenborg)' },
		{ id: 'beatStarvation', label: 'Beat starvation', sub: 'Dialogue with no anchors (Browne)' },
		{ id: 'stockGestures', label: 'Stock gestures', sub: 'Bell\'s polish hit-list' },
		{ id: 'badTags', label: 'Showy dialogue tags', sub: '"snarled", "growled", "hissed" — default to "said"' },
		{ id: 'narratorIntrusions', label: 'Narrator intrusions', sub: '"gentle reader", "little did he know" (Rand)' },
		{ id: 'floaters', label: 'Floaters', sub: '"indescribable", "ineffable" — describe instead' },
	];

	const totalHits = result ? Object.values(result).reduce((a, b) => a + b.length, 0) : 0;
	const activeHits = result ? result[activeTab] : [];

	return (
		<div className="diag-card">
			<div className="h">
				Line clinic
				<span className="sub">{totalHits} review candidates across {TABS.length} lenses · decisions persist in project notes</span>
				<span className="spacer" />
				<button className="btn" onClick={run} disabled={busy}>{busy ? 'Scanning…' : 'Re-scan'}</button>
			</div>
			<div className="clinic-tabs">
				{TABS.map(t => {
					const n = result ? result[t.id].length : 0;
					return (
						<button key={t.id}
							className={'clinic-tab' + (activeTab === t.id ? ' on' : '')}
							onClick={() => setActiveTab(t.id)}
							title={t.sub}>
							{t.label} <span className="clinic-count">{n}</span>
						</button>
					);
				})}
			</div>
			<div className="clinic-list">
				{activeHits.length === 0 && (
					<div style={{ color: 'var(--ok-sage)', fontStyle: 'italic', padding: '12px 0' }}>
						No hits for this check. ✓
					</div>
				)}
				{activeHits.slice(0, 50).map((h, i) => {
					const recorded = decisions[keyFor(h)];
					return (
					<div key={i} className={'clinic-hit' + (recorded ? ' decided' : '')}>
						<button className="echo-jump" onClick={() => openScene(h.scenePath)}>
							{h.sceneTitle} · ¶{h.paragraphIdx + 1}
						</button>
						<div className="clinic-rule">{h.ruleLabel}{h.match && <> · <span className="clinic-match">"{h.match}"</span></>}</div>
						<div className="echo-preview">{h.preview}</div>
						{h.suggestion && <div className="clinic-suggestion">Question to test: {h.suggestion}</div>}
						<div className="clinic-decisions" aria-label="Record editorial decision">
							<span>Record:</span>
							{([
								['keep', 'Keep'],
								['revise', 'Revise'],
								['cut', 'Cut'],
								['no-action', 'No action'],
								['protect', 'Protect'],
							] as Array<[EditorialDecisionKind, string]>).map(([value, label]) => (
								<button
									key={value}
									className={recorded?.decision === value ? 'on' : ''}
									aria-pressed={recorded?.decision === value}
									onClick={() => void decide(h, value)}
								>
									{label}
								</button>
							))}
							{recorded?.reason && <em title={recorded.reason}>Reason saved</em>}
						</div>
					</div>
				);})}
				{activeHits.length > 50 && (
					<div style={{ color: 'var(--ink-faint)', fontStyle: 'italic', textAlign: 'center', padding: 8 }}>
						+ {activeHits.length - 50} more not shown
					</div>
				)}
			</div>
		</div>
	);
}

function EchoFinderCard() {
	const { project, service } = useProjectContext();
	const { openScene } = useAppState();
	const [hits, setHits] = React.useState<EchoHit[] | null>(null);
	const [busy, setBusy] = React.useState(false);
	const [window, setWindow] = React.useState(3);

	const run = React.useCallback(async () => {
		if (!project || !service) { return; }
		setBusy(true);
		try { setHits(await findEchoes(project, service.adapter, { windowParagraphs: window })); }
		finally { setBusy(false); }
	}, [project, service, window]);

	React.useEffect(() => { run(); }, [run]);

	return (
		<div className="diag-card">
			<div className="h">
				Echoes
				<span className="sub">repeated words within {window} paragraphs · skip stopwords</span>
				<span className="spacer" />
				<select value={window} onChange={e => setWindow(Number(e.target.value))} style={{ marginRight: 8 }}>
					<option value="2">2-para window</option>
					<option value="3">3-para window</option>
					<option value="5">5-para window</option>
					<option value="10">10-para window</option>
				</select>
				<button className="btn" onClick={run} disabled={busy}>{busy ? 'Scanning…' : 'Re-scan'}</button>
			</div>
			{busy && !hits && <div style={{ color: 'var(--ink-mute)', fontStyle: 'italic' }}>Scanning…</div>}
			{hits && hits.length === 0 && <div style={{ color: 'var(--ok-sage)', fontStyle: 'italic' }}>No echoes flagged at this window.</div>}
			{hits && hits.length > 0 && (
				<div className="echo-list">
					{hits.slice(0, 30).map((h, i) => (
						<div key={i} className="echo-row">
							<div className="echo-word">
								<strong>{h.word}</strong>
								<span className="echo-count">×{h.count}</span>
							</div>
							<div className="echo-positions">
								{h.positions.slice(0, 4).map((p, j) => (
									<button key={j} className="echo-jump" onClick={() => openScene(p.scenePath)}>
										{p.sceneTitle} · ¶{p.paragraphIdx + 1}
									</button>
								))}
								{h.positions.length > 4 && <span style={{ color: 'var(--ink-faint)' }}>+ {h.positions.length - 4} more</span>}
							</div>
							<div className="echo-preview">"{h.positions[0]?.preview}"</div>
							{h.authorProtection && (
								<div className="echo-protection">
									<strong>Author context:</strong> {h.authorProtection}. Treat this echo as deliberate unless you decide otherwise.
								</div>
							)}
						</div>
					))}
				</div>
			)}
		</div>
	);
}

function ContinuityPanel({ issues, openScene }: { issues: ContinuityIssue[]; openScene: (p: string) => void }) {
	const { service } = useProjectContext();
	const [decisions, setDecisions] = React.useState<EditorialDecision[]>([]);
	React.useEffect(() => {
		if (!service) { setDecisions([]); return; }
		void readEditorialDecisions(service.adapter, service.projectRoot).then(setDecisions);
	}, [service]);
	const keyFor = (issue: ContinuityIssue) =>
		`continuity|${issue.kind}|${issue.scenePath ?? ''}|${issue.message}|${issue.context ?? ''}`;
	const decide = async (issue: ContinuityIssue, decision: EditorialDecisionKind) => {
		if (!service) { return; }
		let reason: string | undefined;
		if (decision === 'protect') {
			const entered = await askPrompt('Why is this continuity exception deliberate?', '');
			if (entered === null) { return; }
			reason = entered.trim() || undefined;
		}
		const saved = await saveEditorialDecision(service.adapter, service.projectRoot, {
			findingKey: keyFor(issue),
			decision,
			source: 'continuity',
			ruleId: issue.kind,
			ruleLabel: 'Continuity',
			scenePath: issue.scenePath,
			excerpt: issue.context ?? issue.message,
			reason,
		});
		setDecisions(saved);
	};
	if (issues.length === 0) {
		return (
			<div className="diag-card">
				<div className="h">Continuity</div>
				<div style={{ fontFamily: 'var(--serif)', fontStyle: 'italic', color: 'var(--ok-sage)' }}>
					No issues detected. Either the manuscript is clean, or you haven't tagged enough codex attributes yet
					(eye_color, hair_color, birth_year) and scene metadata (date_in_story, time_of_day, characters_present, promises, payoffs).
				</div>
			</div>
		);
	}
	const grouped = new Map<string, ContinuityIssue[]>();
	for (const i of issues) {
		const k = i.kind;
		if (!grouped.has(k)) { grouped.set(k, []); }
		grouped.get(k)!.push(i);
	}
	const kindLabels: Record<string, string> = {
		'attribute': 'Attribute drift',
		'age': 'Age impossibilities',
		'presence': 'Double presence',
		'promise': 'Unfulfilled promises',
		'silent-speaker': 'Silent speakers',
		'time-of-day': 'Time-of-day chain',
		'rule': 'World-rule violations',
	};
	return (
		<>
			{[...grouped.entries()].map(([kind, list]) => (
				<div key={kind} className="diag-card">
					<div className="h">
						{kindLabels[kind] ?? kind}
						<span className="badge">{list.length}</span>
					</div>
					<ul className="continuity-list">
						{list.map((iss, idx) => (
							<li key={idx} className={'cont-issue lvl-' + iss.level}>
								<button className="cont-jump" onClick={() => iss.scenePath && openScene(iss.scenePath)} disabled={!iss.scenePath}>
									{iss.sceneTitle ?? 'Project'}
								</button>
								<div className="cont-message">{iss.message}</div>
								{iss.context && <div className="cont-context">“{iss.context.length > 200 ? iss.context.slice(0, 200) + '…' : iss.context}”</div>}
								{iss.suggestion && <div className="cont-suggestion">→ {iss.suggestion}</div>}
								<div className="clinic-decisions">
									{([
										['keep', 'Keep'],
										['revise', 'Revise'],
										['cut', 'Cut'],
										['no-action', 'No action'],
										['protect', 'Protect choice'],
									] as const).map(([id, label]) => (
										<button
											key={id}
											className={decisions.find(item => item.findingKey === keyFor(iss))?.decision === id ? 'on' : ''}
											onClick={() => void decide(iss, id)}
										>{label}</button>
									))}
								</div>
							</li>
						))}
					</ul>
				</div>
			))}
		</>
	);
}

function CopyPanel() {
	return (
		<>
			<PovTenseDriftCard />
			<TypoCheckCard />
			<div className="diag-card">
				<div className="h">Copy pass <span className="badge">AI</span></div>
				<div style={{ fontFamily: 'var(--serif)', fontSize: 13, color: 'var(--ink-soft)' }}>
					Optional second reading for grammar, punctuation, dialogue mechanics, and quote-style consistency after offline checks. It reports minimal mechanical corrections and preserves voice.
				</div>
			</div>
			<AiPassCard pass="copy" />
		</>
	);
}

function TypoCheckCard() {
	const { project, service } = useProjectContext();
	const { openScene } = useAppState();
	const [hits, setHits] = React.useState<TypoHit[]>([]);
	const [busy, setBusy] = React.useState(false);

	const run = React.useCallback(async () => {
		if (!project || !service) { return; }
		setBusy(true);
		try { setHits(await findTypos(project, service.adapter)); }
		finally { setBusy(false); }
	}, [project, service]);

	React.useEffect(() => { run(); }, [run]);

	return (
		<div className="diag-card">
			<div className="h">
				Common typos <span className="sub">offline dictionary — no AI required</span>
				<span className="spacer" />
				<button className="btn" onClick={run} disabled={busy}>{busy ? 'Scanning…' : 'Re-scan'}</button>
			</div>
			{busy && hits.length === 0 && <div style={{ color: 'var(--ink-mute)' }}>Scanning…</div>}
			{!busy && hits.length === 0 && (
				<div style={{ color: 'var(--ok-sage)', fontStyle: 'italic' }}>
					No common-typo hits. ✓
				</div>
			)}
			<div className="typo-list">
				{hits.slice(0, 40).map((h, i) => (
					<div key={i} className="typo-row">
						<button className="echo-jump" onClick={() => openScene(h.scenePath)}>
							{h.sceneTitle} · ¶{h.paragraphIdx + 1}
						</button>
						<div className="typo-wrong-right">
							<span className="typo-wrong">{h.wrong}</span>
							<span className="typo-arrow">→</span>
							<span className="typo-right">{h.suggestion}</span>
						</div>
						<div className="typo-preview">{h.preview}</div>
					</div>
				))}
				{hits.length > 40 && (
					<div style={{ color: 'var(--ink-faint)', fontStyle: 'italic', textAlign: 'center', padding: 8 }}>
						+ {hits.length - 40} more not shown
					</div>
				)}
			</div>
		</div>
	);
}

function PovTenseDriftCard() {
	const { project, service } = useProjectContext();
	const { openScene } = useAppState();
	const [assessments, setAssessments] = React.useState<SceneAssessment[]>([]);
	const [busy, setBusy] = React.useState(false);

	const run = React.useCallback(async () => {
		if (!project || !service) { return; }
		setBusy(true);
		try { setAssessments(await runPovTenseLinter(project, service.adapter)); }
		finally { setBusy(false); }
	}, [project, service]);

	React.useEffect(() => { run(); }, [run]);

	const totalHits = assessments.reduce((a, s) => a + s.hits.length, 0);
	const withHits = assessments.filter(a => a.hits.length > 0);

	return (
		<div className="diag-card">
			<div className="h">
				POV / tense drift
				<span className="sub">{totalHits} potential slips across {assessments.length} scenes</span>
				<span className="spacer" />
				<button className="btn" onClick={run} disabled={busy}>{busy ? 'Scanning…' : 'Re-scan'}</button>
			</div>
			<div style={{ fontFamily: 'var(--serif)', fontSize: 12, color: 'var(--ink-mute)', marginBottom: 12 }}>
				Each scene establishes a POV (1st / 3rd / 2nd) and tense (past / present) from its opening 200 words.
				Sentences elsewhere in the scene that break that rule are flagged. Dialogue is excluded — characters can speak in any tense.
			</div>
			{busy && assessments.length === 0 && (
				<div style={{ color: 'var(--ink-mute)', fontStyle: 'italic' }}>Scanning…</div>
			)}
			{!busy && totalHits === 0 && (
				<div style={{ color: 'var(--ok-sage)', fontStyle: 'italic' }}>
					No POV or tense drift detected. ✓
				</div>
			)}
			<div className="pov-scene-list">
				{withHits.map(a => (
					<div key={a.scenePath} className="pov-scene">
						<div className="pov-scene-h">
							<button className="echo-jump" onClick={() => openScene(a.scenePath)}>
								{a.sceneTitle}
							</button>
							<span className="pov-tag">{a.pov} · {a.tense}</span>
							<span className="pov-count">{a.hits.length} slip{a.hits.length === 1 ? '' : 's'}</span>
						</div>
						{a.hits.slice(0, 6).map((h, i) => (
							<div key={i} className={'pov-hit pov-hit-' + h.kind}>
								<div className="pov-hit-label">
									<span className="pov-hit-kind">{h.kind === 'pov-drift' ? 'POV' : 'TENSE'}</span>
									<span>established <strong>{h.established}</strong> · observed <strong>{h.observed}</strong></span>
								</div>
								<div className="pov-hit-preview">"{h.preview}"</div>
								<div className="pov-hit-suggest">→ {h.suggestion}</div>
							</div>
						))}
						{a.hits.length > 6 && (
							<div style={{ color: 'var(--ink-faint)', fontStyle: 'italic', fontSize: 11 }}>
								+ {a.hits.length - 6} more slips in this scene
							</div>
						)}
					</div>
				))}
			</div>
		</div>
	);
}

// ─── AI pass card (M6 integration) ─────────────────────────────────

function AiPassCard({ pass, metrics }: { pass: EditorialPass; metrics?: ProjectMetrics }) {
	const { project } = useProjectContext();
	const [busy, setBusy] = React.useState(false);
	const [text, setText] = React.useState('');
	const [error, setError] = React.useState<string | null>(null);

	const run = async () => {
		if (!project) { return; }
		setBusy(true); setError(null); setText('');
		try {
			// Concatenate a bounded scene sample and disclose that bound in the UI.
			const fa = getDefaultFileAdapter();
			let prose = '';
			const all = project.manuscript.flatMap(a => a.chapters.flatMap(c => c.scenes));
			for (const sc of all) {
				try {
					const raw = await fa.readText(sc.path);
					const { body } = parseFrontmatter(raw);
					prose += `\n\n# ${sc.title}\n${body.replace(/<!--¶id:[a-z0-9]+-->/g, '')}`;
					if (prose.length > 16000) { break; }
				} catch { /* skip */ }
			}
			const provider = getAssistantProvider(pass);
			await provider.stream(pass, {
				projectTitle: project.title,
				codexSummary: project.codex.characters.slice(0, 6).map(c => `${c.name}: ${c.subtitle ?? c.role ?? ''}`).join('\n'),
				prose: prose.slice(0, 16000),
				storyArgument: project.storyArgument,
			}, chunk => { setText(t => t + chunk.text); });
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(false);
		}
	};

	void metrics;

	return (
		<div className="diag-card ai-pass">
			<div className="h">
				AI advisory pass
				<span className="sub">{pass}</span>
				<span className="spacer" />
				<button className="btn primary" onClick={run} disabled={busy}>
					{busy ? 'Running…' : 'Run AI pass'}
				</button>
			</div>
			<div style={{ color: 'var(--ink-mute)', fontSize: 12, marginBottom: 10 }}>
				When invoked, sends up to 16,000 characters of scene prose, up to six character summaries, and your Story Argument to the selected provider, or processes locally when a local provider is selected.
			</div>
			{error && <div className="ai-error">{error}</div>}
			{text && (
				<div className="ai-output">
					{text.split(/\n\n+/).map((p, i) => <p key={i}>{p}</p>)}
				</div>
			)}
			{!text && !error && (
				<div style={{ color: 'var(--ink-mute)', fontStyle: 'italic' }}>
					Returns observations and revision candidates; it does not change prose. Without a configured provider this falls back to local diagnostics.
				</div>
			)}
		</div>
	);
}
