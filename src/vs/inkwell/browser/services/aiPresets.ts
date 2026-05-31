/*---------------------------------------------------------------------------------------------
 *  Inkwell — AI genre & tone presets.
 *
 *  Two optional context layers can inform requested AI work:
 *
 *    GENRE — selected once per project (set in Settings or inkwell.json
 *            "genre" field). Advisory passes treat it as a comparison lens,
 *            not a demand to normalize the manuscript.
 *
 *    TONE  — applied only to explicit draft alternatives. Adds a short
 *            voice instruction to the system prompt ("tighter", "more visceral",
 *            "more inner conflict", "more sensory", "more vulnerable", etc.)
 *
 *  Tone is deliberately omitted from readings, diagnostics, and chat.
 *--------------------------------------------------------------------------------------------*/

export type GenreId =
	| 'literary' | 'commercial' | 'literary-thriller' | 'thriller'
	| 'mystery' | 'cozy-mystery' | 'romance' | 'historical-romance'
	| 'fantasy' | 'epic-fantasy' | 'urban-fantasy' | 'grimdark'
	| 'sci-fi' | 'hard-sci-fi' | 'space-opera'
	| 'horror' | 'gothic' | 'ya' | 'mg' | 'middle-grade'
	| 'memoir' | 'literary-memoir' | 'unspecified';

export interface GenreMeta {
	id: GenreId;
	label: string;
	description: string;
	systemStanza: string;
	adverbTolerance: 'low' | 'medium' | 'high';    // affects line-clinic sensitivity
	dialogueExpectation: 'low' | 'medium' | 'high';
}

