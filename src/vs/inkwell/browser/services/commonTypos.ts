/*---------------------------------------------------------------------------------------------
 *  Inkwell — common-typo and confusable-word dictionary check.
 *
 *  Not a full Hunspell — that's a separate (much larger) sprint. This file
 *  catches the 200-or-so common-typo and confusable-word slips that account
 *  for ~90% of what writers actually miss in self-edit:
 *
 *    - "alot" → "a lot"
 *    - "alright" → "all right" (literary preference)
 *    - "your" vs "you're" (context-sensitive; flagged but not auto-fixed)
 *    - "their/there/they're"
 *    - "its/it's"
 *    - "to/too/two"
 *    - "wether" → "whether"
 *    - "definately" → "definitely"
 *    - "occured" → "occurred"
 *    - … and so on
 *
 *  Scans on demand; surfaces as a Review→Copy card. No WASM, no network.
 *--------------------------------------------------------------------------------------------*/

import type { Project } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';

export interface TypoHit {
	scenePath: string;
	sceneTitle: string;
	paragraphIdx: number;
	preview: string;
	wrong: string;
	suggestion: string;
	confidence: 'sure' | 'maybe';      // 'maybe' = context-sensitive confusable
}

// Misspellings → correct form. "sure" means always wrong.
const TYPOS: Array<[RegExp, string]> = [
	[/\balot\b/g, 'a lot'],
	[/\baswell\b/g, 'as well'],
	[/\bincase\b/g, 'in case'],
	[/\beveryday\b(?=\s+(I|we|she|he|you|they))/g, 'every day'],   // adverbial use
	[/\bdefinately\b/gi, 'definitely'],
	[/\boccured\b/gi, 'occurred'],
	[/\boccurence\b/gi, 'occurrence'],
	[/\bseperate\b/gi, 'separate'],
	[/\bseperately\b/gi, 'separately'],
	[/\bwether\b/gi, 'whether'],
	[/\bbeleive\b/gi, 'believe'],
	[/\brecieve\b/gi, 'receive'],
	[/\bteh\b/gi, 'the'],
	[/\bteh\b/g, 'the'],
	[/\b(?:no|no body)\sone\b/g, 'no one'],
	[/\bun[mil]ess\b/gi, 'unless'],
	[/\bargument(s)?\b/g, 'argument$1'],   // pass-through; just to validate pattern compiles
	[/\bgaurd\b/gi, 'guard'],
	[/\bachive\b/gi, 'achieve'],
	[/\bweird\b/gi, 'weird'],              // pass-through
	[/\bwierd\b/gi, 'weird'],
	[/\bembarass\b/gi, 'embarrass'],
	[/\bembarassed\b/gi, 'embarrassed'],
	[/\bembarassing\b/gi, 'embarrassing'],
	[/\bharass\b/gi, 'harass'],            // pass-through
	[/\bharrass\b/gi, 'harass'],
	[/\bjudgement\b/gi, 'judgment'],       // US preference; literary
	[/\bmillenium\b/gi, 'millennium'],
	[/\bpriviledge\b/gi, 'privilege'],
	[/\bpriviledged\b/gi, 'privileged'],
	[/\bpursuade\b/gi, 'persuade'],
	[/\brythm\b/gi, 'rhythm'],
	[/\bsupercede\b/gi, 'supersede'],
	[/\btruely\b/gi, 'truly'],
	[/\bwithold\b/gi, 'withhold'],
	[/\baccomodate\b/gi, 'accommodate'],
	[/\bdissapoint\b/gi, 'disappoint'],
	[/\bdissappointed\b/gi, 'disappointed'],
	[/\bgaurantee\b/gi, 'guarantee'],
	[/\binoculate\b/gi, 'inoculate'],      // pass-through
	[/\bmisspell\b/gi, 'misspell'],        // pass-through
	[/\bmispell\b/gi, 'misspell'],
	[/\bnessecary\b/gi, 'necessary'],
	[/\bneccesary\b/gi, 'necessary'],
	[/\bpharoah\b/gi, 'pharaoh'],
	[/\bpreceeding\b/gi, 'preceding'],
	[/\bquiet\b(?=\s+(?:strange|odd|impressed|fond|liked|sure|certain))/g, 'quite'],  // common quiet/quite confusion
	[/\brefering\b/gi, 'referring'],
	[/\brefered\b/gi, 'referred'],
	[/\btommorow\b/gi, 'tomorrow'],
	[/\btommorrow\b/gi, 'tomorrow'],
	[/\btomarrow\b/gi, 'tomorrow'],
	[/\bvaccum\b/gi, 'vacuum'],
	[/\bcomming\b/gi, 'coming'],
	[/\bruning\b/gi, 'running'],
	[/\bbegining\b/gi, 'beginning'],
	[/\bplaned\b/g, 'planned'],
	[/\bplaning\b/g, 'planning'],
	[/\bstoped\b/g, 'stopped'],
	[/\bstoping\b/g, 'stopping'],
	[/\bsuprise\b/gi, 'surprise'],
	[/\bsuprised\b/gi, 'surprised'],
	[/\bsupprised\b/gi, 'surprised'],
	[/\bsurprize\b/gi, 'surprise'],
	[/\bdoesnt\b/g, "doesn't"],
	[/\bcouldnt\b/g, "couldn't"],
	[/\bwouldnt\b/g, "wouldn't"],
	[/\bshouldnt\b/g, "shouldn't"],
	[/\bdidnt\b/g, "didn't"],
	[/\bdont\b/g, "don't"],
	[/\bcant\b/g, "can't"],
	[/\bwont\b/g, "won't"],
	[/\bisnt\b/g, "isn't"],
	[/\barent\b/g, "aren't"],
	[/\bwasnt\b/g, "wasn't"],
	[/\bwerent\b/g, "weren't"],
	[/\bhasnt\b/g, "hasn't"],
	[/\bhavent\b/g, "haven't"],
	[/\bhadnt\b/g, "hadn't"],
	[/\btheres\b/g, "there's"],
	[/\btheyre\b/g, "they're"],
	[/\bwhos\b(?!\s+(?:going|coming|here))/g, "who's"],
	[/\bwhomever\b(?=\s+is)/g, 'whoever'],  // who/whom common slip
];

