/*---------------------------------------------------------------------------------------------
 *  Inkwell — selection toolbar.
 *
 *  Floats above a selection with an advisory reading first. Optional AI
 *  draft alternatives remain available only after the writer reveals them.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { getAssistantProvider, EditorialPass } from '../services/aiProvider.js';
import { useProject } from '../state/ProjectContext.js';
import type { SceneCard } from '../state/projectTypes.js';
import { EMOTIONS, EmotionEntry } from '../services/emotionThesaurus.js';
import { buildSceneRevisionContext } from '../services/reviewPasses.js';

interface Props {
	editorRef: React.RefObject<HTMLElement>;
	onApply: (newText: string) => void;
	selection?: SelectionToolbarTarget | null;
	scene?: SceneCard | null;
}

interface Pos { top: number; left: number }
export interface SelectionToolbarTarget extends Pos { text: string }

export function SelectionToolbar({ editorRef, onApply, selection, scene }: Props) {
	const project = useProject();
	const [pos, setPos] = React.useState<Pos | null>(null);
	const [selectedText, setSelectedText] = React.useState('');
	const [output, setOutput] = React.useState<string | null>(null);
	const [busy, setBusy] = React.useState(false);
	const [pass, setPass] = React.useState<EditorialPass | null>(null);
	const [emotionOpen, setEmotionOpen] = React.useState<EmotionEntry | 'picker' | null>(null);
	const [senseOpen, setSenseOpen] = React.useState(false);
	const [draftToolsOpen, setDraftToolsOpen] = React.useState(false);
	const [includeSceneContext, setIncludeSceneContext] = React.useState(false);
	const [contextSharedForOutput, setContextSharedForOutput] = React.useState(false);
	const sceneAuthorContext = scene && (scene.revisionMustChange || scene.revisionMustSurvive || scene.revisionEarns
		|| scene.protectedRegister || scene.protectedMotifs?.length || scene.intentionalRepetitions?.length)
		? buildSceneRevisionContext(scene)
		: '';

	React.useEffect(() => {
		setIncludeSceneContext(false);
		setContextSharedForOutput(false);
	}, [scene?.path]);

	React.useEffect(() => {
		if (selection !== undefined) { return; }
		const update = () => {
			const sel = window.getSelection();
			if (!sel || sel.rangeCount === 0 || sel.isCollapsed) { setPos(null); return; }
			const anchor = sel.anchorNode;
			if (!editorRef.current || !anchor || !editorRef.current.contains(anchor)) { setPos(null); return; }
			const range = sel.getRangeAt(0);
			const text = sel.toString().trim();
			if (text.length < 6) { setPos(null); return; }
			const rect = range.getBoundingClientRect();
			setSelectedText(text);
			setPos({ top: window.scrollY + rect.top - 44, left: window.scrollX + rect.left });
		};
		document.addEventListener('selectionchange', update);
		return () => document.removeEventListener('selectionchange', update);
	}, [editorRef, selection]);

	const activePos = selection === undefined ? pos : selection;
	const activeText = selection === undefined ? selectedText : (selection?.text ?? '');

	const run = async (which: EditorialPass, extraInstruction?: string) => {
		setBusy(true); setPass(which); setOutput('');
		const sharesSceneContext = includeSceneContext && !!sceneAuthorContext;
		setContextSharedForOutput(sharesSceneContext);
		try {
			const provider = getAssistantProvider(which);
			let acc = '';
			await provider.stream(which, {
				projectTitle: project?.title,
				sceneTitle: scene?.title,
				prose: activeText,
				authorContext: sharesSceneContext ? sceneAuthorContext : undefined,
				storyArgument: project?.storyArgument,
				userInstruction: extraInstruction,
			}, c => { acc += c.text; setOutput(acc); });
		} catch (e) {
			setOutput((e instanceof Error ? e.message : String(e)));
		} finally {
			setBusy(false);
		}
	};

	const runSixSense = (sense: 'sight' | 'sound' | 'smell' | 'taste' | 'touch' | 'interoception') => {
		const senseInstruction: Record<typeof sense, string> = {
			sight: 'visual specifics — color, light, shadow, shape, motion',
			sound: 'sound — pitch, rhythm, distance, silence',
			smell: 'smell — earthy, sharp, faint, half-remembered',
			taste: 'taste — what the air or the moment puts on the tongue',
			touch: 'touch — fabric, temperature, weight, pressure',
			interoception: 'body sensation — pulse, breath, gut, balance, the small failures of the body',
		};
		void run('expand',
			`Sudowrite-style Describe: re-render the selection through the sense of ${sense.toUpperCase()} (${senseInstruction[sense]}). Embed the sensory detail in motion and stakes — do not list. Preserve voice, POV, and tense. Output only the rewritten passage.`
		);
	};

	const runThirdLevel = () => {
		// Maass's Third-Level Emotion technique: replace the named primary emotion with
		// (a) a concrete metaphor, (b) the alternative feelings the character cannot reach,
		// (c) a moral self-judgment, (d) a justification. The original emotion word must
		// not appear in the rewrite. Target ~120-180 words.
		void run('expand',
			'Apply Donald Maass\'s Third-Level Emotion technique to the selection. ' +
			'Identify the primary emotion the protagonist is feeling, then REWRITE the passage ' +
			'so that the named emotion never appears. In its place layer: (1) a concrete metaphor or memory ' +
			'that carries the feeling, (2) the alternative emotions the character cannot reach but is aware of, ' +
			'(3) a moral self-judgment ("what does this make me?"), (4) a justification the character offers themselves. ' +
			'Target 120-180 words. Match voice, POV, and tense. Output only the rewritten passage.'
		);
	};

	if (!activePos) { return null; }

	function EmotionCueList({ entry, onPick }: { entry: EmotionEntry; onPick: (cue: string) => void }) {
		const sections: Array<{ name: string; cues: string[] }> = [
			{ name: 'Physical', cues: entry.physical },
			{ name: 'Internal', cues: entry.internal },
			{ name: 'Thought', cues: entry.thought },
			{ name: 'Suppression', cues: entry.suppression },
		];
		return (
			<div className="ink-emotion-cue-list">
				{sections.map(s => (
					<div key={s.name} className="ink-emotion-section">
						<div className="ink-emotion-section-h">{s.name}</div>
						<div className="ink-emotion-cues-row">
							{s.cues.map(c => (
								<button key={c} className="ink-emotion-cue" onClick={() => onPick(c)}>{c}</button>
							))}
						</div>
					</div>
				))}
				{entry.escalates_to && entry.escalates_to.length > 0 && (
					<div className="ink-emotion-section">
						<div className="ink-emotion-section-h">Escalates to</div>
						<div className="ink-emotion-cues-row">
							{entry.escalates_to.map(e => (
								<span key={e} className="ink-emotion-escalates">{e}</span>
							))}
						</div>
					</div>
				)}
			</div>
		);
	}

	return (
		<>
			<div className="ink-sel-toolbar" style={{ top: activePos.top, left: activePos.left }} onMouseDown={e => e.preventDefault()}>
				<button onClick={() => run('assess')} title="Request an advisory reading without changing the prose.">Assess</button>
				{sceneAuthorContext && (
					<button
						className={includeSceneContext ? 'ink-context-on' : ''}
						disabled={busy}
						onClick={() => setIncludeSceneContext(value => !value)}
						title="Choose whether this AI request receives this scene's revision intent and protected voice notes."
					>
						{includeSceneContext ? 'Scene notes shared' : 'Scene notes off'}
					</button>
				)}
				<button onClick={() => setEmotionOpen('picker')} title="Browse possible physical, internal, and thought cues. Nothing is added until you select a cue.">Cue bank</button>
				<button
					onClick={() => { setDraftToolsOpen(v => !v); setSenseOpen(false); }}
					title="Reveal optional AI drafting alternatives."
				>Draft alternative...</button>
				{draftToolsOpen && (
					<>
						<button onClick={() => run('tighten')} title="Generate an optional tighter version.">Tighten</button>
						<button onClick={() => run('expand')} title="Generate an optional expanded version.">Expand</button>
						<button onClick={() => run('continue')} title="Generate an optional continuation.">Continue</button>
						<button onClick={() => run('dialogue')} title="Generate an optional dialogue beat.">Dialogue</button>
						<button onClick={runThirdLevel} title="Generate an optional third-level-emotion version.">3rd-level</button>
						<button onClick={() => setSenseOpen(s => !s)} title="Generate an optional sense-focused version.">Describe</button>
					</>
				)}
			</div>
			{senseOpen && (
				<div className="ink-sel-popover ink-sense-picker" style={{ top: activePos.top + 32, left: activePos.left }} onMouseDown={e => e.stopPropagation()}>
					<div className="ink-sel-h">
						<span>Describe through…</span>
						<div className="spacer" />
						<button onClick={() => setSenseOpen(false)}>×</button>
					</div>
					<div className="ink-sense-grid">
						{(['sight', 'sound', 'smell', 'taste', 'touch', 'interoception'] as const).map(s => (
							<button key={s} className="ink-sense-chip" onClick={() => { setSenseOpen(false); runSixSense(s); }}>
								<div className="ink-sense-label">{s}</div>
							</button>
						))}
					</div>
				</div>
			)}
			{emotionOpen === 'picker' && (
				<div className="ink-sel-popover ink-emotion-picker" style={{ top: activePos.top + 32, left: activePos.left }} onMouseDown={e => e.stopPropagation()}>
					<div className="ink-sel-h">
						<span>Pick an emotion</span>
						<div className="spacer" />
						<button onClick={() => setEmotionOpen(null)}>×</button>
					</div>
					<div className="ink-emotion-grid">
						{EMOTIONS.map(e => (
							<button key={e.id} className="ink-emotion-chip" onClick={() => setEmotionOpen(e)}>{e.label}</button>
						))}
					</div>
				</div>
			)}
			{emotionOpen && emotionOpen !== 'picker' && (
				<div className="ink-sel-popover ink-emotion-cues" style={{ top: activePos.top + 32, left: activePos.left }} onMouseDown={e => e.stopPropagation()}>
					<div className="ink-sel-h">
						<span>{emotionOpen.label} · cues</span>
						<div className="spacer" />
						<button onClick={() => setEmotionOpen('picker')}>‹ Back</button>
						<button onClick={() => setEmotionOpen(null)}>×</button>
					</div>
					<EmotionCueList entry={emotionOpen} onPick={cue => { onApply(activeText + ' ' + cue); setEmotionOpen(null); }} />
				</div>
			)}
			{output !== null && (
				<div className="ink-sel-popover" style={{ top: activePos.top + 32, left: activePos.left }} onMouseDown={e => e.stopPropagation()}>
					<div className="ink-sel-h">
						<span>{(pass ?? '').replace(/^./, c => c.toUpperCase())} {busy ? '· streaming…' : ''}</span>
						<div className="spacer" />
						<button onClick={() => { setOutput(null); setPass(null); }}>×</button>
					</div>
					<div className="ink-sel-body">
						{contextSharedForOutput && <div className="ink-sel-context-disclosure">Included this scene's revision intent and protected voice notes in this AI request.</div>}
						{output.split(/\n\n+/).map((p, i) => <p key={i}>{p}</p>)}
					</div>
					{!busy && (
						<div className="ink-sel-actions">
							{pass !== 'assess' && (pass === 'continue'
								? <button className="btn primary" onClick={() => { onApply(activeText + '\n\n' + output); setOutput(null); }}>Append draft</button>
								: <button className="btn primary" onClick={() => { onApply(output); setOutput(null); }}>Use alternative</button>)}
							<button className="btn" onClick={() => navigator.clipboard?.writeText(output)}>Copy</button>
							<button className="btn ghost" onClick={() => { setOutput(null); setPass(null); }}>{pass === 'assess' ? 'Close' : 'Discard'}</button>
						</div>
					)}
				</div>
			)}
		</>
	);
}
