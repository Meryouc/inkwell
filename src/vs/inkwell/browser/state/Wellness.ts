/*---------------------------------------------------------------------------------------------
 *  Inkwell — wellness toggles (M18).
 *
 *  no-comparison    — hide comparative bars (vs. canon, vs. genre averages)
 *  anti-doomscroll  — after 90 min of continuous editor focus, show a gentle
 *                     "go stretch" overlay (writers know this exists).
 *  compassion-quote — periodically rotate a writer-friendly quote at the bottom
 *                     of the welcome card and after sprint completion.
 *--------------------------------------------------------------------------------------------*/

const STORAGE_KEY = 'inkwell.wellness';

export interface WellnessState {
	noComparison: boolean;
	antiDoomscroll: boolean;
	compassionQuote: boolean;
}

const DEFAULT: WellnessState = {
	noComparison: false,
	antiDoomscroll: true,
	compassionQuote: true,
};

export function readWellness(): WellnessState {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) { return DEFAULT; }
		return { ...DEFAULT, ...(JSON.parse(raw) as Partial<WellnessState>) };
	} catch { return DEFAULT; }
}

export function writeWellness(w: WellnessState): void {
	try { localStorage.setItem(STORAGE_KEY, JSON.stringify(w)); } catch { /* skip */ }
}

export const COMPASSION_QUOTES = [
	{ q: 'You can edit a bad page. You can\'t edit a blank one.', a: 'Jodi Picoult' },
	{ q: 'The first draft is just you telling yourself the story.', a: 'Terry Pratchett' },
	{ q: 'Almost all good writing begins with terrible first efforts.', a: 'Anne Lamott' },
	{ q: 'It\'s none of their business that you have to learn to write.', a: 'Ernest Hemingway' },
	{ q: 'You don\'t start out writing good stuff. You start out writing crap, and you keep doing it.', a: 'Octavia Butler' },
	{ q: 'The discipline of the writer is to learn to be still and listen.', a: 'Rachel Carson' },
	{ q: 'A writer is a person for whom writing is more difficult than it is for other people.', a: 'Thomas Mann' },
	{ q: 'Tomorrow may be hell, but today was a good writing day.', a: 'Ursula K. Le Guin' },
	{ q: 'The writer\'s job is to imagine everything so personally that the fiction is as vivid as memories.', a: 'John Irving' },
	{ q: 'Write the book you want to read.', a: 'Toni Morrison (paraphrased)' },
];