export const GENRES: GenreMeta[] = [
	{ id: 'unspecified', label: 'Unspecified', description: 'Default voice.', systemStanza: '', adverbTolerance: 'medium', dialogueExpectation: 'medium' },
	{ id: 'literary', label: 'Literary fiction', description: 'Sentence-level craft, interiority, ambiguity over resolution.',
		systemStanza: `GENRE: literary fiction. Favor compression and ambiguity over explanation. Allow long, syntactically articulated sentences when earned. Avoid generic action verbs; prefer specificity. Trust the reader. Pace tolerates interior digression. The line is the unit.`,
		adverbTolerance: 'medium', dialogueExpectation: 'low' },
	{ id: 'commercial', label: 'Commercial fiction', description: 'Page-turner momentum; concrete sentences; clear stakes.',
		systemStanza: `GENRE: commercial fiction. Short, vivid sentences. Concrete nouns and active verbs. Move plot every scene. Dialogue should reveal character and advance story together.`,
		adverbTolerance: 'low', dialogueExpectation: 'high' },
	{ id: 'thriller', label: 'Thriller', description: 'Compressed prose; chapter-end hooks; high stakes.',
		systemStanza: `GENRE: thriller. Tight present-action sentences. Verbs of motion. Beats and dialogue interleave. End scenes on a question or shock. No interiority that doesn't read as ticking dread.`,
		adverbTolerance: 'low', dialogueExpectation: 'high' },
	{ id: 'literary-thriller', label: 'Literary thriller', description: 'Thriller momentum with literary interiority.',
		systemStanza: `GENRE: literary thriller. Hybrid voice. Carry the page-turn while permitting one or two charged interior moments per scene. No info-dump. Compression at the sentence level, suspense at the scene level.`,
		adverbTolerance: 'low', dialogueExpectation: 'medium' },
	{ id: 'mystery', label: 'Mystery', description: 'Clue economy; misdirection; satisfying reveal.',
		systemStanza: `GENRE: mystery. Plant clues fairly. Keep three suspects live. Reveal pace must accelerate in the final third. Voice can be cozy or hard-boiled — match the established register.`,
		adverbTolerance: 'medium', dialogueExpectation: 'high' },
	{ id: 'cozy-mystery', label: 'Cozy mystery', description: 'Warm voice, low gore, community amateur sleuth.',
		systemStanza: `GENRE: cozy mystery. Warm narrator. No on-page violence; no explicit content. Community of recurring side characters. Resolve with cleverness, not force. Light humor allowed.`,
		adverbTolerance: 'medium', dialogueExpectation: 'high' },
	{ id: 'romance', label: 'Romance', description: 'Emotional beats, mutual attraction → conflict → HEA/HFN.',
		systemStanza: `GENRE: romance. The relationship IS the plot. Each scene must shift attraction, conflict, or trust between the leads. End with a HEA (happily ever after) or HFN (happy for now). Internal sensations and small touches carry the heat.`,
		adverbTolerance: 'medium', dialogueExpectation: 'high' },
	{ id: 'historical-romance', label: 'Historical romance', description: 'Period-accurate voice + romance beats.',
		systemStanza: `GENRE: historical romance. Avoid anachronism in vocabulary and reference. Period objects do heavy lifting. Constraints of the era amplify the love-stakes.`,
		adverbTolerance: 'medium', dialogueExpectation: 'medium' },
	{ id: 'fantasy', label: 'Fantasy', description: 'Worldbuilding integrated into prose; magic with cost.',
		systemStanza: `GENRE: fantasy. Worldbuilding by demonstration, not exposition. Magic has rules; rules have costs. Names and terms carry texture without explanation in the moment. Trust the reader to absorb.`,
		adverbTolerance: 'medium', dialogueExpectation: 'medium' },
	{ id: 'epic-fantasy', label: 'Epic fantasy', description: 'Multi-POV, long arcs, civilizations at stake.',
		systemStanza: `GENRE: epic fantasy. Multi-POV; civilizational stakes. Tolerance for prologue, lineage, geography. Voice must vary between POVs. Battles serve character revelation.`,
		adverbTolerance: 'medium', dialogueExpectation: 'medium' },
	{ id: 'urban-fantasy', label: 'Urban fantasy', description: 'Modern city + hidden magic; first person common.',
		systemStanza: `GENRE: urban fantasy. Often first-person POV with attitude. Modern world plus hidden rules. Snappy dialogue. Mystery + magic intertwined.`,
		adverbTolerance: 'low', dialogueExpectation: 'high' },
	{ id: 'grimdark', label: 'Grimdark', description: 'Moral ambiguity, hard violence, cynicism, no easy victory.',
		systemStanza: `GENRE: grimdark. No moral easy outs. Violence has weight and consequence. Heroes are compromised. Cynicism on the page, but never nihilism for its own sake — the bleakness must mean.`,
		adverbTolerance: 'low', dialogueExpectation: 'medium' },
	{ id: 'sci-fi', label: 'Science fiction', description: 'Speculative extrapolation + character consequence.',
		systemStanza: `GENRE: science fiction. Speculation grounded in implication. Concrete worldbuilding via small details. Characters wrestle with what the technology means for them. No tech-lecture; let the reader infer.`,
		adverbTolerance: 'medium', dialogueExpectation: 'medium' },
	{ id: 'hard-sci-fi', label: 'Hard science fiction', description: 'Scientifically rigorous; technology drives plot.',
		systemStanza: `GENRE: hard SF. Technical accuracy matters. Speculation extends from real physics, biology, computation. Character drama emerges from the constraints, not despite them.`,
		adverbTolerance: 'low', dialogueExpectation: 'medium' },
	{ id: 'space-opera', label: 'Space opera', description: 'Wide-scope, romantic, ensemble, propulsive.',
		systemStanza: `GENRE: space opera. Scale across systems. Found-family ensembles. Propulsive plot beats. Allow grandeur in language; avoid arid prose.`,
		adverbTolerance: 'medium', dialogueExpectation: 'high' },
	{ id: 'horror', label: 'Horror', description: 'Dread + restraint; the unseen does the work.',
		systemStanza: `GENRE: horror. Restraint amplifies fear. The unseen does the work. Specific sensory detail. Don't name the dread — make the reader feel it. One image to plant, one image to pay off.`,
		adverbTolerance: 'low', dialogueExpectation: 'low' },
	{ id: 'gothic', label: 'Gothic', description: 'Atmosphere, decay, secrets, weather-coded mood.',
		systemStanza: `GENRE: gothic. Setting is character. Decay, secrets, family history. Weather and architecture carry mood. Long sentences permitted when they sustain dread.`,
		adverbTolerance: 'medium', dialogueExpectation: 'low' },
	{ id: 'ya', label: 'Young Adult', description: 'Teen protagonist, identity questions, present-tense common.',
		systemStanza: `GENRE: YA. Protagonist 14-18. Identity at stake. Voice colloquial, immediate. Adults are peripheral or antagonistic. No condescension; the reader is smart.`,
		adverbTolerance: 'low', dialogueExpectation: 'high' },
	{ id: 'mg', label: 'Middle grade', description: 'Ages 8-12, friendship + agency, no romance, hopeful tone.',
		systemStanza: `GENRE: middle grade. Protagonist 9-13. Voice clear, action-driven, hopeful. Friendship over romance. Adults often absent or in trouble. No despair without rescue.`,
		adverbTolerance: 'medium', dialogueExpectation: 'high' },
	{ id: 'memoir', label: 'Memoir', description: 'Self as material, scene-built, reflective.',
		systemStanza: `GENRE: memoir. The self is the material. Scenes carry the work; reflection earns its place by emerging from them. Verifiable detail; no novelistic invention.`,
		adverbTolerance: 'medium', dialogueExpectation: 'medium' },
	{ id: 'literary-memoir', label: 'Literary memoir', description: 'Memoir prose with literary-fiction craft.',
		systemStanza: `GENRE: literary memoir. Memoir scenes with literary attention to sentence and silence. Recursive structure permitted; chronology serves theme.`,
		adverbTolerance: 'medium', dialogueExpectation: 'low' },
];

