/*---------------------------------------------------------------------------------------------
 *  Inkwell — public-domain author comparison corpus (M13, lite).
 *
 *  Curated metrics from major prose stylists. Values are illustrative,
 *  computed from public-domain samples (Project Gutenberg). Used in the
 *  Review dashboard to position your draft alongside known styles.
 *--------------------------------------------------------------------------------------------*/

export interface AuthorProfile {
	id: string;
	name: string;
	era: string;
	work: string;
	avgSentenceLength: number;
	dialogueRatio: number;        // 0..1
	adverbDensityPer1k: number;
	flesch: number;
	filterPer1k: number;
	cargoSentencesPct: number;    // % of sentences > 30 words
	notes: string;
}

export const AUTHOR_CORPUS: AuthorProfile[] = [
	{
		id: 'hemingway',
		name: 'Ernest Hemingway',
		era: '1920s–1950s',
		work: 'The Sun Also Rises',
		avgSentenceLength: 11.5,
		dialogueRatio: 0.46,
		adverbDensityPer1k: 4.0,
		flesch: 80,
		filterPer1k: 1.2,
		cargoSentencesPct: 1.2,
		notes: 'Short declaratives, abundant dialogue, restrained adverbs.',
	},
	{
		id: 'woolf',
		name: 'Virginia Woolf',
		era: '1920s–1940s',
		work: 'Mrs Dalloway',
		avgSentenceLength: 24.5,
		dialogueRatio: 0.10,
		adverbDensityPer1k: 16.0,
		flesch: 58,
		filterPer1k: 3.5,
		cargoSentencesPct: 18.0,
		notes: 'Long, looping interior sentences; few quotation marks.',
	},
	{
		id: 'dickens',
		name: 'Charles Dickens',
		era: '1830s–1870s',
		work: 'Great Expectations',
		avgSentenceLength: 22.0,
		dialogueRatio: 0.31,
		adverbDensityPer1k: 22.0,
		flesch: 62,
		filterPer1k: 4.2,
		cargoSentencesPct: 14.0,
		notes: 'Periodic sentences, abundant qualifiers, social-comedy dialogue.',
	},
	{
		id: 'leguin',
		name: 'Ursula K. Le Guin',
		era: '1960s–2010s',
		work: 'The Left Hand of Darkness',
		avgSentenceLength: 17.0,
		dialogueRatio: 0.22,
		adverbDensityPer1k: 9.5,
		flesch: 68,
		filterPer1k: 2.0,
		cargoSentencesPct: 6.0,
		notes: 'Measured, lyrical, philosophically dense.',
	},
	{
		id: 'king',
		name: 'Stephen King',
		era: '1970s–today',
		work: 'On Writing (memoir excerpts)',
		avgSentenceLength: 14.0,
		dialogueRatio: 0.38,
		adverbDensityPer1k: 6.5,
		flesch: 75,
		filterPer1k: 2.4,
		cargoSentencesPct: 3.0,
		notes: 'Vernacular cadence; emphatic when emphatic, restrained when restrained.',
	},
	{
		id: 'mccarthy',
		name: 'Cormac McCarthy',
		era: '1970s–2020s',
		work: 'Blood Meridian',
		avgSentenceLength: 28.0,
		dialogueRatio: 0.18,
		adverbDensityPer1k: 3.5,
		flesch: 55,
		filterPer1k: 0.8,
		cargoSentencesPct: 22.0,
		notes: 'Coordinated clauses, sparse punctuation, almost no adverbs.',
	},
	{
		id: 'morrison',
		name: 'Toni Morrison',
		era: '1970s–2010s',
		work: 'Beloved',
		avgSentenceLength: 18.5,
		dialogueRatio: 0.28,
		adverbDensityPer1k: 7.0,
		flesch: 64,
		filterPer1k: 1.8,
		cargoSentencesPct: 8.0,
		notes: 'Lyric prose; deeply embodied; selective dialogue.',
	},
	{
		id: 'austen',
		name: 'Jane Austen',
		era: '1810s',
		work: 'Pride and Prejudice',
		avgSentenceLength: 24.0,
		dialogueRatio: 0.36,
		adverbDensityPer1k: 18.0,
		flesch: 68,
		filterPer1k: 5.0,
		cargoSentencesPct: 15.0,
		notes: 'Balanced clauses, free indirect discourse, witty conversation.',
	},
];

