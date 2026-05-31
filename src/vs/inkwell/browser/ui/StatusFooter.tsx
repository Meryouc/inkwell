/*---------------------------------------------------------------------------------------------
 *  Inkwell — status footer.
 *
 *  Writer-configurable project progress, goals, sprint tools, and version
 *  controls. Right-clicking the bar selects which items stay visible.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { Nib } from './icons.js';
import { useAppState } from './App.js';
import { useProjectContext } from '../state/ProjectContext.js';
import { useWritingSession } from '../state/WritingSession.js';
import { thisMonthCost, getMonthlyCap } from '../services/costMeter.js';
import { useProseLayout, PROSE_FONT_MIN, PROSE_FONT_MAX } from '../state/ProseLayout.js';

type FooterItemId = 'title' | 'progress' | 'today' | 'streak' | 'sprint' | 'zoom' | 'ai-cost' | 'drafts';

const FOOTER_STORAGE_KEY = 'inkwell.statusFooter.visible.v1';
const FOOTER_ITEMS: Array<{ id: FooterItemId; label: string }> = [
	{ id: 'title', label: 'Scene or project title' },
	{ id: 'progress', label: 'Manuscript word progress' },
	{ id: 'today', label: 'Today\'s word goal' },
	{ id: 'streak', label: 'Writing streak' },
	{ id: 'sprint', label: 'Sprint control' },
	{ id: 'zoom', label: 'Prose text size' },
	{ id: 'ai-cost', label: 'AI cost meter' },
	{ id: 'drafts', label: 'Drafts shortcut' },
];

function defaultVisibility(): Record<FooterItemId, boolean> {
	return {
		title: true, progress: true, today: true, streak: true,
		sprint: true, zoom: true, 'ai-cost': true, drafts: true,
	};
}

function readVisibility(): Record<FooterItemId, boolean> {
	const defaults = defaultVisibility();
	try {
		const raw = localStorage.getItem(FOOTER_STORAGE_KEY);
		if (!raw) { return defaults; }
		const stored = JSON.parse(raw) as Partial<Record<FooterItemId, boolean>>;
		for (const item of FOOTER_ITEMS) {
			if (typeof stored[item.id] === 'boolean') { defaults[item.id] = stored[item.id]!; }
		}
	} catch { /* keep defaults */ }
	return defaults;
}

function writeVisibility(visibility: Record<FooterItemId, boolean>): void {
	try { localStorage.setItem(FOOTER_STORAGE_KEY, JSON.stringify(visibility)); } catch { /* skip */ }
}

export function StatusFooter() {
	const { state, setPlanSubMode } = useAppState();
	const { project } = useProjectContext();
	const session = useWritingSession();
	const [visibility, setVisibility] = React.useState<Record<FooterItemId, boolean>>(() => readVisibility());
	const [menu, setMenu] = React.useState<{ left: number; bottom: number } | null>(null);

	const focused = React.useMemo(() => {
		if (!project || !state.currentScenePath) { return null; }
		for (const act of project.manuscript) {
			for (const ch of act.chapters) {
				const s = ch.scenes.find(sc => sc.path === state.currentScenePath);
				if (s) { return s; }
			}
		}
		return null;
	}, [project, state.currentScenePath]);

	const target = project?.wordGoal ?? 80000;
	const projectWords = project?.manuscript.reduce((n, a) => n + a.wordCount, 0) ?? 0;

	React.useEffect(() => {
		if (!menu) { return; }
		const close = () => setMenu(null);
		const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); } };
		window.addEventListener('mousedown', close);
		window.addEventListener('keydown', onKey);
		return () => {
			window.removeEventListener('mousedown', close);
			window.removeEventListener('keydown', onKey);
		};
	}, [menu]);

	const updateVisibility = (id: FooterItemId, shown: boolean) => {
		setVisibility(previous => {
			const next = { ...previous, [id]: shown };
			writeVisibility(next);
			return next;
		});
	};

	const left: React.ReactNode[] = [];
	if (visibility.title) {
		left.push(<span key="title" className="title">{focused?.title ?? project?.title ?? 'No project'}</span>);
	}
	if (visibility.progress) {
		left.push(
			<span key="progress" title="Manuscript total / target">
				{projectWords.toLocaleString()} / {target.toLocaleString()} words
			</span>,
		);
	}
	if (visibility.today) { left.push(<DailyGoalPill key="today" />); }
	if (visibility.streak) { left.push(<StreakBadge key="streak" streak={session.streak} />); }
	if (visibility.sprint) { left.push(<SprintWidget key="sprint" />); }

	const right: React.ReactNode[] = [];
	if (visibility.zoom) { right.push(<ZoomGroup key="zoom" />); }
	if (visibility['ai-cost']) { right.push(<CostMeterPill key="ai-cost" />); }
	if (visibility.drafts) { right.push(<DraftPicker key="drafts" onOpen={() => setPlanSubMode('Drafts')} />); }

	return (
		<div
			className="footer"
			title="Right-click to choose what appears in the status bar"
			onContextMenu={event => {
				event.preventDefault();
				const menuWidth = 250;
				setMenu({
					left: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
					bottom: Math.max(8, window.innerHeight - event.clientY + 4),
				});
			}}
		>
			<span className="nib"><Nib size={13} /></span>
			{left.map((item, index) => (
				<React.Fragment key={index}>
					{index > 0 && <span className="sep">·</span>}
					{item}
				</React.Fragment>
			))}

			{right.length > 0 && <span className="right">{right}</span>}
			{menu && (
				<div
					className="footer-context-menu"
					role="menu"
					aria-label="Status bar items"
					style={{ left: menu.left, bottom: menu.bottom }}
					onMouseDown={event => event.stopPropagation()}
					onContextMenu={event => event.stopPropagation()}
				>
					<div className="footer-context-title">Show in status bar</div>
					{FOOTER_ITEMS.map(item => (
						<label key={item.id} className="footer-context-item">
							<input
								type="checkbox"
								checked={visibility[item.id]}
								onChange={event => updateVisibility(item.id, event.target.checked)}
							/>
							<span>{item.label}</span>
						</label>
					))}
					<button
						className="footer-context-reset"
						onClick={() => {
							const reset = defaultVisibility();
							writeVisibility(reset);
							setVisibility(reset);
						}}
					>
						Reset defaults
					</button>
				</div>
			)}
		</div>
	);
}

