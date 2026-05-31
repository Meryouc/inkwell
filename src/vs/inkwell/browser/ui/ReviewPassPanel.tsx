/*---------------------------------------------------------------------------------------------
 *  Inkwell — Review-pass launcher panel (Tier 1 #4).
 *
 *  Lists optional AI passes (Five-Perspective, INA 7-Lens, Continuity Audit,
 *  Dropped Threads, Show/Don't-Tell, POV/Tense Drift, Pacing Heat, Sensory,
 *  Stakes, Reverse-Outline, Last-Line, Title/Logline, Synopsis, Query Letter,
 *  Comp Titles). Click a pass → streams the result + saves to .inkwell/reviews.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { REVIEW_PASSES, ReviewPassKind, authorContextSceneCount, runReviewPass } from '../services/reviewPasses.js';
import { getInkwellBridge } from '../services/inkwellBridge.js';
import { renderMarkdown } from '../services/markdownRenderer.js';
import {
	readEditorialDecisions,
	saveEditorialDecision,
	type EditorialDecision,
	type EditorialDecisionKind,
} from '../services/editorialDecisionService.js';
import { prompt as askPrompt } from './Dialogs.js';

export function ReviewPassPanel() {
	const { project, service } = useProjectContext();
	const [running, setRunning] = React.useState<ReviewPassKind | null>(null);
	const [completedKind, setCompletedKind] = React.useState<ReviewPassKind | null>(null);
	const [output, setOutput] = React.useState<string>('');
	const [savedPath, setSavedPath] = React.useState<string | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [selectedExcerpt, setSelectedExcerpt] = React.useState('');
	const [decisions, setDecisions] = React.useState<EditorialDecision[]>([]);
	const [includeAuthorContext, setIncludeAuthorContext] = React.useState(false);
	const [completedContextDisclosure, setCompletedContextDisclosure] = React.useState<string | null>(null);
	const outputRef = React.useRef<HTMLDivElement>(null);
	const annotatedSceneCount = project ? authorContextSceneCount(project) : 0;

	React.useEffect(() => {
		if (!service) { setDecisions([]); return; }
		void readEditorialDecisions(service.adapter, service.projectRoot).then(setDecisions);
	}, [service]);

	const run = async (kind: ReviewPassKind) => {
		if (!project || !service) { return; }
		setRunning(kind); setCompletedKind(null); setOutput(''); setError(null); setSavedPath(null); setSelectedExcerpt(''); setCompletedContextDisclosure(null);
		try {
			const result = await runReviewPass(kind, project, service.adapter, service.projectRoot, chunk => {
				setOutput(o => o + chunk);
			}, { includeAuthorContext });
			setCompletedKind(kind);
			setSavedPath(result.savedPath);
			setCompletedContextDisclosure(result.authorContextIncluded
				? `Protected revision context shared for ${result.authorContextSceneCount} annotated scene${result.authorContextSceneCount === 1 ? '' : 's'}.`
				: result.authorContextSceneCount > 0
					? 'Protected revision context was not shared for this report.'
					: 'No protected revision context was recorded for this report.');
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setRunning(null);
		}
	};

	const reveal = () => { if (savedPath) { getInkwellBridge().showItemInFolder(savedPath); } };
	const captureExcerpt = () => {
		const selection = window.getSelection();
		if (!selection || selection.isCollapsed || !outputRef.current || selection.rangeCount === 0) { return; }
		const range = selection.getRangeAt(0);
		if (!outputRef.current.contains(range.commonAncestorContainer)) { return; }
		const excerpt = selection.toString().replace(/\s+/g, ' ').trim().slice(0, 1200);
		if (excerpt) { setSelectedExcerpt(excerpt); }
	};
	const decisionKey = (excerpt: string) => `ai-review|${savedPath ?? completedKind ?? 'result'}|${excerpt}`;
	const decideExcerpt = async (decision: EditorialDecisionKind) => {
		if (!service || !completedKind || !savedPath || !selectedExcerpt) { return; }
		let reason: string | undefined;
		if (decision === 'protect') {
			const answer = await askPrompt('What intentional choice does this AI observation touch?', '');
			if (answer === null) { return; }
			reason = answer.trim() || undefined;
		}
		const next = await saveEditorialDecision(service.adapter, service.projectRoot, {
			findingKey: decisionKey(selectedExcerpt),
			decision,
			source: 'ai-review',
			ruleId: completedKind,
			ruleLabel: REVIEW_PASSES.find(pass => pass.id === completedKind)?.label ?? completedKind,
			excerpt: selectedExcerpt,
			reason,
		});
		setDecisions(next);
		setSelectedExcerpt('');
		window.getSelection()?.removeAllRanges();
	};
	const reportDecisions = savedPath
		? decisions.filter(decision => decision.source === 'ai-review' && decision.findingKey.startsWith(`ai-review|${savedPath}|`))
		: [];

	return (
		<div className="diag-card review-pass-panel">
			<div className="h">
				AI advisory passes
				<span className="sub">observations persist to <code>.inkwell/reviews/</code>; no pass edits manuscript text</span>
			</div>
			<p style={{ color: 'var(--ink-mute)', fontSize: 12.5 }}>
				When invoked, a pass sends the full manuscript text, codex character summary, and configured Story Argument to the selected provider, or processes locally when a local provider is selected.
			</p>
			<div className="rp-context-control">
				<label>
					<input
						type="checkbox"
						checked={includeAuthorContext}
						disabled={running !== null || annotatedSceneCount === 0}
						onChange={event => setIncludeAuthorContext(event.target.checked)}
					/>
					<span>Include revision intent and protected voice notes in this AI context</span>
					<strong>{annotatedSceneCount} annotated scene{annotatedSceneCount === 1 ? '' : 's'}</strong>
				</label>
				<div>
					{annotatedSceneCount === 0
						? 'No author protection notes have been recorded yet.'
						: includeAuthorContext
							? 'Checked: these author notes will accompany the manuscript if a cloud provider is invoked.'
							: 'Off by default: your private intent and protection notes are not sent with AI review unless you choose to include them.'}
				</div>
			</div>
			<p style={{ color: 'var(--ink-mute)', fontSize: 12.5 }}>
				After a report is saved, select only the observation you want to carry into revision and record your decision. Unselected AI output remains a report, not an instruction.
			</p>

			{/* Group passes by purpose so the now-20+ passes don't overwhelm. */}
			{[
				{ name: 'Whole-manuscript reviews', ids: ['five-critic', 'ina-7-lens', 'argument-audit'] },
				{ name: 'Diagnostic passes', ids: ['continuity-audit', 'dropped-threads', 'show-dont-tell', 'pov-tense-drift', 'pacing-heat', 'sensory-audit', 'stakes-audit', 'polarity-test'] },
				{ name: 'Outlines & summaries', ids: ['reverse-outline', 'last-line-test'] },
				{ name: 'Submission package', ids: ['title-logline', 'synopsis-compression', 'query-letter', 'comp-titles', 'query-sin-linter'] },
				{ name: 'Reader simulators', ids: ['reader-sim-romance', 'reader-sim-slush', 'reader-sim-workshop', 'reader-sim-bookclub', 'reader-sim-sfwa'] },
			].map(group => (
				<div key={group.name} className="rp-group">
					<div className="rp-group-h">{group.name}</div>
					<div className="rp-grid">
						{REVIEW_PASSES.filter(p => group.ids.includes(p.id)).map(p => (
							<button
								key={p.id}
								className={'rp-card' + (running === p.id ? ' running' : '')}
								disabled={running !== null}
								onClick={() => run(p.id)}
								title={p.description}
							>
								<span className="rp-label">{p.label}</span>
								<span className="rp-desc">{p.description}</span>
							</button>
						))}
					</div>
				</div>
			))}

			{error && <div className="ai-error" style={{ marginTop: 12 }}>{error}</div>}

			{(running || output) && (
				<div className="rp-output">
					<div className="rp-output-h">
						<span>{REVIEW_PASSES.find(p => p.id === running)?.label ?? 'Result'}</span>
						{running && <span className="streaming">streaming…</span>}
						<span className="spacer" />
						{savedPath && (
							<>
								<span className="rp-saved">Saved · </span>
								<button className="btn ghost" onClick={reveal}>Reveal file</button>
							</>
						)}
					</div>
					{completedContextDisclosure && <div className="rp-context-result">{completedContextDisclosure}</div>}
					<div
						ref={outputRef}
						className="rp-output-body md-body"
						dangerouslySetInnerHTML={{ __html: renderMarkdown(output) }}
						onMouseUp={captureExcerpt}
					/>
					{selectedExcerpt && savedPath && !running && (
						<div className="rp-selection">
							<div className="rp-selection-label">Selected observation</div>
							<div className="rp-selection-excerpt">"{selectedExcerpt}"</div>
							<div className="clinic-decisions" aria-label="Record AI excerpt decision">
								<span>Record:</span>
								{([
									['keep', 'Keep'],
									['revise', 'Revise'],
									['cut', 'Cut'],
									['no-action', 'No action'],
									['protect', 'Protect choice'],
								] as Array<[EditorialDecisionKind, string]>).map(([decision, label]) => (
									<button key={decision} onClick={() => void decideExcerpt(decision)}>{label}</button>
								))}
							</div>
						</div>
					)}
					{reportDecisions.length > 0 && (
						<div className="rp-decisions">
							<div className="rp-selection-label">Saved for revision</div>
							{reportDecisions.map(decision => (
								<div key={decision.findingKey} className="rp-decision">
									<span className="rp-decision-kind">{decision.decision.replace('-', ' ')}</span>
									<span>{decision.excerpt}</span>
								</div>
							))}
						</div>
					)}
				</div>
			)}
		</div>
	);
}
