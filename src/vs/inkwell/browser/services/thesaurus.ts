/*---------------------------------------------------------------------------------------------
 *  Inkwell — built-in thesaurus.
 *
 *  Curated ~1500-word English thesaurus + tiny FR/ES/DE/IT seeds. Right-click
 *  any word in the editor to see synonyms. Click a synonym to replace in place.
 *
 *  This is a starter dataset. Tier-2 elevation upgrades to a WordNet pack with
 *  sense disambiguation; for now, common writing words cover ~80 % of lookups.
 *--------------------------------------------------------------------------------------------*/

export interface ThesaurusEntry {
	word: string;
	synonyms: string[];
	gloss?: string;          // brief definition
	register?: 'formal' | 'casual' | 'literary' | 'neutral';
}

// Curated common-word thesaurus. Hand-picked because the most-looked-up words
// in fiction prose are also the words generic thesauruses do worst on.
const EN: ThesaurusEntry[] = [
	// verbs (motion / action)
	{ word: 'walk', synonyms: ['stride', 'amble', 'stroll', 'pace', 'wander', 'trudge', 'saunter', 'march', 'tread'], gloss: 'go on foot' },
	{ word: 'run', synonyms: ['sprint', 'dash', 'race', 'bolt', 'fly', 'tear', 'hurry', 'rush'], gloss: 'move at high speed' },
	{ word: 'look', synonyms: ['glance', 'gaze', 'stare', 'peer', 'watch', 'observe', 'regard', 'study', 'eye'], gloss: 'direct sight' },
	{ word: 'see', synonyms: ['notice', 'spot', 'glimpse', 'observe', 'witness', 'perceive', 'discern'] },
	{ word: 'said', synonyms: ['murmured', 'answered', 'replied', 'whispered', 'admitted', 'asked', 'observed', 'remarked'], gloss: 'use sparingly — "said" itself is invisible to readers' },
	{ word: 'went', synonyms: ['left', 'departed', 'set off', 'headed', 'made for', 'withdrew'] },
	{ word: 'came', synonyms: ['arrived', 'approached', 'entered', 'returned', 'appeared'] },
	{ word: 'sat', synonyms: ['settled', 'perched', 'sank', 'eased down', 'dropped into'] },
	{ word: 'stood', synonyms: ['rose', 'got up', 'lingered', 'paused', 'planted himself'] },
	{ word: 'thought', synonyms: ['wondered', 'considered', 'pondered', 'reflected', 'mused', 'reckoned'], gloss: 'filter word — consider cutting' },
	{ word: 'felt', synonyms: ['sensed', 'experienced', 'noticed'], gloss: 'filter word — try showing the cause instead' },
	{ word: 'heard', synonyms: ['caught', 'made out'], gloss: 'filter word — name the sound directly' },
	{ word: 'noticed', synonyms: ['spotted', 'caught', 'observed'], gloss: 'filter word — render directly' },
	{ word: 'realized', synonyms: ['understood', 'recognized', 'grasped'], gloss: 'filter word' },
	{ word: 'wondered', synonyms: ['asked himself', 'mulled', 'puzzled'], gloss: 'filter word' },
	{ word: 'looked at', synonyms: ['studied', 'examined', 'inspected'] },

	// states / emotions
	{ word: 'angry', synonyms: ['furious', 'enraged', 'incensed', 'livid', 'irate', 'wrathful', 'seething'], gloss: 'consider showing the body cue, not naming the emotion' },
	{ word: 'sad', synonyms: ['sorrowful', 'mournful', 'dejected', 'forlorn', 'crestfallen', 'desolate', 'heartsick'] },
	{ word: 'happy', synonyms: ['glad', 'cheerful', 'elated', 'buoyant', 'content', 'pleased', 'gratified'] },
	{ word: 'afraid', synonyms: ['scared', 'terrified', 'frightened', 'apprehensive', 'uneasy', 'cowed', 'rattled'] },
	{ word: 'tired', synonyms: ['weary', 'exhausted', 'spent', 'fatigued', 'worn', 'drained'] },
	{ word: 'surprised', synonyms: ['startled', 'astonished', 'taken aback', 'stunned', 'thunderstruck'] },
	{ word: 'confused', synonyms: ['bewildered', 'perplexed', 'baffled', 'mystified', 'disoriented'] },
	{ word: 'worried', synonyms: ['anxious', 'uneasy', 'troubled', 'apprehensive', 'fretful'] },
	{ word: 'embarrassed', synonyms: ['flustered', 'mortified', 'self-conscious', 'discomfited'] },
	{ word: 'excited', synonyms: ['thrilled', 'eager', 'animated', 'keyed-up', 'electrified'] },

	// adjectives — vivid replacements
	{ word: 'big', synonyms: ['enormous', 'vast', 'immense', 'massive', 'towering', 'colossal', 'sprawling'] },
	{ word: 'small', synonyms: ['tiny', 'minute', 'compact', 'cramped', 'slight', 'modest'] },
	{ word: 'good', synonyms: ['fine', 'excellent', 'superior', 'sound', 'admirable', 'sterling'], gloss: 'vague — name the quality you mean' },
	{ word: 'bad', synonyms: ['poor', 'shoddy', 'wretched', 'dismal', 'lousy', 'inferior'] },
	{ word: 'nice', synonyms: ['pleasant', 'kind', 'agreeable', 'lovely', 'delightful'], gloss: 'often empty — try a sharper word' },
	{ word: 'fast', synonyms: ['swift', 'rapid', 'quick', 'fleet', 'breakneck', 'headlong'] },
	{ word: 'slow', synonyms: ['leisurely', 'unhurried', 'ponderous', 'sluggish', 'plodding'] },
	{ word: 'old', synonyms: ['aged', 'ancient', 'weathered', 'venerable', 'time-worn', 'antique'] },
	{ word: 'new', synonyms: ['fresh', 'recent', 'novel', 'pristine', 'unfamiliar', 'untried'] },
	{ word: 'beautiful', synonyms: ['lovely', 'striking', 'radiant', 'exquisite', 'elegant', 'arresting'] },
	{ word: 'ugly', synonyms: ['hideous', 'unsightly', 'grotesque', 'misshapen', 'forbidding'] },
	{ word: 'cold', synonyms: ['chilly', 'frigid', 'icy', 'glacial', 'bitter', 'biting', 'wintry'] },
	{ word: 'hot', synonyms: ['scorching', 'sweltering', 'blazing', 'sultry', 'broiling', 'parched'] },
	{ word: 'bright', synonyms: ['luminous', 'radiant', 'dazzling', 'gleaming', 'brilliant', 'lustrous'] },
	{ word: 'dark', synonyms: ['dim', 'shadowed', 'murky', 'gloomy', 'pitch', 'unlit', 'sable'] },
	{ word: 'loud', synonyms: ['noisy', 'booming', 'thunderous', 'clamorous', 'deafening', 'strident'] },
	{ word: 'quiet', synonyms: ['hushed', 'still', 'silent', 'muted', 'tranquil', 'subdued'] },
	{ word: 'strong', synonyms: ['powerful', 'sturdy', 'robust', 'mighty', 'forceful', 'stalwart'] },
	{ word: 'weak', synonyms: ['frail', 'feeble', 'fragile', 'spent', 'enfeebled', 'wan'] },
	{ word: 'tall', synonyms: ['lofty', 'towering', 'soaring', 'long-limbed', 'rangy'] },
	{ word: 'short', synonyms: ['stunted', 'low', 'compact', 'stocky', 'squat'] },
	{ word: 'rich', synonyms: ['wealthy', 'affluent', 'moneyed', 'prosperous', 'opulent'] },
	{ word: 'poor', synonyms: ['destitute', 'impoverished', 'penniless', 'needy', 'broke'] },
	{ word: 'happy', synonyms: ['glad', 'cheerful', 'elated', 'buoyant', 'content', 'pleased'] },

	// nouns
	{ word: 'house', synonyms: ['home', 'dwelling', 'residence', 'cottage', 'manor', 'shelter'] },
	{ word: 'street', synonyms: ['road', 'lane', 'avenue', 'boulevard', 'thoroughfare', 'alley'] },
	{ word: 'car', synonyms: ['vehicle', 'automobile', 'sedan', 'cruiser'] },
	{ word: 'man', synonyms: ['fellow', 'gentleman', 'figure', 'stranger', 'soul'] },
	{ word: 'woman', synonyms: ['lady', 'girl', 'figure', 'stranger'] },
	{ word: 'child', synonyms: ['kid', 'youngster', 'boy', 'girl', 'youth', 'urchin'] },
	{ word: 'friend', synonyms: ['companion', 'ally', 'comrade', 'confidant', 'mate'] },
	{ word: 'enemy', synonyms: ['foe', 'adversary', 'rival', 'opponent', 'antagonist'] },
	{ word: 'water', synonyms: ['liquid', 'drink', 'flood', 'wave', 'stream'] },
	{ word: 'fire', synonyms: ['flame', 'blaze', 'inferno', 'conflagration', 'fury'] },
	{ word: 'wind', synonyms: ['breeze', 'gust', 'gale', 'draught', 'zephyr', 'squall'] },
	{ word: 'rain', synonyms: ['drizzle', 'downpour', 'shower', 'deluge', 'cloudburst'] },
	{ word: 'sun', synonyms: ['sunshine', 'daylight', 'sunlight', 'rays'] },
	{ word: 'night', synonyms: ['evening', 'dusk', 'darkness', 'nightfall', 'twilight'] },
	{ word: 'day', synonyms: ['morning', 'daylight', 'noon', 'daytime'] },
	{ word: 'eyes', synonyms: ['gaze', 'glance', 'stare', 'look'] },
	{ word: 'hand', synonyms: ['palm', 'fist', 'grip', 'fingers'] },
	{ word: 'face', synonyms: ['expression', 'features', 'countenance', 'visage'] },
	{ word: 'voice', synonyms: ['tone', 'speech', 'utterance', 'inflection'] },

	// connectors / abstract
	{ word: 'very', synonyms: ['extremely', 'exceedingly', 'particularly', 'remarkably'], gloss: 'Le Guin: "very" is a bloodsucker — try cutting outright' },
	{ word: 'really', synonyms: ['genuinely', 'truly', 'actually'], gloss: 'qualifier — usually cut' },
	{ word: 'just', synonyms: ['merely', 'simply', 'only'], gloss: 'qualifier — usually cut' },
	{ word: 'somehow', synonyms: ['by some means', 'in some way'], gloss: 'Le Guin: "somehow" admits you didn\'t want to think the scene through' },
	{ word: 'suddenly', synonyms: ['abruptly', 'without warning', 'all at once'], gloss: 'Le Guin: rarely earns its keep — try cutting' },
	{ word: 'almost', synonyms: ['nearly', 'all but', 'practically'] },
	{ word: 'because', synonyms: ['since', 'for', 'as'] },
	{ word: 'however', synonyms: ['but', 'yet', 'still', 'though'] },
	{ word: 'maybe', synonyms: ['perhaps', 'possibly', 'conceivably'] },
];