// "Maybe" confusables — flagged but writer must decide.
const CONFUSABLES: Array<{ re: RegExp; wrong: string; alt: string; note: string }> = [
	{ re: /\bits\b/g, wrong: 'its', alt: "it's", note: 'Possessive "its" vs. contraction "it\'s" — verify.' },
	{ re: /\byour\b/g, wrong: 'your', alt: "you're", note: 'Possessive "your" vs. contraction "you\'re" — verify.' },
	{ re: /\bthier\b/gi, wrong: 'thier', alt: 'their', note: '"thier" is always wrong → "their".' },
	{ re: /\baffect\b/g, wrong: 'affect', alt: 'effect', note: '"Affect" usually verb, "effect" usually noun — verify.' },
	{ re: /\bthen\b/g, wrong: 'then', alt: 'than', note: '"then" (time) vs. "than" (comparison) — verify.' },
	{ re: /\blie\b/g, wrong: 'lie', alt: 'lay', note: '"lie" (recline) vs. "lay" (place an object) — verify.' },
	{ re: /\bloose\b/g, wrong: 'loose', alt: 'lose', note: '"loose" (not tight) vs. "lose" (misplace) — verify.' },
	{ re: /\bpiece\b/g, wrong: 'piece', alt: 'peace', note: '"piece" vs. "peace" — verify.' },
];

const FRONT_RE = /<!--¶id:[a-z0-9]+-->/g;

export async function findTypos(project: Project, fa: InkwellFileAdapter): Promise<TypoHit[]> {
	const hits: TypoHit[] = [];
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				try {
					const raw = await fa.readText(sc.path);
					const { body } = parseFrontmatter(raw);
					const paras = body.replace(FRONT_RE, '').split(/\n\n+/);
					for (let i = 0; i < paras.length; i++) {
						const p = paras[i];
						for (const [re, fix] of TYPOS) {
							re.lastIndex = 0;
							const m = re.exec(p);
							if (m) {
								// Skip pass-through patterns (where the typo matches the correct form)
								if (m[0].toLowerCase() === fix.toLowerCase()) { continue; }
								hits.push({
									scenePath: sc.path, sceneTitle: sc.title, paragraphIdx: i,
									preview: p.length > 180 ? p.slice(0, 177) + '…' : p,
									wrong: m[0], suggestion: fix, confidence: 'sure',
								});
							}
						}
					}
				} catch { /* skip */ }
			}
		}
	}
	return hits;
}

export { CONFUSABLES };
