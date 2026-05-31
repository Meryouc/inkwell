/*---------------------------------------------------------------------------------------------
 *  Inkwell — writing statistics.
 *
 *  Pure-JS aggregator over the activity log in `~/.inkwell/activity.json`.
 *  All metrics are recomputed from raw data on demand — no separate cache.
 *
 *  Inspired by Scribbook's writing-statistics dashboard: streak, velocity,
 *  productivity-by-hour, productivity-by-day, ETA-to-goal, milestones.
 *--------------------------------------------------------------------------------------------*/

interface DayRecord { words: number; minutes: number; hours?: number[]; sessions?: number }
type Activity = Record<string, DayRecord>;

export interface StatsTotals {
	totalWords: number;
	activeDays: number;
	totalDays: number;          // span between first and last writing day
	totalMinutes: number;
	meanWordsPerActiveDay: number;
	medianWordsPerActiveDay: number;
	bestDay: { date: string; words: number } | null;
	bestWeek: { weekStart: string; words: number } | null;
	bestMonth: { month: string; words: number } | null;
}

export interface StreakStats {
	current: number;
	longest: number;
	thisWeekDays: number;          // days written this calendar week
	thisMonthDays: number;
	goalHitRate: number;            // 0..1 — fraction of active days that hit daily goal
}

export interface ProductivityByClock {
	hours: number[];          // 24 slots
	dayOfWeek: number[];      // 7 slots, Sunday=0
	bestHour: { hour: number; words: number } | null;
	bestDay: { day: number; words: number } | null;
}

export interface Velocity {
	last7Avg: number;          // avg words/day over last 7 days incl. zero days
	last30Avg: number;
	last90Avg: number;
	trend: 'up' | 'down' | 'flat';
}

export interface GoalProjection {
	manuscriptGoal: number;
	currentManuscriptWords: number;
	wordsRemaining: number;
	dailyAtCurrentPace: number;   // current 30-day pace
	daysToGoal: number | null;     // null if pace == 0
	etaDate: string | null;        // ISO date
}

export interface Achievement {
	id: string;
	label: string;
	tier: 'bronze' | 'silver' | 'gold';
	earned: boolean;
	earnedAt?: string;
}

