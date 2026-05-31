/*---------------------------------------------------------------------------------------------
 *  Inkwell — Story Argument.
 *
 *  Paraphrased structural-story planner inspired by Phillips & Huntley's
 *  Dramatica theory (1993–2001), Lisa Cron's Story Genius, John Truby's
 *  Anatomy of Story, and the Bells' Revision/Artful Edit work.
 *
 *  IP NOTE — see INKWELL-STATS-DRAMATICA-PLAN.md §0 for full detail. We do
 *  not reproduce the Dramatica element lattice, never use the trademarked
 *  name "Dramatica" in user-facing UI, and substitute generic terms for
 *  proprietary ones ("Foil" instead of Contagonist; "Reasoning style:
 *  Linear/Holistic" instead of "Mental Sex"). The data model and prompts
 *  are clean-room — written from concept, not transcribed.
 *
 *  Persisted in `<project>/inkwell.json` under the `storyArgument` key. The
 *  data is plain JSON the writer can edit by hand if they want.
 *--------------------------------------------------------------------------------------------*/

import type { StoryArgument, PerspectiveData } from '../state/projectTypes.js';

export type CharacterDynamic =
	| 'resolve' | 'growth' | 'approach' | 'reasoningStyle';
export type PlotDynamic =
	| 'driver' | 'limit' | 'outcome' | 'judgment';

export interface DynamicChoice {
	id: string;
	label: string;
	short: string;        // one-line tooltip
	long: string;         // expanded explanation
	example: string;      // a famous story that demonstrates this choice
}

export interface DynamicQuestion {
	key: CharacterDynamic | PlotDynamic;
	axis: 'character' | 'plot';
	label: string;
	prompt: string;
	choices: [DynamicChoice, DynamicChoice];
}

