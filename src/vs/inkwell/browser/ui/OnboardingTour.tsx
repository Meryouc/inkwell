/*---------------------------------------------------------------------------------------------
 *  Inkwell — onboarding tour overlay.
 *
 *  Shown once on first launch (localStorage flag). Five short steps explaining
 *  the four modes + the codex.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';

const STORAGE_KEY = 'inkwell.tourComplete';

const STEPS = [
	{
		title: 'Welcome to Inkwell',
		body:
			`A writing environment built around the manuscript and the codex, not files and tabs. Your work lives on disk as plain Markdown — yours forever.`,
	},
	{
		title: 'Four modes',
		body:
			`The top bar moves you between Plan (acts, chapters, beats), Write (the prose surface), Chat (ask the workshop), and Review (diagnostics & continuity). Try Plan / Write first.`,
	},
	{
		title: 'The codex is everything you know',
		body:
			`The sidebar's Codex tab holds Characters, Locations, Items, Lore, Factions. Click a name to open its detail editor (Lie / Truth / Want / Need / Ghost — the full character spine).`,
	},
	{
		title: 'Real diagnostics, no AI required',
		body:
			`Review reads your prose and flags filter words, cargo sentences, dialogue ratio, POV drift, and continuity (eye color, ages, time-of-day, Chekhov tags). Add an Anthropic key in Settings to unlock AI editorial passes.`,
	},
	{
		title: 'Story Argument — say what you mean',
		body:
			`Project menu → Story argument… lets you sketch the structural choices of your novel in 5 quick questions (Resolve, Outcome, Judgment, Driver, Limit) or in a 24-field power editor. Every AI pass and continuity check honors your choices.`,
	},
	{
		title: 'A revision desk that respects you',
		body:
			`Project menu -> Revision desk & writing record begins with scene intent and unresolved editorial decisions. Drafting activity and optional milestones remain context, not a quality score.`,
	},
	{
		title: 'Your data, your provider',
		body:
			`Settings → AI Assistant lets you choose one provider for invoked advisory readings or explicit draft alternatives. Without a configured model, local fallback reports surface signals only. Cloud calls may be capped monthly.`,
	},
	{
		title: 'Quick reference',
		body:
			`⌘P opens the command palette. ⌃⇧I captures a snippet from anywhere. Right-click a paragraph for time-machine history. Use Draft continuation only when you explicitly want an optional alternative. Take a Macro / Micro / Polish draft from the footer when you start a new revision.`,
	},
];

export function OnboardingTour() {
	const [step, setStep] = React.useState(0);
	const [open, setOpen] = React.useState(() => {
		try { return localStorage.getItem(STORAGE_KEY) !== 'true'; } catch { return false; }
	});

	const dismiss = () => {
		try { localStorage.setItem(STORAGE_KEY, 'true'); } catch { /* skip */ }
		setOpen(false);
	};

	const next = () => {
		if (step >= STEPS.length - 1) { dismiss(); return; }
		setStep(s => s + 1);
	};

	if (!open) { return null; }
	const cur = STEPS[step];

	return (
		<div className="tour-veil" onClick={dismiss}>
			<div className="tour" onClick={e => e.stopPropagation()}>
				<div className="tour-h">
					<span className="tour-step">{step + 1} of {STEPS.length}</span>
					<button className="tour-skip" onClick={dismiss}>Skip tour</button>
				</div>
				<h2>{cur.title}</h2>
				<p>{cur.body}</p>
				<div className="tour-progress">
					{STEPS.map((_, i) => (
						<span key={i} className={'tour-dot' + (i === step ? ' on' : '') + (i < step ? ' done' : '')} />
					))}
				</div>
				<div className="tour-actions">
					{step > 0 && <button className="btn" onClick={() => setStep(s => s - 1)}>Back</button>}
					<button className="btn primary" onClick={next}>
						{step >= STEPS.length - 1 ? 'Start writing' : 'Next'}
					</button>
				</div>
			</div>
		</div>
	);
}