function DailyGoalPill() {
	const session = useWritingSession();
	const pct = Math.min(100, (session.wordsToday / Math.max(1, session.dailyGoal)) * 100);
	return (
		<span className="goal-pill" title={`Today: ${session.wordsToday} / ${session.dailyGoal} words`}>
			<span className="goal-bar"><span className="goal-fill" style={{ width: `${pct}%` }} /></span>
			<span>{session.wordsToday.toLocaleString()} / {session.dailyGoal.toLocaleString()}</span>
		</span>
	);
}

function StreakBadge({ streak }: { streak: number }) {
	if (streak === 0) { return <span style={{ color: 'var(--ink-faint)' }}>0-day streak</span>; }
	return (
		<span className="streak-badge" title={`${streak}-day writing streak (2-day leniency)`}>
			<span className="flame">▲</span> {streak}d
		</span>
	);
}

function SprintWidget() {
	const s = useWritingSession();
	const [picker, setPicker] = React.useState(false);

	if (s.sprint.running) {
		const min = Math.floor(s.sprintRemainingSec / 60);
		const sec = s.sprintRemainingSec % 60;
		return (
			<span className="sprint running" title="Sprint in progress">
				<span className="sprint-dot" />
				<span className="sprint-time">{min}:{String(sec).padStart(2, '0')}</span>
				<span style={{ color: 'var(--ink-mute)' }}>· {s.sprintWordsWritten} / {s.sprint.targetWords}</span>
				<button className="sprint-stop" onClick={s.stopSprint}>Stop</button>
			</span>
		);
	}
	return (
		<>
			<span className="sprint" onClick={() => setPicker(p => !p)} title="Start a writing sprint">
				⏱ Sprint
			</span>
			{picker && (
				<div className="sprint-picker" onMouseLeave={() => setPicker(false)}>
					{[
						{ min: 10, words: 100, label: '10 min / 100 w' },
						{ min: 15, words: 200, label: '15 min / 200 w' },
						{ min: 25, words: 350, label: '25 min / 350 w (Pomodoro)' },
						{ min: 45, words: 600, label: '45 min / 600 w' },
					].map(p => (
						<button key={p.min} onClick={() => { s.startSprint(p.min, p.words); setPicker(false); }}>
							{p.label}
						</button>
					))}
				</div>
			)}
		</>
	);
}

function ZoomGroup() {
	const { fontSize, nudgeFontSize } = useProseLayout();
	return (
		<span className="zoom-group" title="Prose font size">
			<button
				className="zoom-btn"
				onClick={() => nudgeFontSize(-1)}
				disabled={fontSize <= PROSE_FONT_MIN}
				title="Smaller (A−)"
				aria-label="Smaller"
			>A−</button>
			<span className="zoom-val">{fontSize}px</span>
			<button
				className="zoom-btn"
				onClick={() => nudgeFontSize(+1)}
				disabled={fontSize >= PROSE_FONT_MAX}
				title="Larger (A+)"
				aria-label="Larger"
			>A+</button>
		</span>
	);
}

function CostMeterPill() {
	const [usd, setUsd] = React.useState(0);
	const [calls, setCalls] = React.useState(0);
	const cap = getMonthlyCap();

	React.useEffect(() => {
		let mounted = true;
		const tick = async () => {
			try {
				const { usd, calls } = await thisMonthCost();
				if (mounted) { setUsd(usd); setCalls(calls); }
			} catch { /* skip */ }
		};
		tick();
		const id = window.setInterval(tick, 30_000);
		return () => { mounted = false; window.clearInterval(id); };
	}, []);

	if (calls === 0 && cap === 0) { return null; }

	const pct = cap > 0 ? Math.min(100, (usd / cap) * 100) : 0;
	const overCap = cap > 0 && usd >= cap;
	const title = cap > 0
		? `This month: $${usd.toFixed(2)} of $${cap.toFixed(2)} cap (${calls} call${calls === 1 ? '' : 's'})`
		: `This month: $${usd.toFixed(2)} (${calls} call${calls === 1 ? '' : 's'})`;
	return (
		<span className={'cost-pill' + (overCap ? ' over-cap' : '')} title={title}>
			<span className="cost-label">AI</span>
			<span className="cost-value">${usd.toFixed(2)}</span>
			{cap > 0 && (
				<span className="cost-bar"><span className="cost-fill" style={{ width: `${pct}%` }} /></span>
			)}
		</span>
	);
}

function DraftPicker({ onOpen }: { onOpen: () => void }) {
	return (
		<button className="draft-picker" onClick={onOpen} title="Drafts & snapshots (M10)">
			Drafts
		</button>
	);
}