export const DYNAMIC_QUESTIONS: DynamicQuestion[] = [
	{
		key: 'resolve', axis: 'character',
		label: 'Resolve',
		prompt: 'Does your protagonist transform — or hold firm?',
		choices: [
			{
				id: 'change', label: 'Change',
				short: 'Protagonist transforms; their old way was wrong.',
				long: 'A Change protagonist must let go of a flawed belief or method to succeed. The story argues that the old way was insufficient and the new way is needed.',
				example: 'Scrooge in A Christmas Carol; Michael Corleone in The Godfather.',
			},
			{
				id: 'steadfast', label: 'Steadfast',
				short: 'Protagonist holds firm; the world changes around them.',
				long: 'A Steadfast protagonist resists pressure to change. The story argues that holding to their truth — even when costly — is what makes them succeed (or be vindicated).',
				example: 'Clarice in The Silence of the Lambs; Job in the Bible.',
			},
		],
	},
	{
		key: 'growth', axis: 'character',
		label: 'Growth',
		prompt: 'Does your protagonist need to start something — or stop something?',
		choices: [
			{
				id: 'start', label: 'Start',
				short: 'They need to start doing/being something they have been failing to.',
				long: 'A Start protagonist needs to add a missing quality — courage, compassion, action, vulnerability. The problem is what they have been omitting.',
				example: 'Scrooge needs to start being generous.',
			},
			{
				id: 'stop', label: 'Stop',
				short: 'They need to stop a harmful pattern they are caught in.',
				long: 'A Stop protagonist needs to drop a damaging quality — vengeance, denial, control, rage. The problem is what they have been doing.',
				example: 'Hamlet needs to stop deliberating; Michael needs to stop becoming his father.',
			},
		],
	},
	{
		key: 'approach', axis: 'character',
		label: 'Approach',
		prompt: 'When problems hit, does your protagonist act outward — or adapt inward?',
		choices: [
			{
				id: 'doer', label: 'Doer',
				short: 'Acts on the world to solve problems.',
				long: 'A Doer changes their environment first. Their reflex is to take physical or external action — argue, run, build, fight. Internal adaptation is a fallback.',
				example: 'Clarice Starling; Michael Corleone.',
			},
			{
				id: 'beer', label: 'Be-er',
				short: 'Adapts internally and works through others.',
				long: 'A Be-er changes themselves first. Their reflex is to reconsider, listen, persuade, endure. External action is a fallback.',
				example: 'Hamlet; Rick in Casablanca.',
			},
		],
	},
	{
		key: 'reasoningStyle', axis: 'character',
		label: 'Reasoning style',
		prompt: 'How does your protagonist solve problems?',
		choices: [
			{
				id: 'linear', label: 'Linear',
				short: 'Cause-and-effect; set a goal, list steps, march.',
				long: 'Linear reasoners pull things apart. They want What and How. They argue the issues, break a job into steps, and seek satisfaction in achieving the next milestone.',
				example: 'Jack Ryan in The Hunt for Red October.',
			},
			{
				id: 'holistic', label: 'Holistic',
				short: 'Balance, relationships, all at once.',
				long: 'Holistic reasoners hold things together. They want Why and When. They look for leverage points, set up conditions, and seek fulfillment in restored balance.',
				example: 'Clarice in The Silence of the Lambs.',
			},
		],
	},
	{
		key: 'driver', axis: 'plot',
		label: 'Driver',
		prompt: "What forces the story forward — actions, or decisions?",
		choices: [
			{
				id: 'action', label: 'Action drives',
				short: 'Events happen and characters must decide how to respond.',
				long: 'In Action-driven stories, the inciting event is something that happens to the protagonist. They are forced into decisions by the world.',
				example: 'Hamlet (the ghost\'s appearance); The Silence of the Lambs (Catherine is taken).',
			},
			{
				id: 'decision', label: 'Decision drives',
				short: 'Characters make choices and events follow.',
				long: 'In Decision-driven stories, the inciting event is a choice. The world responds to what the characters elect to do.',
				example: 'Casablanca (Rick\'s choice to help); The Godfather (Vito refuses the deal).',
			},
		],
	},
	{
		key: 'limit', axis: 'plot',
		label: 'Limit',
		prompt: 'What ends the story — running out of time, or running out of options?',
		choices: [
			{
				id: 'timelock', label: 'Time-lock',
				short: 'A deadline forces resolution.',
				long: 'A Time-lock story builds tension by dividing attention as the clock runs out. Many things go on at once, and time forces the climax.',
				example: 'High Noon; 48 Hrs; A Christmas Carol.',
			},
			{
				id: 'optionlock', label: 'Option-lock',
				short: 'Running out of viable options forces resolution.',
				long: 'An Option-lock story builds tension by closing alternatives. Each scene removes possibilities until only one path remains.',
				example: 'The Silence of the Lambs; The Verdict.',
			},
		],
	},
	{
		key: 'outcome', axis: 'plot',
		label: 'Outcome',
		prompt: 'Does the protagonist achieve the objective goal?',
		choices: [
			{
				id: 'success', label: 'Success',
				short: 'The goal is reached.',
				long: 'In a Success story, the objective stated at the start is achieved by the end. Whether the protagonist is satisfied is a separate question (Judgment).',
				example: 'The Silence of the Lambs; A Christmas Carol; The Godfather.',
			},
			{
				id: 'failure', label: 'Failure',
				short: 'The goal is not reached.',
				long: 'In a Failure story, the stated objective is not achieved. The protagonist may still grow — but the external thing they were chasing doesn\'t happen.',
				example: 'Hamlet; The Glass Menagerie; Rain Man.',
			},
		],
	},
	{
		key: 'judgment', axis: 'plot',
		label: 'Judgment',
		prompt: 'How does the protagonist feel at the end — at peace, or troubled?',
		choices: [
			{
				id: 'good', label: 'Good',
				short: 'The protagonist finds personal resolution.',
				long: 'A Good judgment means the protagonist resolves their personal angst, even if the external goal was lost. This is the "personal triumph" feel.',
				example: 'Rain Man; Being There; A Christmas Carol.',
			},
			{
				id: 'bad', label: 'Bad',
				short: 'The protagonist remains personally troubled.',
				long: 'A Bad judgment means the protagonist is still unhealed at the end, even if the external goal was achieved. This is the "personal tragedy" feel.',
				example: 'Hamlet; The Godfather; Chinatown.',
			},
		],
	},
];

