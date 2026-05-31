/*---------------------------------------------------------------------------------------------
 *  Inkwell — Emotion Thesaurus seed (CC0 starter set).
 *
 *  Inkwell does not ship Ackerman & Puglisi's *The Emotion Thesaurus* — that
 *  remains their valuable work, which writers should buy and read. This module
 *  is a tiny common-knowledge starter (12 primary emotions × physical /
 *  internal / thought / suppression cues), drawn from widely-attested body-
 *  language and acting references.
 *
 *  Users extend this in `<project>/codex/emotions/*.md` with their own cues
 *  per character — the loader merges those entries with this seed.
 *--------------------------------------------------------------------------------------------*/

export interface EmotionEntry {
	id: string;
	label: string;
	physical: string[];
	internal: string[];
	thought: string[];
	suppression: string[];
	escalates_to?: string[];
}

export const EMOTIONS: EmotionEntry[] = [
	{
		id: 'anger', label: 'Anger',
		physical: ['clenched jaw', 'narrowed eyes', 'flaring nostrils', 'tight fists', 'rigid posture', 'stepping into another\'s space'],
		internal: ['heat rising in the chest', 'pulse pounding in the ears', 'shallow rapid breaths'],
		thought: ['replaying the offence', 'rehearsing what to say', 'wanting to break something'],
		suppression: ['forced calm voice', 'tight smile', 'leaving the room'],
		escalates_to: ['rage', 'contempt'],
	},
	{
		id: 'fear', label: 'Fear',
		physical: ['wide eyes', 'frozen posture', 'raised shoulders', 'pale skin', 'trembling hands'],
		internal: ['cold sweat', 'weak knees', 'stomach drop', 'dry mouth'],
		thought: ['scanning for exits', 'imagining the worst outcome', 'wanting to be elsewhere'],
		suppression: ['false bravado', 'joking', 'controlled breathing'],
		escalates_to: ['terror', 'panic'],
	},
	{
		id: 'sadness', label: 'Sadness',
		physical: ['downturned mouth', 'slumped shoulders', 'slower movements', 'wet eyes', 'quieter voice'],
		internal: ['heaviness in the chest', 'tightness in the throat', 'fatigue'],
		thought: ['replaying what was lost', 'withdrawing inward', 'loss of interest in surroundings'],
		suppression: ['forced smile', 'changing the subject', 'swallowing repeatedly'],
		escalates_to: ['grief', 'despair'],
	},
	{
		id: 'joy', label: 'Joy',
		physical: ['smile reaching the eyes', 'open posture', 'quick light movements', 'raised voice'],
		internal: ['warmth in the chest', 'lightness in the limbs', 'energy'],
		thought: ['wanting to share', 'noticing small beauties', 'patience for inconveniences'],
		suppression: ['pressing the lips together', 'looking down'],
		escalates_to: ['elation'],
	},
	{
		id: 'disgust', label: 'Disgust',
		physical: ['wrinkled nose', 'curled upper lip', 'head turning away', 'leaning back'],
		internal: ['nausea', 'tightening throat'],
		thought: ['wanting to escape the source', 'judging the source as unclean or wrong'],
		suppression: ['polite nod', 'controlled facial expression'],
		escalates_to: ['revulsion', 'contempt'],
	},
	{
		id: 'surprise', label: 'Surprise',
		physical: ['raised eyebrows', 'open mouth', 'sudden stillness', 'quick intake of breath'],
		internal: ['frozen heartbeat', 'a hollow moment'],
		thought: ['re-checking what was just perceived', 'searching for explanation'],
		suppression: ['composing the face quickly'],
		escalates_to: ['shock', 'awe'],
	},
	{
		id: 'shame', label: 'Shame',
		physical: ['averted eyes', 'flushed cheeks', 'collapsed posture', 'covering the face'],
		internal: ['burning in the chest', 'a desire to disappear'],
		thought: ['replaying what others saw', 'imagining their judgement', 'wanting to hide'],
		suppression: ['changing the subject', 'over-explaining', 'forced laughter'],
		escalates_to: ['humiliation', 'self-loathing'],
	},
	{
		id: 'love', label: 'Love',
		physical: ['softening of the eyes', 'leaning toward', 'unconscious touch', 'mirrored gestures'],
		internal: ['warmth spreading through the chest', 'time slowing'],
		thought: ['noticing small details about the other', 'wanting to protect them'],
		suppression: ['looking away', 'changing the subject when their name comes up'],
		escalates_to: ['devotion', 'longing'],
	},
	{
		id: 'jealousy', label: 'Jealousy',
		physical: ['tight smile', 'crossed arms', 'distance', 'biting the inside of the cheek'],
		internal: ['a knot in the stomach', 'heat at the back of the neck'],
		thought: ['comparing oneself unfavorably', 'imagining what they have', 'rehearsing complaints'],
		suppression: ['effusive compliments', 'over-bright voice'],
		escalates_to: ['resentment', 'envy'],
	},
	{
		id: 'grief', label: 'Grief',
		physical: ['vacant eyes', 'slowed gait', 'hand to the throat', 'staring at a fixed point'],
		internal: ['hollow chest', 'weight at the back of the head'],
		thought: ['replaying the last moments', 'forgetting the loss for a beat then remembering'],
		suppression: ['busying oneself', 'declining to speak the name'],
		escalates_to: ['despair'],
	},
	{
		id: 'relief', label: 'Relief',
		physical: ['exhaled breath', 'sagging shoulders', 'sudden smile', 'hand to the chest'],
		internal: ['warmth returning to the limbs', 'a release of tension'],
		thought: ['playing back the avoided outcome', 'gratitude for the small reprieve'],
		suppression: ['composed expression', 'measured response'],
	},
	{
		id: 'curiosity', label: 'Curiosity',
		physical: ['tilted head', 'leaning forward', 'attentive stillness', 'parted lips'],
		internal: ['quickening of focus', 'pleasant alertness'],
		thought: ['turning the question over', 'wanting to ask more', 'connecting to something prior'],
		suppression: ['feigned disinterest', 'measured pace of questioning'],
		escalates_to: ['fascination', 'obsession'],
	},
];

export function findEmotion(query: string): EmotionEntry | undefined {
	const q = query.toLowerCase();
	return EMOTIONS.find(e => e.id === q || e.label.toLowerCase() === q);
}

/**
 * Heuristic: scan a passage and rank emotions by how many cue-words appear.
 * Useful for "this paragraph is reading as Fear / Anger" diagnostics later.
 */
export function detectEmotion(text: string): Array<{ id: string; label: string; hits: number }> {
	const lower = text.toLowerCase();
	const results: Array<{ id: string; label: string; hits: number }> = [];
	for (const e of EMOTIONS) {
		let hits = 0;
		for (const cue of [...e.physical, ...e.internal, ...e.thought]) {
			if (lower.includes(cue.toLowerCase())) { hits++; }
		}
		if (hits > 0) { results.push({ id: e.id, label: e.label, hits }); }
	}
	return results.sort((a, b) => b.hits - a.hits);
}
