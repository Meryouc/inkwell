/*---------------------------------------------------------------------------------------------
 *  Inkwell — Writing Statistics dashboard.
 *
 *  Scribbook-class analytics over the local activity log. Pure render off
 *  `writingStats.computeStats()`. No network, no project dependency — the
 *  writer can see their stats even with no project open.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useWritingSession } from '../state/WritingSession.js';
import { useProject, useProjectContext } from '../state/ProjectContext.js';
import {
	computeStats, projectEta, bestWindow,
	HOUR_LABELS, DAY_LABELS, WritingStats,
} from '../services/writingStats.js';
import { readEditorialDecisions, summarizeEditorialDecisions, type EditorialDecision } from '../services/editorialDecisionService.js';
import { listDrafts, type DraftEntry } from '../services/draftsService.js';
import { diffDrafts, type DraftDiff } from '../services/draftDiff.js';
import { X } from './icons.js';
import { useAppState } from './App.js';

export function StatsDashboard({ onClose }: { onClose: () => void }) {
	const { activity, dailyGoal } = useWritingSession();
	const project = useProject();
	const { service } = useProjectContext();
	const { openScene } = useAppState();
	const [decisions, setDecisions] = React.useState<EditorialDecision[]>([]);
	const [drafts, setDrafts] = React.useState<DraftEntry[]>([]);
	const [baselineDraftId, setBaselineDraftId] = React.useState('');
	const [draftDiff, setDraftDiff] = React.useState<DraftDiff | null>(null);
	const [diffBusy, setDiffBusy] = React.useState(false);
	const [diffError, setDiffError] = React.useState<string | null>(null);
	const [diffRefreshToken, setDiffRefreshToken] = React.useState(0);
	const stats: WritingStats = React.useMemo(() => computeStats(activity, dailyGoal), [activity, dailyGoal]);
	React.useEffect(() => {
		if (!service) { setDecisions([]); return; }
		void readEditorialDecisions(service.adapter, service.projectRoot).then(setDecisions);
	}, [service]);
	React.useEffect(() => {
		let cancelled = false;
		if (!service) {
			setDrafts([]);
			setBaselineDraftId('');
			return;
		}
		void listDrafts(service).then(index => {
			if (cancelled) { return; }
			const available = index.drafts;
			const key = revisionBaselineStorageKey(service.projectRoot);
			const stored = localStorage.getItem(key) ?? '';
			const initial = available.some(draft => draft.id === stored)
				? stored
				: available[available.length - 1]?.id ?? '';
			setDrafts(available);
			setBaselineDraftId(initial);
		});
		return () => { cancelled = true; };
	}, [service]);
	React.useEffect(() => {
		let cancelled = false;
		if (!service || !baselineDraftId) {
			setDraftDiff(null);
			setDiffError(null);
			setDiffBusy(false);
			return;
		}
		const draft = drafts.find(item => item.id === baselineDraftId);
		if (!draft) { return; }
		setDiffBusy(true);
		setDiffError(null);
		const root = service.adapter.join(service.projectRoot, '.inkwell', 'drafts', draft.id);
		void diffDrafts(service, root, 'live', draft.label, 'Live (working)')
			.then(result => { if (!cancelled) { setDraftDiff(result); } })
			.catch(error => { if (!cancelled) { setDiffError(error instanceof Error ? error.message : String(error)); setDraftDiff(null); } })
			.finally(() => { if (!cancelled) { setDiffBusy(false); } });
		return () => { cancelled = true; };
	}, [baselineDraftId, diffRefreshToken, drafts, service]);
	const revision = summarizeEditorialDecisions(decisions);
	const scenes = React.useMemo(() => project?.manuscript.flatMap(act => act.chapters.flatMap(chapter => chapter.scenes)) ?? [], [project]);
	const sceneByPath = React.useMemo(() => new Map(scenes.map(scene => [scene.path, scene])), [scenes]);
	const intentScenes = scenes.filter(scene => scene.revisionMustChange || scene.revisionMustSurvive || scene.revisionEarns);
	const protectedScenes = scenes.filter(scene => scene.protectedRegister || scene.protectedMotifs?.length || scene.intentionalRepetitions?.length);
	const unresolved = decisions.filter(decision => decision.decision === 'revise' || decision.decision === 'cut');
	const selectedAiObservations = decisions.filter(decision => decision.source === 'ai-review');
	const changedScenes = draftDiff?.scenes.filter(scene => scene.added > 0 || scene.modified > 0 || scene.removed > 0) ?? [];
	const selectBaseline = (draftId: string) => {
		setBaselineDraftId(draftId);
		if (service) { localStorage.setItem(revisionBaselineStorageKey(service.projectRoot), draftId); }
	};
	const jumpToScene = (scenePath?: string) => {
		if (!scenePath) { return; }
		onClose();
		openScene(scenePath);
	};

	const manuscriptWords = project?.manuscript.reduce((n, a) => n + a.wordCount, 0) ?? 0;
	const manuscriptGoal = project?.wordGoal ?? 0;
	const eta = manuscriptGoal > 0
		? projectEta(manuscriptWords, manuscriptGoal, stats.velocity.last30Avg)
		: null;
	const window = bestWindow(stats.clock.hours);

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal stats-modal" onClick={e => e.stopPropagation()}>
				<div className="mh">
					<div className="label">revision memory</div>
					<h2>Revision desk</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body stats-body">
					<p className="stats-purpose">
						Decisions and scene intent lead this view. Drafting activity remains available below as practice context, never as a quality score.
					</p>
					<div className="stats-card revision-desk">
						<div className="stats-card-h">
							Work requiring author judgment
							<span className="stats-card-sub">from scene intent, deterministic review, continuity, and selected AI observations</span>
						</div>
						<div className="stats-records">
							<Record label="Unresolved choices" value={unresolved.length.toLocaleString()} />
							<Record label="Scenes with intent" value={intentScenes.length.toLocaleString()} />
							<Record label="Protected scene notes" value={protectedScenes.length.toLocaleString()} />
							<Record label="AI excerpts selected" value={selectedAiObservations.length.toLocaleString()} />
							<Record label="Scenes changed from draft" value={draftDiff ? changedScenes.length.toLocaleString() : '-'} />
							<Record label="Reviewed findings" value={decisions.length.toLocaleString()} />
						</div>
						<div className="revision-columns">
							<div className="revision-column">
								<div className="revision-column-h">Scene intent</div>
								{intentScenes.length === 0 && <div className="revision-empty">No scene has a revision intention yet. Add one from a scene card's Metadata menu.</div>}
								{intentScenes.slice(0, 8).map(scene => (
									<button key={scene.path} className="revision-item" onClick={() => jumpToScene(scene.path)}>
										<strong>{scene.title}</strong>
										{scene.revisionMustChange && <span><em>Change:</em> {scene.revisionMustChange}</span>}
										{scene.revisionMustSurvive && <span><em>Protect:</em> {scene.revisionMustSurvive}</span>}
										{scene.revisionEarns && <span><em>Earns:</em> {scene.revisionEarns}</span>}
									</button>
								))}
							</div>
							<div className="revision-column">
								<div className="revision-column-h">Unresolved decisions</div>
								{unresolved.length === 0 && <div className="revision-empty">No revise or cut decisions remain in the ledger.</div>}
								{unresolved.slice(0, 8).map(decision => (
									<button
										key={decision.findingKey}
										className="revision-item"
										onClick={() => jumpToScene(decision.scenePath)}
										disabled={!decision.scenePath}
									>
										<strong>{decision.decision === 'cut' ? 'Consider cut' : 'Revise'} · {decision.ruleLabel ?? decision.source}</strong>
										<span>{sceneByPath.get(decision.scenePath ?? '')?.title ?? (decision.source === 'ai-review' ? 'AI advisory excerpt' : 'Project finding')}</span>
										{decision.excerpt && <span className="revision-excerpt">"{previewExcerpt(decision.excerpt)}"</span>}
									</button>
								))}
							</div>
						</div>
						<div className="revision-baseline">
							<div className="revision-baseline-h">
								<span>Draft comparison evidence</span>
								{drafts.length > 0 && (
									<>
										<label htmlFor="revision-baseline-select">Baseline</label>
										<select
											id="revision-baseline-select"
											value={baselineDraftId}
											onChange={event => selectBaseline(event.target.value)}
										>
											{drafts.map(draft => <option key={draft.id} value={draft.id}>{draft.label}</option>)}
										</select>
										<button className="btn ghost" onClick={() => setDiffRefreshToken(value => value + 1)} disabled={diffBusy}>
											{diffBusy ? 'Comparing...' : 'Refresh'}
										</button>
									</>
								)}
							</div>
							{drafts.length === 0 && (
								<div className="revision-empty">
									Create a named draft before a substantial revision. This desk will then show which live scenes actually changed.
								</div>
							)}
							{diffError && <div className="ai-error">{diffError}</div>}
							{draftDiff && (
								<>
									<div className="revision-diff-summary">
										<strong>{draftDiff.labelA}</strong> to <strong>{draftDiff.labelB}</strong>
										<span>{changedScenes.length} changed scene{changedScenes.length === 1 ? '' : 's'}</span>
										<span>{formatSigned(draftDiff.totalWordsB - draftDiff.totalWordsA)} words</span>
										<span>+{draftDiff.totalAdded} / ~{draftDiff.totalModified} / -{draftDiff.totalRemoved} paragraphs</span>
									</div>
									<div className="revision-changed-scenes">
										{changedScenes.length === 0 && <div className="revision-empty">No prose changes from this draft baseline.</div>}
										{changedScenes.slice(0, 8).map(scene => (
											<button
												key={scene.relPath}
												className="revision-change"
												disabled={!scene.scenePathB}
												onClick={() => jumpToScene(scene.scenePathB ?? undefined)}
											>
												<strong>{scene.title}</strong>
												<span>{scene.scenePathB ? 'Live scene' : 'Removed from live manuscript'}</span>
												<em>+{scene.added} / ~{scene.modified} / -{scene.removed} paragraphs · {formatSigned(scene.wordDelta)} words</em>
											</button>
										))}
									</div>
								</>
							)}
						</div>
					</div>
					<div className="stats-section-h">Drafting record <span>practice context only</span></div>
					{/* Big numbers row */}
					<div className="stats-bignumbers">
						<BigNumber label="Words logged" value={stats.totals.totalWords.toLocaleString()} />
						<BigNumber label="Active days" value={stats.totals.activeDays.toLocaleString()} />
						<BigNumber label="Current streak" value={`${stats.streak.current}d`} sub={`longest ${stats.streak.longest}d`} />
						<BigNumber label="Goal hit-rate" value={`${Math.round(stats.streak.goalHitRate * 100)}%`} sub={`of ${stats.totals.activeDays} active days`} />
						<BigNumber label="Avg / active day" value={stats.totals.meanWordsPerActiveDay.toLocaleString()} sub={`median ${stats.totals.medianWordsPerActiveDay}`} />
						<BigNumber label="Last 7 days" value={Math.round(stats.velocity.last7Avg).toLocaleString()} sub={`${stats.velocity.trend === 'up' ? '↗' : stats.velocity.trend === 'down' ? '↘' : '→'} vs 30d`} />
					</div>

					{/* ETA card */}
					{eta && eta.daysToGoal !== null && (
						<div className="stats-card stats-eta">
							<div className="stats-card-h">Manuscript target</div>
							<div className="stats-eta-grid">
								<div>
									<div className="stats-eta-big">{eta.currentManuscriptWords.toLocaleString()}</div>
									<div className="stats-eta-sub">words written</div>
								</div>
								<div className="stats-eta-arrow">→</div>
								<div>
									<div className="stats-eta-big">{eta.manuscriptGoal.toLocaleString()}</div>
									<div className="stats-eta-sub">word goal</div>
								</div>
								<div className="stats-eta-arrow">·</div>
								<div>
									<div className="stats-eta-big">{eta.etaDate ?? '—'}</div>
									<div className="stats-eta-sub">
										at {eta.dailyAtCurrentPace}w/day ({eta.daysToGoal} days)
									</div>
								</div>
							</div>
							<div className="stats-eta-bar">
								<div className="stats-eta-bar-fill"
									style={{ width: `${Math.min(100, (eta.currentManuscriptWords / Math.max(1, eta.manuscriptGoal)) * 100)}%` }} />
							</div>
						</div>
					)}

					{/* Hour-of-day */}
					<div className="stats-card">
						<div className="stats-card-h">
							Productivity by hour
							{window && (
								<span className="stats-card-sub">
									best window: {HOUR_LABELS[window.from]} – {HOUR_LABELS[window.to]} ({Math.round(window.share * 100)}% of your words)
								</span>
							)}
						</div>
						<HourBars hours={stats.clock.hours} bestWindow={window} />
					</div>

					{/* Day-of-week */}
					<div className="stats-card">
						<div className="stats-card-h">
							Productivity by weekday
							{stats.clock.bestDay && (
								<span className="stats-card-sub">strongest day: {DAY_LABELS[stats.clock.bestDay.day]}</span>
							)}
						</div>
						<DayBars dayOfWeek={stats.clock.dayOfWeek} />
					</div>

					{/* Velocity trend */}
					<div className="stats-card">
						<div className="stats-card-h">
							Velocity
							<span className="stats-card-sub">
								7-day: {Math.round(stats.velocity.last7Avg).toLocaleString()}w/day ·
								30-day: {Math.round(stats.velocity.last30Avg).toLocaleString()}w/day ·
								90-day: {Math.round(stats.velocity.last90Avg).toLocaleString()}w/day
							</span>
						</div>
						<VelocityChart activity={activity} />
					</div>

					{/* Records */}
					<div className="stats-card">
						<div className="stats-card-h">Personal records</div>
						<div className="stats-records">
							{stats.totals.bestDay && (
								<Record label="Best day" value={stats.totals.bestDay.words.toLocaleString() + ' w'} sub={stats.totals.bestDay.date} />
							)}
							{stats.totals.bestWeek && (
								<Record label="Best week" value={stats.totals.bestWeek.words.toLocaleString() + ' w'} sub={'starting ' + stats.totals.bestWeek.weekStart} />
							)}
							{stats.totals.bestMonth && (
								<Record label="Best month" value={stats.totals.bestMonth.words.toLocaleString() + ' w'} sub={stats.totals.bestMonth.month} />
							)}
							<Record label="Longest streak" value={stats.streak.longest + 'd'} />
							<Record label="This week" value={stats.streak.thisWeekDays + ' days written'} />
							<Record label="This month" value={stats.streak.thisMonthDays + ' days written'} />
						</div>
					</div>

					<div className="stats-card">
						<div className="stats-card-h">Decision totals <span className="stats-card-sub">including selected AI advisory excerpts</span></div>
						<div className="stats-records">
							<Record label="Reviewed" value={decisions.length.toLocaleString()} />
							<Record label="Keep" value={revision.keep.toLocaleString()} />
							<Record label="Protect voice" value={revision.protect.toLocaleString()} />
							<Record label="Revise" value={revision.revise.toLocaleString()} />
							<Record label="Cut" value={revision.cut.toLocaleString()} />
							<Record label="No action" value={revision['no-action'].toLocaleString()} />
						</div>
					</div>

					{/* Milestones stay available, but are not the main definition of progress. */}
					<details className="stats-card stats-optional">
						<summary>Optional drafting milestones</summary>
						<div className="stats-achievements">
							{stats.achievements.map(a => (
								<div key={a.id} className={'stats-achievement stats-achievement-' + a.tier + (a.earned ? ' earned' : ' locked')}>
									<div className="stats-achievement-icon">{a.earned ? '*' : '-'}</div>
									<div className="stats-achievement-label">{a.label}</div>
								</div>
							))}
						</div>
					</details>
				</div>
			</div>
		</div>
	);
}