export interface PlotPointSpec {
	key: keyof Pick<StoryArgument,
		'goal' | 'requirements' | 'consequences' | 'forewarnings' |
		'costs' | 'dividends' | 'prerequisites' | 'preconditions'>;
	label: string;
	prompt: string;
	example: string;
}

export const PLOT_POINTS: PlotPointSpec[] = [
	{ key: 'goal', label: 'Goal',
		prompt: 'What is everyone consciously chasing?',
		example: 'In Casablanca: escape with the letters of transit.' },
	{ key: 'requirements', label: 'Requirements',
		prompt: 'Which milestones must be met to reach the Goal?',
		example: 'Find the letters · get the visa · evade the Germans.' },
	{ key: 'consequences', label: 'Consequences',
		prompt: 'What happens if the Goal is not reached?',
		example: 'Ilsa and Laszlo are caught; the resistance loses its leader.' },
	{ key: 'forewarnings', label: 'Forewarnings',
		prompt: 'What signs warn that the Consequences are approaching?',
		example: 'Strasser arrives; the café is searched; the curfew tightens.' },
	{ key: 'costs', label: 'Costs',
		prompt: 'What does pursuing the Goal take from the characters?',
		example: 'Rick must lose Ilsa again; Laszlo must leave a friend behind.' },
	{ key: 'dividends', label: 'Dividends',
		prompt: 'What does the pursuit nevertheless give them, even before the end?',
		example: 'Rick rediscovers principle; Renault rediscovers conscience.' },
	{ key: 'prerequisites', label: 'Prerequisites',
		prompt: 'What preparatory steps must happen before the Requirements can be met?',
		example: 'Rick must trust Laszlo enough to listen.' },
	{ key: 'preconditions', label: 'Preconditions',
		prompt: 'What arbitrary blockers must be navigated (often unfair, imposed by others)?',
		example: 'Strasser will not authorize the visa under any normal circumstance.' },
];

export const PERSPECTIVES: Array<{
	key: keyof Pick<StoryArgument, 'overall' | 'mainCharacter' | 'influence' | 'relationship'>;
	label: string;
	pronoun: string;
	tagline: string;
}> = [
	{ key: 'overall', label: 'Overall', pronoun: 'they',
		tagline: 'What is happening to all the characters, objectively?' },
	{ key: 'mainCharacter', label: 'Main Character', pronoun: 'I',
		tagline: 'What is the protagonist\'s personal struggle?' },
	{ key: 'influence', label: 'Influence', pronoun: 'you',
		tagline: 'Which character forces the protagonist to confront their issue?' },
	{ key: 'relationship', label: 'Relationship', pronoun: 'we',
		tagline: 'How does the bond between protagonist and influence evolve?' },
];

export const PERSPECTIVE_FIELDS: Array<{ key: keyof PerspectiveData; label: string; prompt: string }> = [
	{ key: 'concern', label: 'Concern', prompt: 'The central worry of this perspective.' },
	{ key: 'problem', label: 'Problem', prompt: 'The core unresolved issue.' },
	{ key: 'issue', label: 'Issue', prompt: 'The thematic question being explored.' },
	{ key: 'symptom', label: 'Symptom', prompt: 'What\'s wrong as seen from inside.' },
	{ key: 'response', label: 'Response', prompt: 'How they try to fix the symptom.' },
];

/**
 * Build a structural stanza for AI prompts. Lists the dynamic choices the
 * author has made plus the plot story points, so every AI pass writes in
 * service of the structure rather than against it.
 */
