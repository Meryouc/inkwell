/*---------------------------------------------------------------------------------------------
 *  Inkwell — writing session state.
 *
 *  Tracks per-day writing activity, sprint timer, and streak. Persists to
 *  `~/.inkwell/activity.json` (keyed by date) and `~/.inkwell/streak.json`.
 *
 *  No project dependency: the writer can write across multiple projects and
 *  see a continuous streak.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { getDefaultFileAdapter } from '../services/fileAdapter.js';

// Per-day record. `hours` is an optional 24-slot array of word counts by clock hour.
// Old records without `hours` continue to load — we just lose hourly granularity for them.
export interface DayRecord { words: number; minutes: number; hours?: number[]; sessions?: number }
export type Activity = Record<string, DayRecord>; // key = YYYY-MM-DD

interface SprintState {
	running: boolean;
	startedAt: number | null;
	durationMinutes: number;
	targetWords: number;
	wordsAtStart: number;
}

interface SessionValue {
	activity: Activity;
	dailyGoal: number;
	wordsToday: number;
	streak: number;
	loading: boolean;
	recordWords: (delta: number) => void;
	setDailyGoal: (g: number) => Promise<void>;

	sprint: SprintState;
	startSprint: (durationMinutes: number, targetWords: number) => void;
	stopSprint: () => void;
	sprintRemainingSec: number;
	sprintWordsWritten: number;
}

const Ctx = React.createContext<SessionValue | null>(null);

function todayKey(): string {
	const d = new Date();
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function activityPath(): Promise<string> {
	const fa = getDefaultFileAdapter();
	const dir = fa.join(fa.homedir(), '.inkwell');
	await fa.mkdir(dir);
	return fa.join(dir, 'activity.json');
}

async function configPath(): Promise<string> {
	const fa = getDefaultFileAdapter();
	const dir = fa.join(fa.homedir(), '.inkwell');
	await fa.mkdir(dir);
	return fa.join(dir, 'config.json');
}

async function readActivity(): Promise<Activity> {
	const fa = getDefaultFileAdapter();
	try {
		const p = await activityPath();
		const raw = await fa.readText(p);
		return JSON.parse(raw) as Activity;
	} catch { return {}; }
}

async function writeActivity(a: Activity): Promise<void> {
	const fa = getDefaultFileAdapter();
	const p = await activityPath();
	await fa.writeText(p, JSON.stringify(a, null, 2));
}

async function readConfig(): Promise<{ dailyGoal?: number }> {
	const fa = getDefaultFileAdapter();
	try {
		const p = await configPath();
		const raw = await fa.readText(p);
		return JSON.parse(raw);
	} catch { return {}; }
}

async function writeConfig(c: { dailyGoal?: number }): Promise<void> {
	const fa = getDefaultFileAdapter();
	const p = await configPath();
	await fa.writeText(p, JSON.stringify(c, null, 2));
}

// Computes streak with 2-day leniency: skipping one day is OK.
function computeStreak(activity: Activity, goal: number): number {
	const today = new Date();
	let streak = 0;
	let gap = 0;
	for (let i = 0; i < 365; i++) {
		const d = new Date(today);
		d.setDate(today.getDate() - i);
		const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
		const wrote = (activity[key]?.words ?? 0) >= Math.max(1, Math.floor(goal * 0.2));
		if (wrote) {
			streak++;
			gap = 0;
		} else {
			gap++;
			if (gap > 1) { break; }
		}
	}
	return streak;
}

export function WritingSessionProvider({ children }: { children: React.ReactNode }) {
	const [activity, setActivity] = React.useState<Activity>({});
	const [dailyGoal, setDailyGoalState] = React.useState<number>(500);
	const [loading, setLoading] = React.useState(true);
	const [sprint, setSprint] = React.useState<SprintState>({
		running: false, startedAt: null, durationMinutes: 25, targetWords: 250, wordsAtStart: 0,
	});
	const [now, setNow] = React.useState(Date.now());

	React.useEffect(() => {
		(async () => {
			const [a, c] = await Promise.all([readActivity(), readConfig()]);
			setActivity(a);
			if (c.dailyGoal) { setDailyGoalState(c.dailyGoal); }
			setLoading(false);
		})();
	}, []);

	// Heartbeat for sprint countdown
	React.useEffect(() => {
		if (!sprint.running) { return; }
		const id = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(id);
	}, [sprint.running]);

	// Debounced write for activity file
	const writeTimer = React.useRef<number | null>(null);
	const queueWrite = React.useCallback((next: Activity) => {
		if (writeTimer.current) { window.clearTimeout(writeTimer.current); }
		writeTimer.current = window.setTimeout(() => {
			writeActivity(next).catch(() => { /* skip */ });
			writeTimer.current = null;
		}, 1500);
	}, []);

	const recordWords = React.useCallback((delta: number) => {
		if (delta <= 0) { return; }
		setActivity(prev => {
			const key = todayKey();
			const cur = prev[key] ?? { words: 0, minutes: 0 };
			const hour = new Date().getHours();
			const hours = (cur.hours ?? new Array(24).fill(0)).slice();
			hours[hour] = (hours[hour] ?? 0) + delta;
			const next = { ...prev, [key]: { ...cur, words: cur.words + delta, hours } };
			queueWrite(next);
			return next;
		});
	}, [queueWrite]);

	const setDailyGoal = React.useCallback(async (g: number) => {
		setDailyGoalState(g);
		await writeConfig({ dailyGoal: g });
	}, []);

	const wordsToday = activity[todayKey()]?.words ?? 0;
	const streak = computeStreak(activity, dailyGoal);

	const sprintWordsWritten = sprint.running
		? Math.max(0, wordsToday - sprint.wordsAtStart)
		: 0;

	const sprintRemainingSec = sprint.running && sprint.startedAt
		? Math.max(0, Math.round((sprint.startedAt + sprint.durationMinutes * 60_000 - now) / 1000))
		: 0;

	// Auto-stop sprint when time elapses
	React.useEffect(() => {
		if (sprint.running && sprintRemainingSec === 0) {
			setSprint(s => ({ ...s, running: false, startedAt: null }));
		}
	}, [sprint.running, sprintRemainingSec]);

	const startSprint = React.useCallback((durationMinutes: number, targetWords: number) => {
		setSprint({ running: true, startedAt: Date.now(), durationMinutes, targetWords, wordsAtStart: wordsToday });
	}, [wordsToday]);

	const stopSprint = React.useCallback(() => {
		setSprint(s => ({ ...s, running: false, startedAt: null }));
	}, []);

	// Memoize so context consumers (StatusFooter, sidebar streak badge, etc)
	// don't re-render on every render of this provider. The provider re-runs
	// on every keystroke through recordWords; without memo, every consumer
	// repaints too.
	const value = React.useMemo<SessionValue>(() => ({
		activity, dailyGoal, wordsToday, streak, loading,
		recordWords, setDailyGoal,
		sprint, startSprint, stopSprint, sprintRemainingSec, sprintWordsWritten,
	}), [activity, dailyGoal, wordsToday, streak, loading, recordWords, setDailyGoal,
		sprint, startSprint, stopSprint, sprintRemainingSec, sprintWordsWritten]);

	return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWritingSession(): SessionValue {
	const v = React.useContext(Ctx);
	if (!v) { throw new Error('useWritingSession: WritingSessionProvider missing'); }
	return v;
}