function BigNumber({ label, value, sub }: { label: string; value: string; sub?: string }) {
	return (
		<div className="stats-bignumber">
			<div className="stats-bignumber-label">{label}</div>
			<div className="stats-bignumber-value">{value}</div>
			{sub && <div className="stats-bignumber-sub">{sub}</div>}
		</div>
	);
}

function Record({ label, value, sub }: { label: string; value: string; sub?: string }) {
	return (
		<div className="stats-record">
			<div className="stats-record-label">{label}</div>
			<div className="stats-record-value">{value}</div>
			{sub && <div className="stats-record-sub">{sub}</div>}
		</div>
	);
}

function previewExcerpt(excerpt: string): string {
	return excerpt.length > 240 ? `${excerpt.slice(0, 237).trimEnd()}...` : excerpt;
}

function revisionBaselineStorageKey(projectRoot: string): string {
	return `inkwell.revisionDesk.baseline.v1:${projectRoot}`;
}

function formatSigned(value: number): string {
	return value >= 0 ? `+${value.toLocaleString()}` : value.toLocaleString();
}

function HourBars({ hours, bestWindow }: { hours: number[]; bestWindow: { from: number; to: number } | null }) {
	const max = Math.max(1, ...hours);
	return (
		<div className="stats-hour-bars">
			{hours.map((h, i) => {
				const inWindow = bestWindow && i >= bestWindow.from && i < bestWindow.to;
				return (
					<div key={i} className={'stats-hour-bar-wrap' + (inWindow ? ' best' : '')}>
						<div className="stats-hour-bar" style={{ height: `${(h / max) * 100}%` }} />
						<div className="stats-hour-label">{HOUR_LABELS[i]}</div>
					</div>
				);
			})}
		</div>
	);
}

