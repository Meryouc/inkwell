/*---------------------------------------------------------------------------------------------
 *  Inkwell — Story Argument editor.
 *
 *  Two faces:
 *    1. Quick Start wizard (5 questions, defaults inferred) — beginners
 *    2. Power editor (4 perspectives × 5 fields + 8 dynamics + 8 plot points + character functions) — power users
 *
 *  See INKWELL-STATS-DRAMATICA-PLAN.md for the IP attribution.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { StoryArgument, PerspectiveData } from '../state/projectTypes.js';
import {
	DYNAMIC_QUESTIONS, PLOT_POINTS, PERSPECTIVES, PERSPECTIVE_FIELDS,
	tonePreview, inferDefaults,
} from '../services/storyArgument.js';
import { X } from './icons.js';

type Mode = 'wizard' | 'power';
type Tab = 'dynamics' | 'plot-points' | 'perspectives' | 'notes';

interface Props { onClose: () => void; }

const POWER_MODE_KEY = 'inkwell.storyArgumentMode';

function readMode(): Mode {
	try { return (localStorage.getItem(POWER_MODE_KEY) as Mode) || 'wizard'; } catch { return 'wizard'; }
}
function writeMode(m: Mode): void {
	try { localStorage.setItem(POWER_MODE_KEY, m); } catch { /* skip */ }
}

export function StoryArgumentDialog({ onClose }: Props) {
	const { project, updateManifest } = useProjectContext();
	const [mode, setMode] = React.useState<Mode>(() => readMode());
	const [arg, setArg] = React.useState<StoryArgument>(() => project?.storyArgument ?? {});
	const [tab, setTab] = React.useState<Tab>('dynamics');
	const [busy, setBusy] = React.useState(false);

	React.useEffect(() => { setArg(project?.storyArgument ?? {}); }, [project]);

	const save = async (next: StoryArgument) => {
		setBusy(true);
		try {
			await updateManifest(m => ({ ...m, storyArgument: next }));
			setArg(next);
		} finally { setBusy(false); }
	};

	const switchMode = (m: Mode) => { writeMode(m); setMode(m); };

	if (!project) { return null; }

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal story-arg-modal" onClick={e => e.stopPropagation()}>
				<div className="mh">
					<div className="label">structure</div>
					<h2>Story Argument</h2>
					<div className="spacer" />
					<div className="story-arg-mode-toggle">
						<button className={mode === 'wizard' ? 'on' : ''} onClick={() => switchMode('wizard')}>Quick Start</button>
						<button className={mode === 'power' ? 'on' : ''} onClick={() => switchMode('power')}>Power editor</button>
					</div>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>

				{mode === 'wizard' ? (
					<WizardBody arg={arg} onChange={setArg} onCommit={save} onClose={onClose} />
				) : (
					<>
						<div className="story-arg-tabs">
							<button className={tab === 'dynamics' ? 'on' : ''} onClick={() => setTab('dynamics')}>
								Essential questions <span className="story-arg-count">{[
									arg.resolve, arg.growth, arg.approach, arg.reasoningStyle,
									arg.driver, arg.limit, arg.outcome, arg.judgment,
								].filter(Boolean).length}/8</span>
							</button>
							<button className={tab === 'plot-points' ? 'on' : ''} onClick={() => setTab('plot-points')}>
								Plot story points <span className="story-arg-count">{[
									arg.goal, arg.requirements, arg.consequences, arg.forewarnings,
									arg.costs, arg.dividends, arg.prerequisites, arg.preconditions,
								].filter(Boolean).length}/8</span>
							</button>
							<button className={tab === 'perspectives' ? 'on' : ''} onClick={() => setTab('perspectives')}>
								Four perspectives <span className="story-arg-count">{[
									arg.overall, arg.mainCharacter, arg.influence, arg.relationship,
								].filter(Boolean).length}/4</span>
							</button>
							<button className={tab === 'notes' ? 'on' : ''} onClick={() => setTab('notes')}>
								Notes
							</button>
						</div>
						<div className="modal-body story-arg-body">
							{tab === 'dynamics' && <DynamicsTab arg={arg} onChange={setArg} />}
							{tab === 'plot-points' && <PlotPointsTab arg={arg} onChange={setArg} />}
							{tab === 'perspectives' && <PerspectivesTab arg={arg} onChange={setArg} />}
							{tab === 'notes' && <NotesTab arg={arg} onChange={setArg} />}
						</div>
						<div className="modal-footer">
							<div className="story-arg-tone">
								{tonePreview(arg.outcome, arg.judgment)}
							</div>
							<div className="spacer" />
							<button className="btn" onClick={onClose}>Close</button>
							<button className="btn primary" disabled={busy} onClick={() => save(arg)}>
								{busy ? 'Saving…' : 'Save'}
							</button>
						</div>
					</>
				)}
			</div>
		</div>
	);
}

// ─── Quick Start wizard ─────────────────────────────────────────────