export interface WritingStats {
	totals: StatsTotals;
	streak: StreakStats;
	clock: ProductivityByClock;
	velocity: Velocity;
	achievements: Achievement[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function dateKey(d: Date): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBetween(a: Date, b: Date): number {
	return Math.floor((b.getTime() - a.getTime()) / DAY_MS);
}

function median(nums: number[]): number {
	if (nums.length === 0) { return 0; }
	const sorted = nums.slice().sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function computeTotals(activity: Activity): StatsTotals {
	const entries = Object.entries(activity).filter(([, v]) => (v?.words ?? 0) > 0);
	const totalWords = entries.reduce((a, [, v]) => a + (v.words ?? 0), 0);
	const totalMinutes = entries.reduce((a, [, v]) => a + (v.minutes ?? 0), 0);
	const activeDays = entries.length;
	const wordsList = entries.map(([, v]) => v.words ?? 0);

	let firstDate: Date | null = null;
	let lastDate: Date | null = null;
	for (const [k] of entries) {
		const d = new Date(k);
		if (!firstDate || d < firstDate) { firstDate = d; }
		if (!lastDate || d > lastDate) { lastDate = d; }
	}
	const totalDays = firstDate && lastDate ? daysBetween(firstDate, lastDate) + 1 : 0;

	// Best day
	let bestDay: { date: string; words: number } | null = null;
	for (const [k, v] of entries) {
		if (!bestDay || v.words > bestDay.words) { bestDay = { date: k, words: v.words }; }
	}

	// Best week (rolling 7-day windows aligned to Mondays)
	const weekTotals = new Map<string, number>();
	for (const [k, v] of entries) {
		const d = new Date(k);
		const day = d.getDay();
		const mondayOffset = (day + 6) % 7;     // distance back to Monday
		const monday = new Date(d.getTime() - mondayOffset * DAY_MS);
		const key = dateKey(monday);
		weekTotals.set(key, (weekTotals.get(key) ?? 0) + v.words);
	}
	let bestWeek: { weekStart: string; words: number } | null = null;
	for (const [k, w] of weekTotals) {
		if (!bestWeek || w > bestWeek.words) { bestWeek = { weekStart: k, words: w }; }
	}

	// Best month
	const monthTotals = new Map<string, number>();
	for (const [k, v] of entries) {
		const month = k.slice(0, 7); // YYYY-MM
		monthTotals.set(month, (monthTotals.get(month) ?? 0) + v.words);
	}
	let bestMonth: { month: string; words: number } | null = null;
	for (const [m, w] of monthTotals) {
		if (!bestMonth || w > bestMonth.words) { bestMonth = { month: m, words: w }; }
	}

	return {
		totalWords, activeDays, totalDays, totalMinutes,
		meanWordsPerActiveDay: activeDays > 0 ? Math.round(totalWords / activeDays) : 0,
		medianWordsPerActiveDay: Math.round(median(wordsList)),
		bestDay, bestWeek, bestMonth,
	};
}

function computeStreak(activity: Activity, dailyGoal: number): StreakStats {
	const today = new Date();
	const todayKey = dateKey(today);
	const threshold = Math.max(1, Math.floor(dailyGoal * 0.2));

	// Current streak (existing logic — 2-day leniency)
	let current = 0;
	let cursor = new Date(today);
	let missed = 0;
	for (let i = 0; i < 365; i++) {
		const key = dateKey(cursor);
		const wrote = (activity[key]?.words ?? 0) >= threshold;
		if (wrote) { current++; missed = 0; }
		else { missed++; if (missed > 1 || key === todayKey) { break; } }
		cursor = new Date(cursor.getTime() - DAY_MS);
	}

	// Longest streak ever (no leniency for "longest"; strict consecutive days hitting threshold)
	const dates = Object.keys(activity)
		.filter(k => (activity[k]?.words ?? 0) >= threshold)
		.sort();
	let longest = 0, run = 0;
	let prev: Date | null = null;
	for (const k of dates) {
		const d = new Date(k);
		if (prev && daysBetween(prev, d) === 1) { run++; }
		else { run = 1; }
		if (run > longest) { longest = run; }
		prev = d;
	}

	// This week
	const dayOfWeek = today.getDay();
	const mondayOffset = (dayOfWeek + 6) % 7;
	const monday = new Date(today.getTime() - mondayOffset * DAY_MS);
	let thisWeekDays = 0;
	for (let i = 0; i <= mondayOffset; i++) {
		const k = dateKey(new Date(monday.getTime() + i * DAY_MS));
		if ((activity[k]?.words ?? 0) > 0) { thisWeekDays++; }
	}

	// This month
	let thisMonthDays = 0;
	const month = today.getMonth(), year = today.getFullYear();
	for (let day = 1; day <= today.getDate(); day++) {
		const k = dateKey(new Date(year, month, day));
		if ((activity[k]?.words ?? 0) > 0) { thisMonthDays++; }
	}

	// Goal hit rate
	const activeKeys = Object.keys(activity).filter(k => (activity[k]?.words ?? 0) > 0);
	const hit = activeKeys.filter(k => (activity[k]?.words ?? 0) >= dailyGoal).length;
	const goalHitRate = activeKeys.length > 0 ? hit / activeKeys.length : 0;

	return { current, longest, thisWeekDays, thisMonthDays, goalHitRate };
}

function computeClock(activity: Activity): ProductivityByClock {
	const hours = new Array(24).fill(0);
	const dayOfWeek = new Array(7).fill(0);
	for (const [k, v] of Object.entries(activity)) {
		if ((v.words ?? 0) <= 0) { continue; }
		const d = new Date(k);
		dayOfWeek[d.getDay()] += v.words;
		if (v.hours) {
			for (let h = 0; h < 24; h++) { hours[h] += v.hours[h] ?? 0; }
		}
	}
	let bestHour: { hour: number; words: number } | null = null;
	for (let h = 0; h < 24; h++) {
		if (!bestHour || hours[h] > bestHour.words) { bestHour = { hour: h, words: hours[h] }; }
	}
	if (bestHour && bestHour.words === 0) { bestHour = null; }
	let bestDay: { day: number; words: number } | null = null;
	for (let d = 0; d < 7; d++) {
		if (!bestDay || dayOfWeek[d] > bestDay.words) { bestDay = { day: d, words: dayOfWeek[d] }; }
	}
	if (bestDay && bestDay.words === 0) { bestDay = null; }
	return { hours, dayOfWeek, bestHour, bestDay };
}

function computeVelocity(activity: Activity): Velocity {
	const today = new Date();
	const sumLast = (days: number): number => {
		let sum = 0;
		for (let i = 0; i < days; i++) {
			const k = dateKey(new Date(today.getTime() - i * DAY_MS));
			sum += activity[k]?.words ?? 0;
		}
		return sum;
	};
	const last7 = sumLast(7);
	const last30 = sumLast(30);
	const last90 = sumLast(90);
	const last7Avg = last7 / 7;
	const last30Avg = last30 / 30;
	const last90Avg = last90 / 90;
	let trend: Velocity['trend'] = 'flat';
	if (last7Avg > last30Avg * 1.15) { trend = 'up'; }
	else if (last7Avg < last30Avg * 0.85) { trend = 'down'; }
	return { last7Avg, last30Avg, last90Avg, trend };
}

export function projectEta(currentWords: number, manuscriptGoal: number, dailyPace: number): GoalProjection {
	const wordsRemaining = Math.max(0, manuscriptGoal - currentWords);
	let daysToGoal: number | null = null;
	let etaDate: string | null = null;
	if (dailyPace > 0 && wordsRemaining > 0) {
		daysToGoal = Math.ceil(wordsRemaining / dailyPace);
		const eta = new Date(Date.now() + daysToGoal * DAY_MS);
		etaDate = dateKey(eta);
	}
	return {
		manuscriptGoal,
		currentManuscriptWords: currentWords,
		wordsRemaining,
		dailyAtCurrentPace: Math.round(dailyPace),
		daysToGoal,
		etaDate,
	};
}

function computeAchievements(totals: StatsTotals, streak: StreakStats): Achievement[] {
	const out: Achievement[] = [
		{ id: 'first-1k', label: 'First 1,000 words', tier: 'bronze', earned: totals.totalWords >= 1000 },
		{ id: 'first-10k', label: 'First 10,000 words', tier: 'bronze', earned: totals.totalWords >= 10_000 },
		{ id: 'first-25k', label: 'First 25,000 words', tier: 'silver', earned: totals.totalWords >= 25_000 },
		{ id: 'first-50k', label: 'NaNoWriMo length (50k)', tier: 'silver', earned: totals.totalWords >= 50_000 },
		{ id: 'first-80k', label: 'First 80,000 words (novel length)', tier: 'gold', earned: totals.totalWords >= 80_000 },
		{ id: 'first-100k', label: 'First 100,000 words', tier: 'gold', earned: totals.totalWords >= 100_000 },
		{ id: 'streak-7', label: '7-day streak', tier: 'bronze', earned: streak.longest >= 7 },
		{ id: 'streak-14', label: '14-day streak', tier: 'silver', earned: streak.longest >= 14 },
		{ id: 'streak-30', label: '30-day streak', tier: 'silver', earned: streak.longest >= 30 },
		{ id: 'streak-100', label: '100-day streak', tier: 'gold', earned: streak.longest >= 100 },
		{ id: 'active-10', label: '10 active writing days', tier: 'bronze', earned: totals.activeDays >= 10 },
		{ id: 'active-100', label: '100 active writing days', tier: 'gold', earned: totals.activeDays >= 100 },
	];
	return out;
}

export function computeStats(activity: Activity, dailyGoal: number): WritingStats {
	const totals = computeTotals(activity);
	const streak = computeStreak(activity, dailyGoal);
	const clock = computeClock(activity);
	const velocity = computeVelocity(activity);
	const achievements = computeAchievements(totals, streak);
	return { totals, streak, clock, velocity, achievements };
}

export const HOUR_LABELS = [
	'12a', '1a', '2a', '3a', '4a', '5a', '6a', '7a', '8a', '9a', '10a', '11a',
	'12p', '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p', '10p', '11p',
];

export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function bestWindow(hours: number[]): { from: number; to: number; share: number } | null {
	const total = hours.reduce((a, b) => a + b, 0);
	if (total === 0) { return null; }
	// Find the contiguous 3-hour window with the highest share
	let bestSum = 0; let bestStart = 0;
	for (let i = 0; i < 22; i++) {
		const s = hours[i] + hours[i + 1] + hours[i + 2];
		if (s > bestSum) { bestSum = s; bestStart = i; }
	}
	return { from: bestStart, to: bestStart + 3, share: bestSum / total };
}