function DayBars({ dayOfWeek }: { dayOfWeek: number[] }) {
	const max = Math.max(1, ...dayOfWeek);
	// Reorder for Monday-first display
	const order = [1, 2, 3, 4, 5, 6, 0];
	return (
		<div className="stats-day-bars">
			{order.map(d => (
				<div key={d} className="stats-day-bar-wrap">
					<div className="stats-day-bar" style={{ height: `${(dayOfWeek[d] / max) * 100}%` }} />
					<div className="stats-day-label">{DAY_LABELS[d]}</div>
					<div className="stats-day-value">{dayOfWeek[d].toLocaleString()}</div>
				</div>
			))}
		</div>
	);
}

function VelocityChart({ activity }: { activity: Record<string, { words: number }> }) {
	// 90-day sparkline
	const W = 720, H = 100;
	const today = new Date();
	const days: number[] = [];
	for (let i = 89; i >= 0; i--) {
		const d = new Date(today.getTime() - i * 86400_000);
		const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
		days.push(activity[k]?.words ?? 0);
	}
	const max = Math.max(1, ...days);
	const points = days.map((v, i) => `${(i / 89) * W},${H - (v / max) * (H - 6) - 3}`).join(' ');
	// Rolling 7-day average
	const rolling: number[] = [];
	for (let i = 0; i < days.length; i++) {
		const window = days.slice(Math.max(0, i - 6), i + 1);
		rolling.push(window.reduce((a, b) => a + b, 0) / window.length);
	}
	const rollingPoints = rolling.map((v, i) => `${(i / 89) * W},${H - (v / max) * (H - 6) - 3}`).join(' ');
	return (
		<svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: H }}>
			<polyline fill="none" stroke="var(--rule)" strokeWidth="1" points={points} />
			<polyline fill="none" stroke="var(--gold)" strokeWidth="1.8" points={rollingPoints} />
		</svg>
	);
}