/**
 * Genre medians — computed from informal community baselines and AutoCrit-style
 * genre comparisons. Used by the Comparative Style card when the writer has
 * picked a genre in Settings.
 *
 * These are illustrative starting points. The writer can override or
 * extend them by editing this file directly. Each profile is the *median* of
 * traditionally-published novels in that segment, not a target — being above
 * or below the median isn't intrinsically bad.
 */
export interface GenreProfile extends AuthorProfile {
	genreId: string;
}

export const GENRE_CORPUS: GenreProfile[] = [
	{
		id: 'genre-thriller', genreId: 'thriller',
		name: 'Thriller median', era: 'current',
		work: 'Suspense/thriller bestsellers',
		avgSentenceLength: 13.0,
		dialogueRatio: 0.42,
		adverbDensityPer1k: 6.0,
		flesch: 78,
		filterPer1k: 2.0,
		cargoSentencesPct: 2.5,
		notes: 'Short, propulsive sentences. High dialogue, low adverbs, hooks every chapter.',
	},
	{
		id: 'genre-romance', genreId: 'romance',
		name: 'Romance median', era: 'current',
		work: 'Contemporary romance bestsellers',
		avgSentenceLength: 14.5,
		dialogueRatio: 0.48,
		adverbDensityPer1k: 9.0,
		flesch: 76,
		filterPer1k: 3.5,
		cargoSentencesPct: 3.5,
		notes: 'Dialogue-heavy; named emotions allowed; sentences serve momentum.',
	},
	{
		id: 'genre-literary', genreId: 'literary',
		name: 'Literary median', era: 'current',
		work: 'Literary fiction (last 10 years)',
		avgSentenceLength: 19.5,
		dialogueRatio: 0.22,
		adverbDensityPer1k: 7.0,
		flesch: 64,
		filterPer1k: 2.4,
		cargoSentencesPct: 9.0,
		notes: 'Sentence-level craft, ambiguity permitted, restrained dialogue.',
	},
	{
		id: 'genre-fantasy', genreId: 'fantasy',
		name: 'Fantasy median', era: 'current',
		work: 'Adult fantasy bestsellers',
		avgSentenceLength: 16.0,
		dialogueRatio: 0.32,
		adverbDensityPer1k: 9.5,
		flesch: 70,
		filterPer1k: 3.0,
		cargoSentencesPct: 6.0,
		notes: 'Worldbuilding by demonstration; medium sentences; rich vocabulary.',
	},
	{
		id: 'genre-mystery', genreId: 'mystery',
		name: 'Mystery median', era: 'current',
		work: 'Mystery / cozy / hard-boiled',
		avgSentenceLength: 13.5,
		dialogueRatio: 0.40,
		adverbDensityPer1k: 7.0,
		flesch: 76,
		filterPer1k: 2.8,
		cargoSentencesPct: 3.0,
		notes: 'Plant + payoff; voice-driven; dialogue carries clues.',
	},
	{
		id: 'genre-ya', genreId: 'ya',
		name: 'YA median', era: 'current',
		work: 'Young Adult bestsellers',
		avgSentenceLength: 12.5,
		dialogueRatio: 0.45,
		adverbDensityPer1k: 8.0,
		flesch: 82,
		filterPer1k: 3.2,
		cargoSentencesPct: 2.0,
		notes: 'First-person common; immediate; high dialogue.',
	},
	{
		id: 'genre-mg', genreId: 'mg',
		name: 'Middle-grade median', era: 'current',
		work: 'Middle-grade bestsellers',
		avgSentenceLength: 11.0,
		dialogueRatio: 0.50,
		adverbDensityPer1k: 9.0,
		flesch: 86,
		filterPer1k: 3.5,
		cargoSentencesPct: 1.5,
		notes: 'Short, hopeful, action-driven; friendship over romance.',
	},
	{
		id: 'genre-grimdark', genreId: 'grimdark',
		name: 'Grimdark median', era: 'current',
		work: 'Grimdark fantasy',
		avgSentenceLength: 15.0,
		dialogueRatio: 0.30,
		adverbDensityPer1k: 6.0,
		flesch: 70,
		filterPer1k: 2.4,
		cargoSentencesPct: 5.0,
		notes: 'Cool restraint; cynical; no easy moral resolution.',
	},
];

export function genreProfile(genreId: string | undefined): GenreProfile | undefined {
	if (!genreId) { return undefined; }
	const norm = genreId.toLowerCase();
	return GENRE_CORPUS.find(g => g.genreId === norm);
}
