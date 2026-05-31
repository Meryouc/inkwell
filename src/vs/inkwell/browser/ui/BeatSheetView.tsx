/*---------------------------------------------------------------------------------------------
 *  Inkwell — beat sheet editor (M14).
 *
 *  Templates: Save the Cat, Truby 22, Weiland 9, JSB Bell LOCK, Heroine's Journey.
 *  Each beat: percent-position, title, scene reference.
 *  Persisted to outline/beats.md as frontmatter.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProject, useProjectContext } from '../state/ProjectContext.js';

export type Beat = { id: string; title: string; pct: number; description: string; sceneRef?: string };

const TEMPLATES: Record<string, Beat[]> = {
	'save-the-cat': [
		{ id: 'opening-image', title: 'Opening Image', pct: 1, description: 'A snapshot of the protagonist before the journey.' },
		{ id: 'theme-stated', title: 'Theme Stated', pct: 5, description: 'Theme spoken aloud, usually by a side character.' },
		{ id: 'setup', title: 'Setup', pct: 10, description: 'World of the protagonist, what needs to change.' },
		{ id: 'catalyst', title: 'Catalyst', pct: 12, description: 'The inciting incident.' },
		{ id: 'debate', title: 'Debate', pct: 20, description: 'Reluctance; should they go?' },
		{ id: 'break-into-2', title: 'Break Into Two', pct: 25, description: 'Crossing into the new world.' },
		{ id: 'b-story', title: 'B Story', pct: 30, description: 'Often the love story / mentor.' },
		{ id: 'fun-games', title: 'Fun and Games', pct: 35, description: 'Promise of the premise.' },
		{ id: 'midpoint', title: 'Midpoint', pct: 50, description: 'False victory or false defeat.' },
		{ id: 'bad-guys-close', title: 'Bad Guys Close In', pct: 62, description: 'External and internal pressure mounts.' },
		{ id: 'all-is-lost', title: 'All Is Lost', pct: 75, description: 'The whiff of death.' },
		{ id: 'dark-night', title: 'Dark Night of the Soul', pct: 80, description: 'The protagonist sits with the loss.' },
		{ id: 'break-into-3', title: 'Break Into Three', pct: 85, description: 'A new plan emerges.' },
		{ id: 'finale', title: 'Finale', pct: 95, description: 'The new self storms the castle.' },
		{ id: 'final-image', title: 'Final Image', pct: 100, description: 'Mirror of the opening; proof of change.' },
	],
	'truby-22': [
		{ id: 'self-revelation', title: 'Self-Revelation, Need, Desire', pct: 2, description: 'The hero\'s weakness, need, and conscious desire.' },
		{ id: 'ghost-and-story-world', title: 'Ghost & Story World', pct: 6, description: 'Past trauma; world that mirrors the hero.' },
		{ id: 'weakness-need', title: 'Weakness & Need', pct: 10, description: 'What the hero must overcome.' },
		{ id: 'inciting-event', title: 'Inciting Event', pct: 14, description: 'Event that begins the story.' },
		{ id: 'desire', title: 'Desire', pct: 18, description: 'Specific goal.' },
		{ id: 'ally-allies', title: 'Ally / Allies', pct: 22, description: 'Mentor and helpers appear.' },
		{ id: 'opponent', title: 'Opponent', pct: 28, description: 'A worthy antagonist.' },
		{ id: 'fake-ally-opp', title: 'Fake-Ally Opponent', pct: 32, description: 'Pretends to help; opposes.' },
		{ id: 'first-revelation', title: 'First Revelation & Decision', pct: 38, description: 'New information, changed approach.' },
		{ id: 'plan', title: 'Plan', pct: 42, description: 'Strategy to defeat the opponent.' },
		{ id: 'opponents-plan', title: 'Opponent\'s Plan', pct: 48, description: 'They have a counter-strategy.' },
		{ id: 'drive', title: 'Drive', pct: 55, description: 'Hero takes action.' },
		{ id: 'attack-by-ally', title: 'Attack by Ally', pct: 60, description: 'Ally challenges the hero.' },
		{ id: 'apparent-defeat', title: 'Apparent Defeat', pct: 65, description: 'The hero loses.' },
		{ id: 'second-revelation', title: 'Second Revelation & Decision', pct: 72, description: 'New insight; new plan.' },
		{ id: 'audience-revelation', title: 'Audience Revelation', pct: 76, description: 'The audience learns something the hero doesn\'t.' },
		{ id: 'third-revelation', title: 'Third Revelation & Decision', pct: 82, description: 'Final piece of the puzzle.' },
		{ id: 'gate-gauntlet', title: 'Gate, Gauntlet, Visit to Death', pct: 86, description: 'Confronting death.' },
		{ id: 'battle', title: 'Battle', pct: 90, description: 'Climactic confrontation.' },
		{ id: 'self-revelation-truby', title: 'Self-Revelation', pct: 94, description: 'The hero discovers the truth.' },
		{ id: 'moral-decision', title: 'Moral Decision', pct: 96, description: 'Choice that proves the change.' },
		{ id: 'new-equilibrium', title: 'New Equilibrium', pct: 100, description: 'Higher level of life.' },
	],
	'weiland-9': [
		{ id: 'hook', title: 'Hook', pct: 1, description: 'Open with a question.' },
		{ id: 'inciting-event-w', title: 'Inciting Event', pct: 12, description: 'Brushes with main conflict.' },
		{ id: 'first-plot', title: 'First Plot Point', pct: 25, description: 'Truly enters the conflict.' },
		{ id: 'first-pinch', title: 'First Pinch Point', pct: 37, description: 'Reminder of the antagonist\'s power.' },
		{ id: 'midpoint-w', title: 'Midpoint', pct: 50, description: 'Moment of truth; reaction → action.' },
		{ id: 'second-pinch', title: 'Second Pinch Point', pct: 62, description: 'Antagonist tightens grip.' },
		{ id: 'third-plot', title: 'Third Plot Point', pct: 75, description: 'Low point; faith vs. doubt.' },
		{ id: 'climax', title: 'Climax', pct: 88, description: 'Decisive engagement.' },
		{ id: 'resolution-w', title: 'Resolution', pct: 98, description: 'Aftermath and new normal.' },
	],
	'lock-bell': [
		{ id: 'lead', title: 'Lead (L)', pct: 0, description: 'Sympathetic, vulnerable, strong protagonist.' },
		{ id: 'objective', title: 'Objective (O)', pct: 25, description: 'Clear external goal — get or stop.' },
		{ id: 'confrontation', title: 'Confrontation (C)', pct: 50, description: 'Opposition that escalates.' },
		{ id: 'knockout', title: 'Knockout (K)', pct: 100, description: 'A satisfying, definitive end.' },
	],
	'hero-journey': [
		{ id: 'ordinary-world', title: 'Ordinary World', pct: 0, description: 'The hero\'s normal life before the call.' },
		{ id: 'call-to-adventure', title: 'Call to Adventure', pct: 8, description: 'Disturbance that breaks the ordinary world.' },
		{ id: 'refusal', title: 'Refusal of the Call', pct: 12, description: 'Reluctance, fear, or duty pushes back.' },
		{ id: 'meeting-mentor', title: 'Meeting the Mentor', pct: 18, description: 'Guide, gift, or counsel changes the calculus.' },
		{ id: 'crossing-threshold', title: 'Crossing the Threshold', pct: 25, description: 'Commitment to the journey; old world abandoned.' },
		{ id: 'tests-allies', title: 'Tests, Allies, Enemies', pct: 35, description: 'New world\'s rules learned through encounter.' },
		{ id: 'approach', title: 'Approach to the Inmost Cave', pct: 50, description: 'Preparation for the central ordeal.' },
		{ id: 'ordeal', title: 'Ordeal', pct: 62, description: 'Confrontation with greatest fear; symbolic death.' },
		{ id: 'reward', title: 'Reward (Seizing the Sword)', pct: 70, description: 'Hero takes the prize; victory feels possible.' },
		{ id: 'road-back', title: 'The Road Back', pct: 78, description: 'Consequences gather; pursuit begins.' },
		{ id: 'resurrection', title: 'Resurrection', pct: 90, description: 'Climactic test; hero transformed by what they survived.' },
		{ id: 'return-elixir', title: 'Return with the Elixir', pct: 100, description: 'Back to ordinary world, changed; the gift carried home.' },
	],
	'story-circle': [
		{ id: 'you', title: '1. You (zone of comfort)', pct: 0, description: 'Character in their familiar place.' },
		{ id: 'need', title: '2. Need', pct: 12, description: 'Want something more than what they have.' },
		{ id: 'go', title: '3. Go (unfamiliar)', pct: 25, description: 'Enter an unfamiliar situation.' },
		{ id: 'search', title: '4. Search', pct: 38, description: 'Adapt to it.' },
		{ id: 'find', title: '5. Find', pct: 50, description: 'Get what they wanted.' },
		{ id: 'take', title: '6. Take (price)', pct: 62, description: 'Pay the price.' },
		{ id: 'return', title: '7. Return', pct: 78, description: 'Return to the familiar situation.' },
		{ id: 'change', title: '8. Change', pct: 100, description: 'Having changed.' },
	],
	'snowflake': [
		{ id: 'sentence', title: 'Step 1 — One-sentence summary', pct: 0, description: '15 words. The whole novel as a single sentence.' },
		{ id: 'paragraph', title: 'Step 2 — One-paragraph summary', pct: 0, description: '5 sentences: setup, three disasters, ending.' },
		{ id: 'character-sentences', title: 'Step 3 — Character one-line summaries', pct: 0, description: 'For each major character: a one-line story arc.' },
		{ id: 'page-synopsis', title: 'Step 4 — One-page synopsis', pct: 0, description: 'Expand each sentence of step 2 into a paragraph.' },
		{ id: 'character-pages', title: 'Step 5 — Character pages', pct: 0, description: '1 page per major character: motivation, goal, conflict, epiphany.' },
		{ id: 'four-page', title: 'Step 6 — Four-page synopsis', pct: 0, description: 'Expand each paragraph of step 4 into a page.' },
		{ id: 'character-bios', title: 'Step 7 — Character bios', pct: 0, description: 'Full character descriptions.' },
		{ id: 'scene-list', title: 'Step 8 — Scene list', pct: 0, description: 'Spreadsheet of every scene; POV + one-line summary.' },
		{ id: 'scene-narrative', title: 'Step 9 — Scene narrative', pct: 0, description: 'Expand each scene to a paragraph.' },
		{ id: 'first-draft', title: 'Step 10 — First draft', pct: 0, description: 'Write the novel.' },
	],
	'romance-arc': [
		{ id: 'opening', title: 'Opening: protagonist alone', pct: 0, description: 'Protagonist in their starting state; the wound the relationship will heal is visible.' },
		{ id: 'meet', title: 'The meet', pct: 8, description: 'First encounter with the love interest. Spark or friction.' },
		{ id: 'no-way', title: '"No way"', pct: 15, description: 'Reasons it can\'t work, internal or external.' },
		{ id: 'adhesive', title: 'Forced proximity / shared goal', pct: 25, description: 'The leads can\'t walk away. The plot keeps them together.' },
		{ id: 'getting-to-know', title: 'Getting to know', pct: 35, description: 'Layers reveal. The "no way" weakens.' },
		{ id: 'first-kiss', title: 'First major intimacy', pct: 50, description: 'The first major break in the wall; midpoint shift.' },
		{ id: 'deepening', title: 'Deepening + complication', pct: 62, description: 'They go deeper. The original obstacle returns harder.' },
		{ id: 'black-moment', title: 'Black moment', pct: 80, description: 'Apparent loss of the relationship. The wound reopens.' },
		{ id: 'grand-gesture', title: 'Grand gesture / proof', pct: 92, description: 'One lead acts on the change they\'ve made; the wound becomes a strength.' },
		{ id: 'hea', title: 'Happily ever after (HEA / HFN)', pct: 100, description: 'The relationship is the answer; the protagonist is changed.' },
	],
	'kishotenketsu': [
		{ id: 'ki', title: 'Ki — Introduction', pct: 0, description: 'Establish the situation, characters, world. No conflict required.' },
		{ id: 'sho', title: 'Sho — Development', pct: 25, description: 'Develop the situation. Build context and texture.' },
		{ id: 'ten', title: 'Ten — Twist', pct: 60, description: 'An unexpected element, often unrelated to the established threads, recontextualizes everything.' },
		{ id: 'ketsu', title: 'Ketsu — Conclusion', pct: 90, description: 'The pieces resolve into a new understanding. Often quiet, often philosophical.' },
	],
};

interface BeatsFile {
	template?: string;
	beats?: Array<{ id: string; sceneRef?: string }>;
}

export function BeatSheetView() {
	const { project, service, updateManifest, reload } = useProjectContext();
	const [template, setTemplate] = React.useState<string>(project?.beatTemplate ?? 'save-the-cat');
	const [beats, setBeats] = React.useState<Beat[]>(() => clone(TEMPLATES[template] ?? TEMPLATES['save-the-cat']));
	const [loading, setLoading] = React.useState(true);

	const allScenes = React.useMemo(() => {
		if (!project) { return [] as Array<{ path: string; title: string }>; }
		return project.manuscript.flatMap(a =>
			a.chapters.flatMap(c => c.scenes.map(s => ({ path: s.path, title: `${a.title} · ${c.title} · ${s.title}` })))
		);
	}, [project]);

	// Load beats.md
	React.useEffect(() => {
		if (!service) { return; }
		(async () => {
			setLoading(true);
			try {
				const { frontmatter } = await service.readOutline('beats.md');
				const tpl = (frontmatter.template as string) || project?.beatTemplate || 'save-the-cat';
				const tplBeats = clone(TEMPLATES[tpl] ?? TEMPLATES['save-the-cat']);
				const sceneRefs = (frontmatter.beats as unknown as Array<{ id: string; sceneRef?: string }>) || [];
				const refMap = new Map<string, string>();
				if (Array.isArray(sceneRefs)) {
					for (const r of sceneRefs) { if (r.sceneRef) { refMap.set(r.id, r.sceneRef); } }
				}
				const merged = tplBeats.map(b => ({ ...b, sceneRef: refMap.get(b.id) }));
				setTemplate(tpl);
				setBeats(merged);
			} finally {
				setLoading(false);
			}
		})();
	}, [service, project?.beatTemplate]);

	const persist = async (nextTemplate: string, nextBeats: Beat[]) => {
		if (!service) { return; }
		const fm: Record<string, unknown> = {
			template: nextTemplate,
		};
		const body = '\n# Beats\n\n' + nextBeats.map(b => `- **${b.pct}%** ${b.title}${b.sceneRef ? ` → ${b.sceneRef}` : ''}\n  ${b.description}`).join('\n');
		// Write the beat refs in a JSON-ish array (parsed by the YAML reader's array form).
		// Use one comma-separated key per beat to keep within our parser's subset.
		// Simpler: encode references separately.
		const fmExt: Record<string, unknown> = { ...fm };
		for (const b of nextBeats) {
			if (b.sceneRef) { fmExt[`beat_${b.id.replace(/[^a-z0-9]+/g, '_')}`] = b.sceneRef; }
		}
		await service.writeOutline('beats.md', fmExt as never, body);
	};

	const onTemplateChange = async (tpl: string) => {
		const newBeats = clone(TEMPLATES[tpl]);
		setTemplate(tpl);
		setBeats(newBeats);
		await updateManifest(m => ({ ...m, beatTemplate: tpl }));
		await persist(tpl, newBeats);
	};

	const onAssign = async (beatId: string, sceneRef: string) => {
		const next = beats.map(b => b.id === beatId ? { ...b, sceneRef: sceneRef || undefined } : b);
		setBeats(next);
		await persist(template, next);
		// Also reflect in the scene's frontmatter (beat=name).
		const beat = next.find(b => b.id === beatId);
		if (beat?.sceneRef && service) {
			const fa = service.adapter;
			try {
				const raw = await fa.readText(beat.sceneRef);
				const mod = await import('../services/frontmatter');
				const parsed = mod.parseFrontmatter(raw);
				parsed.frontmatter.beat = beat.title;
				await fa.writeText(beat.sceneRef, mod.serializeFrontmatter(parsed.frontmatter, parsed.body));
				await reload();
			} catch { /* skip */ }
		}
	};

	if (loading) {
		return <div style={{ padding: 40, color: 'var(--ink-faint)' }}>Loading beats…</div>;
	}

	return (
		<div className="beats">
			<div className="beats-h">
				<div>
					<div className="title">Beat sheet</div>
					<div className="sub">Pick a template; drop scenes onto beats. The structure persists in <code>outline/beats.md</code>.</div>
				</div>
				<div className="spacer" />
				<select value={template} onChange={e => onTemplateChange(e.target.value)} className="select">
					<option value="save-the-cat">Save the Cat (Snyder / Brody)</option>
					<option value="truby-22">22-Step (Truby)</option>
					<option value="weiland-9">Story Structure (Weiland)</option>
					<option value="lock-bell">LOCK System (Bell)</option>
					<option value="hero-journey">Hero's Journey (Vogler 12)</option>
					<option value="story-circle">Story Circle (Dan Harmon 8)</option>
					<option value="snowflake">Snowflake Method (Ingermanson)</option>
					<option value="romance-arc">Romance arc</option>
					<option value="kishotenketsu">Kishōtenketsu (4 acts)</option>
				</select>
			</div>

			<div className="beats-layout">
				<div className="beats-scene-list">
					<div className="beats-scene-list-h">Drag a scene →</div>
					{allScenes.map(s => (
						<div key={s.path} className="beats-scene-pill" draggable
							onDragStart={e => { e.dataTransfer.setData('text/inkwell-scene', s.path); e.dataTransfer.effectAllowed = 'link'; }}>
							{s.title}
						</div>
					))}
				</div>

				<div className="beats-list">
					{beats.map(b => (
						<div key={b.id} className="beat-row"
							onDragOver={e => { if (e.dataTransfer.types.includes('text/inkwell-scene')) { e.preventDefault(); e.currentTarget.classList.add('drop-target'); } }}
							onDragLeave={e => e.currentTarget.classList.remove('drop-target')}
							onDrop={e => {
								e.preventDefault();
								e.currentTarget.classList.remove('drop-target');
								const path = e.dataTransfer.getData('text/inkwell-scene');
								if (path) { onAssign(b.id, path); }
							}}>
							<div className="beat-pct">{b.pct}%</div>
							<div className="beat-content">
								<div className="beat-title">{b.title}</div>
								<div className="beat-desc">{b.description}</div>
							</div>
							<div className="beat-scene">
								<select
									value={b.sceneRef ?? ''}
									onChange={e => onAssign(b.id, e.target.value)}
								>
									<option value="">— No scene assigned (drag or pick) —</option>
									{allScenes.map(s => (
										<option key={s.path} value={s.path}>{s.title}</option>
									))}
								</select>
							</div>
						</div>
					))}
				</div>
			</div>
		</div>
	);
}

function clone<T>(x: T): T { return JSON.parse(JSON.stringify(x)); }