export function storyArgumentStanza(arg: StoryArgument | undefined): string {
	if (!arg) { return ''; }
	const lines: string[] = ['STRUCTURAL FRAME (honor these choices):'];

	const dyn: Array<[string, string | undefined]> = [
		['Resolve', arg.resolve],
		['Growth', arg.growth],
		['Approach', arg.approach],
		['Reasoning', arg.reasoningStyle],
		['Driver', arg.driver],
		['Limit', arg.limit],
		['Outcome', arg.outcome],
		['Judgment', arg.judgment],
	];
	const setDyn = dyn.filter(([, v]) => !!v);
	if (setDyn.length) {
		lines.push('- Dynamics: ' + setDyn.map(([k, v]) => `${k}=${v}`).join(', '));
	}

	if (arg.goal) { lines.push(`- Goal: ${arg.goal}`); }
	if (arg.consequences) { lines.push(`- Consequences if failed: ${arg.consequences}`); }
	if (arg.requirements) { lines.push(`- Requirements: ${arg.requirements}`); }
	if (arg.forewarnings) { lines.push(`- Forewarnings: ${arg.forewarnings}`); }
	if (arg.costs) { lines.push(`- Costs: ${arg.costs}`); }
	if (arg.dividends) { lines.push(`- Dividends: ${arg.dividends}`); }

	if (arg.mainCharacter?.problem) {
		lines.push(`- MC core problem: ${arg.mainCharacter.problem}`);
	}
	if (arg.influence?.problem) {
		lines.push(`- Influence core problem: ${arg.influence.problem}`);
	}
	if (arg.relationship?.issue) {
		lines.push(`- Relationship issue: ${arg.relationship.issue}`);
	}

	if (lines.length === 1) { return ''; }
	return lines.join('\n');
}

/**
 * Tone preview from Outcome × Judgment combination.
 */
export function tonePreview(outcome?: StoryArgument['outcome'], judgment?: StoryArgument['judgment']): string {
	if (!outcome || !judgment) { return ''; }
	if (outcome === 'success' && judgment === 'good') {
		return 'Uplifting — the goal is reached and the protagonist is at peace. Most commercial fiction lives here.';
	}
	if (outcome === 'success' && judgment === 'bad') {
		return 'Personal tragedy — they won the prize but lost themselves. Be careful what you wish for.';
	}
	if (outcome === 'failure' && judgment === 'good') {
		return 'Personal triumph — they lost the war but found themselves. Often the most moving shape.';
	}
	return 'Full tragedy — the goal slips away and the protagonist is left troubled. Hamlet country.';
}

/**
 * Quick-start wizard infers reasonable defaults for unset dynamics from the
 * five primary answers. Only fills in what isn't already set.
 */
export function inferDefaults(answers: Partial<StoryArgument>): Partial<StoryArgument> {
	const out: Partial<StoryArgument> = { ...answers };
	// If they have a Change Resolve, default Approach to Doer (active transformation)
	if (out.resolve === 'change' && !out.approach) { out.approach = 'doer'; }
	if (out.resolve === 'steadfast' && !out.approach) { out.approach = 'beer'; }
	// Growth defaults: Start for hopeful tones (Success+Good); Stop for darker tones
	if (!out.growth) {
		out.growth = (out.outcome === 'success' && out.judgment === 'good') ? 'start' : 'stop';
	}
	// Reasoning style: default Linear (more common)
	if (!out.reasoningStyle) { out.reasoningStyle = 'linear'; }
	return out;
}

export const CHARACTER_FUNCTIONS: Array<{ id: 'protagonist' | 'antagonist' | 'reason' | 'emotion' | 'sidekick' | 'skeptic' | 'guardian' | 'foil'; label: string; description: string }> = [
	{ id: 'protagonist', label: 'Protagonist', description: 'Pursues the objective Goal.' },
	{ id: 'antagonist', label: 'Antagonist', description: 'Opposes the Goal.' },
	{ id: 'reason', label: 'Reason', description: 'Argues from logic. Cool head.' },
	{ id: 'emotion', label: 'Emotion', description: 'Argues from feeling. Hot heart.' },
	{ id: 'sidekick', label: 'Sidekick', description: 'Loyal supporter; never doubts the cause.' },
	{ id: 'skeptic', label: 'Skeptic', description: 'Doubts and questions; the voice of "but wait."' },
	{ id: 'guardian', label: 'Guardian', description: 'Protects, teaches, conscience figure.' },
	{ id: 'foil', label: 'Foil', description: 'Undermines without being the Antagonist — saboteur from within.' },
];