export const TONES = [
	{ id: 'plain', label: 'Plain', stanza: '' },
	{ id: 'tighter', label: 'Tighter', stanza: 'Tone: tighten by 20–30%. Cut every word that doesn\'t earn its keep. Preserve specificity.' },
	{ id: 'visceral', label: 'More visceral', stanza: 'Tone: more visceral. Add body-level sensation. Replace named emotions with physical cues.' },
	{ id: 'inner', label: 'More inner conflict', stanza: 'Tone: more interiority. Show the POV character contradicting themselves in thought, or noticing something they don\'t want to.' },
	{ id: 'sensory', label: 'More sensory', stanza: 'Tone: layer in one or two non-visual senses (sound, smell, texture, temperature). Don\'t list them — embed them in action.' },
	{ id: 'vulnerable', label: 'More vulnerable', stanza: 'Tone: more vulnerable. Let the POV character risk a real admission, in dialogue or thought. No false bravado.' },
	{ id: 'cooler', label: 'Cooler / restrained', stanza: 'Tone: cooler. Pull back. Strip emotion-words. Let the action carry the feeling.' },
	{ id: 'lyrical', label: 'More lyrical', stanza: 'Tone: more lyrical. Permit one earned image or rhythm. Do not over-ornament. One musical beat per paragraph maximum.' },
	{ id: 'punchy', label: 'Punchier', stanza: 'Tone: shorter sentences. Strong verbs. End on the hard word.' },
	{ id: 'third-level', label: 'Third-level emotion', stanza: 'Replace the named primary emotion with: an analogy (a concrete metaphor or memory), the alternative feelings the character cannot reach, a moral self-judgment, and a justification. The original emotion word must not appear. Target 120-180 words.' },
];

const GENRE_KEY = 'inkwell.genre';
const TONE_KEY = 'inkwell.tone';

export function getGenre(): GenreId {
	try { return (localStorage.getItem(GENRE_KEY) as GenreId) || 'unspecified'; } catch { return 'unspecified'; }
}
export function setGenre(g: GenreId): void {
	try { localStorage.setItem(GENRE_KEY, g); } catch { /* skip */ }
}
export function getTone(): string {
	try { return localStorage.getItem(TONE_KEY) || 'plain'; } catch { return 'plain'; }
}
export function setTone(t: string): void {
	try { localStorage.setItem(TONE_KEY, t); } catch { /* skip */ }
}

export function genreStanza(g: GenreId = getGenre()): string {
	return GENRES.find(x => x.id === g)?.systemStanza ?? '';
}
export function toneStanza(t: string = getTone()): string {
	return TONES.find(x => x.id === t)?.stanza ?? '';
}