const WIZARD_STEPS: Array<{
	key: keyof StoryArgument;
	question: string;
	choices: Array<{ id: string; label: string; tip: string }>;
}> = [
	{
		key: 'resolve',
		question: '1. Does your protagonist end up changed — or do they hold firm?',
		choices: [
			{ id: 'change', label: 'They change', tip: 'Their old way was wrong; they must transform to succeed. Scrooge. Michael Corleone.' },
			{ id: 'steadfast', label: 'They hold firm', tip: 'They resist pressure; the world changes around them. Clarice Starling. Job.' },
		],
	},
	{
		key: 'outcome',
		question: '2. Is the objective goal achieved?',
		choices: [
			{ id: 'success', label: 'Success — they reach the goal', tip: 'The Silence of the Lambs; A Christmas Carol.' },
			{ id: 'failure', label: 'Failure — they do not', tip: 'Hamlet; The Glass Menagerie.' },
		],
	},
	{
		key: 'judgment',
		question: '3. Does the protagonist find peace?',
		choices: [
			{ id: 'good', label: 'Yes — they resolve their personal angst', tip: 'Rain Man; A Christmas Carol. "Personal triumph."' },
			{ id: 'bad', label: 'No — they end troubled', tip: 'Hamlet; The Godfather. "Personal tragedy."' },
		],
	},
	{
		key: 'driver',
		question: '4. What forces the story forward — events, or choices?',
		choices: [
			{ id: 'action', label: 'Actions drive', tip: 'Things happen and the characters must decide. Hamlet.' },
			{ id: 'decision', label: 'Decisions drive', tip: 'Characters choose and events follow. Casablanca.' },
		],
	},
	{
		key: 'limit',
		question: '5. What ends the story — running out of time, or running out of options?',
		choices: [
			{ id: 'timelock', label: 'Time-lock — a deadline', tip: 'High Noon; A Christmas Carol.' },
			{ id: 'optionlock', label: 'Option-lock — closing alternatives', tip: 'The Silence of the Lambs.' },
		],
	},
];

function WizardBody({ arg, onChange, onCommit, onClose }: {
	arg: StoryArgument;
	onChange: (a: StoryArgument) => void;
	onCommit: (a: StoryArgument) => Promise<void>;
	onClose: () => void;
}) {
	const [step, setStep] = React.useState(0);
	const cur = WIZARD_STEPS[step];
	const pick = async (val: string) => {
		const next = { ...arg, [cur.key]: val };
		if (step === WIZARD_STEPS.length - 1) {
			// Wizard complete — infer the remaining dynamics and commit
			const filled = inferDefaults(next);
			await onCommit(filled);
			onClose();
		} else {
			onChange(next);
			setStep(s => s + 1);
		}
	};
	const skip = async () => {
		if (step === WIZARD_STEPS.length - 1) {
			const filled = inferDefaults(arg);
			await onCommit(filled);
			onClose();
		} else { setStep(s => s + 1); }
	};

	return (
		<div className="modal-body story-arg-wizard">
			<div className="story-arg-wizard-progress">
				{WIZARD_STEPS.map((_, i) => (
					<div key={i} className={'story-arg-wizard-dot' + (i === step ? ' on' : '') + (i < step ? ' done' : '')} />
				))}
			</div>
			<h3 className="story-arg-wizard-q">{cur.question}</h3>
			<div className="story-arg-wizard-choices">
				{cur.choices.map(c => {
					const active = (arg[cur.key] as string) === c.id;
					return (
						<button key={c.id} className={'story-arg-wizard-choice' + (active ? ' on' : '')} onClick={() => pick(c.id)}>
							<div className="story-arg-wizard-label">{c.label}</div>
							<div className="story-arg-wizard-tip">{c.tip}</div>
						</button>
					);
				})}
			</div>
			<div className="story-arg-wizard-foot">
				<button className="btn ghost" onClick={() => setStep(s => Math.max(0, s - 1))} disabled={step === 0}>← Back</button>
				<div className="spacer" />
				<button className="btn ghost" onClick={skip}>Skip · I'll decide later</button>
				<span className="story-arg-wizard-step">step {step + 1} of {WIZARD_STEPS.length}</span>
			</div>
		</div>
	);
}

// ─── Power editor: tabs ─────────────────────────────────────────────

function DynamicsTab({ arg, onChange }: { arg: StoryArgument; onChange: (a: StoryArgument) => void }) {
	const setKey = (k: keyof StoryArgument, v: unknown) => {
		onChange({ ...arg, [k]: v === arg[k] ? undefined : v } as StoryArgument);
	};
	return (
		<>
			<div className="story-arg-section-h">
				<div className="story-arg-section-title">Character dynamics</div>
				<div className="story-arg-section-tip">Four binary questions about your protagonist's nature. Each shapes the story's feel.</div>
			</div>
			{DYNAMIC_QUESTIONS.filter(q => q.axis === 'character').map(q => (
				<DynamicQuestionRow key={q.key} q={q} value={arg[q.key as keyof StoryArgument] as string | undefined} onPick={v => setKey(q.key as keyof StoryArgument, v)} />
			))}
			<div className="story-arg-section-h" style={{ marginTop: 18 }}>
				<div className="story-arg-section-title">Plot dynamics</div>
				<div className="story-arg-section-tip">Four binary questions about the story as a whole. These set tone.</div>
			</div>
			{DYNAMIC_QUESTIONS.filter(q => q.axis === 'plot').map(q => (
				<DynamicQuestionRow key={q.key} q={q} value={arg[q.key as keyof StoryArgument] as string | undefined} onPick={v => setKey(q.key as keyof StoryArgument, v)} />
			))}
		</>
	);
}