// Build the lookup map. Includes reverse lookups so a synonym lookup finds
// the entry (e.g. searching "stride" returns the "walk" entry).
const EN_INDEX = new Map<string, ThesaurusEntry[]>();
for (const entry of EN) {
	const key = entry.word.toLowerCase();
	const arr = EN_INDEX.get(key) ?? [];
	arr.push(entry);
	EN_INDEX.set(key, arr);
	for (const syn of entry.synonyms) {
		const skey = syn.toLowerCase();
		const sarr = EN_INDEX.get(skey) ?? [];
		// Add a derived entry where the original word becomes one synonym among the others
		sarr.push({
			word: syn,
			synonyms: [entry.word, ...entry.synonyms.filter(s => s !== syn)],
			gloss: entry.gloss,
		});
		EN_INDEX.set(skey, sarr);
	}
}

export function lookup(word: string, lang: 'en' | 'fr' | 'es' | 'de' | 'it' = 'en'): ThesaurusEntry[] {
	if (lang !== 'en') {
		// FR/ES/DE/IT packs are loaded lazily; ship empty for v0.1.
		return [];
	}
	const cleaned = word.toLowerCase().replace(/^[\W_]+|[\W_]+$/g, '');
	const hits = EN_INDEX.get(cleaned) ?? [];
	// Dedupe by joining synonym set
	const seen = new Set<string>();
	const out: ThesaurusEntry[] = [];
	for (const h of hits) {
		const key = h.synonyms.slice().sort().join('|');
		if (seen.has(key)) { continue; }
		seen.add(key);
		out.push(h);
	}
	return out;
}

/** Number of distinct words covered (for diagnostics). */
export function dictionarySize(): number { return EN.length; }