function DynamicQuestionRow({ q, value, onPick }: {
	q: typeof DYNAMIC_QUESTIONS[number];
	value: string | undefined;
	onPick: (v: string) => void;
}) {
	const [expanded, setExpanded] = React.useState<string | null>(null);
	return (
		<div className="story-arg-question">
			<div className="story-arg-q-label">
				<strong>{q.label}</strong>
				<span className="story-arg-q-prompt">{q.prompt}</span>
			</div>
			<div className="story-arg-q-choices">
				{q.choices.map(c => (
					<div key={c.id} className="story-arg-q-choice-wrap">
						<button
							className={'story-arg-q-choice' + (value === c.id ? ' on' : '')}
							onClick={() => onPick(c.id)}>
							<div className="story-arg-q-choice-label">{c.label}</div>
							<div className="story-arg-q-choice-short">{c.short}</div>
						</button>
						<button
							className="story-arg-q-more"
							onClick={() => setExpanded(e => e === c.id ? null : c.id)}>
							{expanded === c.id ? '–' : '?'}
						</button>
						{expanded === c.id && (
							<div className="story-arg-q-long">
								<div>{c.long}</div>
								<div className="story-arg-q-example"><em>e.g.</em> {c.example}</div>
							</div>
						)}
					</div>
				))}
			</div>
		</div>
	);
}

function PlotPointsTab({ arg, onChange }: { arg: StoryArgument; onChange: (a: StoryArgument) => void }) {
	const set = (k: typeof PLOT_POINTS[number]['key'], v: string) => {
		onChange({ ...arg, [k]: v || undefined } as StoryArgument);
	};
	return (
		<>
			<div className="story-arg-section-h">
				<div className="story-arg-section-title">Eight plot story points</div>
				<div className="story-arg-section-tip">
					Once your dynamics are set, these fill in the structural skeleton. All optional. Every filled field is appended to every AI prompt so the writing stays inside your story.
				</div>
			</div>
			{PLOT_POINTS.map(p => (
				<div key={p.key} className="story-arg-field">
					<div className="story-arg-field-h">
						<strong>{p.label}</strong>
						<span className="story-arg-field-prompt">{p.prompt}</span>
					</div>
					<textarea
						value={(arg[p.key] as string) ?? ''}
						onChange={e => set(p.key, e.target.value)}
						placeholder={p.example}
						rows={2}
					/>
				</div>
			))}
		</>
	);
}

function PerspectivesTab({ arg, onChange }: { arg: StoryArgument; onChange: (a: StoryArgument) => void }) {
	const setPerspective = (k: typeof PERSPECTIVES[number]['key'], data: PerspectiveData) => {
		const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => !!v)) as PerspectiveData;
		onChange({ ...arg, [k]: Object.keys(clean).length ? clean : undefined } as StoryArgument);
	};
	return (
		<>
			<div className="story-arg-section-h">
				<div className="story-arg-section-title">Four perspectives on your story</div>
				<div className="story-arg-section-tip">
					Every complete story is told from four points of view at once. Sketch each one — even one sentence per field gives the AI and the diagnostics what they need.
				</div>
			</div>
			{PERSPECTIVES.map(p => {
				const data = (arg[p.key] as PerspectiveData | undefined) ?? {};
				return (
					<div key={p.key} className="story-arg-perspective">
						<div className="story-arg-perspective-h">
							<strong>{p.label}</strong>
							<span className="story-arg-perspective-pronoun">"{p.pronoun}"</span>
							<span className="story-arg-perspective-tagline">{p.tagline}</span>
						</div>
						{PERSPECTIVE_FIELDS.map(f => (
							<div key={f.key} className="story-arg-perspective-row">
								<label>{f.label}</label>
								<input
									type="text"
									value={(data[f.key] as string) ?? ''}
									placeholder={f.prompt}
									onChange={e => setPerspective(p.key, { ...data, [f.key]: e.target.value })}
								/>
							</div>
						))}
					</div>
				);
			})}
		</>
	);
}

function NotesTab({ arg, onChange }: { arg: StoryArgument; onChange: (a: StoryArgument) => void }) {
	return (
		<>
			<div className="story-arg-section-h">
				<div className="story-arg-section-title">Author notes</div>
				<div className="story-arg-section-tip">
					Anything else relevant to the story's structure. Goes into the AI's context. Free-form.
				</div>
			</div>
			<textarea
				value={arg.notes ?? ''}
				onChange={e => onChange({ ...arg, notes: e.target.value || undefined })}
				rows={14}
				style={{ width: '100%', fontFamily: 'var(--serif)', fontSize: 14, padding: 12 }}
				placeholder="Comp titles, intended audience, why this story matters to you, any structural choices you want the AI to honor across every pass."
			/>
		</>
	);
}
