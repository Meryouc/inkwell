/*---------------------------------------------------------------------------------------------
 *  Inkwell — Story Spine dialog.
 *
 *  Project-level structural fields collected from the craft tradition:
 *
 *    - Designing Principle (Truby) — one-sentence "deepest organic process"
 *    - Plot Theme (Truby) — central conflict in action
 *    - Plot Shape (Bingham) - optional compression exercise for the bare arc
 *    - Theme (general) — the moral question the book asks
 *    - Logline (industry) — one-sentence pitch
 *
 *  Saved to inkwell.json. Used downstream by Query Letter Generator and
 *  Synopsis Compression review passes.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { X } from './icons.js';

export function StorySpineDialog({ onClose }: { onClose: () => void }) {
	const { project, updateManifest } = useProjectContext();
	const [designingPrinciple, setDP] = React.useState(project?.designingPrinciple ?? '');
	const [plotTheme, setPT] = React.useState(project?.plotTheme ?? '');
	const [plotShape, setPS] = React.useState(project?.plotShape ?? '');
	const [theme, setTheme] = React.useState(project?.theme ?? '');
	const [logline, setLogline] = React.useState(project?.logline ?? '');
	const [castNote, setCastNote] = React.useState(project?.castNote ?? '');
	const [placeAndTime, setPlaceAndTime] = React.useState(project?.placeAndTime ?? '');
	const [voiceNote, setVoiceNote] = React.useState(project?.voiceNote ?? '');
	const [saving, setSaving] = React.useState(false);

	const plotShapeWords = (plotShape.match(/\b[\p{L}'\-]+\b/gu) || []).length;

	const onSave = async () => {
		setSaving(true);
		try {
			await updateManifest(m => ({
				...m,
				designingPrinciple: designingPrinciple || undefined,
				plotTheme: plotTheme || undefined,
				plotShape: plotShape || undefined,
				theme: theme || undefined,
				logline: logline || undefined,
				castNote: castNote || undefined,
				placeAndTime: placeAndTime || undefined,
				voiceNote: voiceNote || undefined,
			}));
			onClose();
		} finally { setSaving(false); }
	};

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal spine-modal" onClick={e => e.stopPropagation()}>
				<div className="mh">
					<div className="label">Story spine</div>
					<h2>{project?.title}</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body spine-body">
					<p className="spine-intro">
						Optional structural notes for thinking about the book. Query, synopsis, and invoked structural readings can use them; they do not impose a model on the manuscript.
					</p>

					<SpineField label="Logline"
						help="One sentence: protagonist + situation + obstacle + stakes. This is the elevator pitch you tell at parties."
						value={logline} onChange={setLogline}
						placeholder='A reclusive cartographer must find her missing brother before the empire that erased him notices her looking.'
						rows={3} />

					<SpineField label="Theme"
						help="The moral question your book asks. Not a thesis — a question. Two beats: what you ask, what you answer."
						value={theme} onChange={setTheme}
						placeholder='What does it cost to be seen?'
						rows={3} />

					<SpineField label="Plot theme · Truby"
						help="The central conflict expressed in action. Verb-driven. Reads as a sentence, not a topic."
						value={plotTheme} onChange={setPT}
						placeholder='A cartographer searches for her erased brother while the empire watches.'
						rows={3} />

					<SpineField label={`Plot shape · Bingham (${plotShapeWords}/50 words)`}
						help="Optional compression exercise: try a bare arc in about 50 words. Keep more texture if that is what clarifies your book."
						value={plotShape} onChange={setPS}
						placeholder='Lizzy wants Mr Right. She meets Darcy and Wickham. She picks wrong. She fixes it. Happily ever after.'
						rows={4} />

					<SpineField label="Designing principle · Truby"
						help="The deepest organic process of the story. A meta-structural verb. What's the book doing under the plot?"
						value={designingPrinciple} onChange={setDP}
						placeholder='Trace the rebirth of a man by forcing him to view his past, present and future over the course of one Christmas Eve.'
						rows={4} />

					<div className="spine-section-divider">
						<span>Bingham five-heading plan</span>
					</div>

					<SpineField label="Cast"
						help="Who the characters are at a glance. One short sentence each."
						value={castNote} onChange={setCastNote}
						placeholder="Elena, a reclusive cartographer. Mira, the missing sister. Strasser, the empire's record-keeper. Renault, the friend who turns when it costs nothing."
						rows={4} />

					<SpineField label="Place & Time"
						help="When and where. Compressed."
						value={placeAndTime} onChange={setPlaceAndTime}
						placeholder='Coastal Portugal, three years after the Bloodless War. Late autumn. Six weeks.'
						rows={2} />

					<SpineField label="Voice"
						help="POV + tense + register. Optionally: voice comparisons."
						value={voiceNote} onChange={setVoiceNote}
						placeholder='Third-limited, past tense, lyrical with cool restraint. Comparable in voice to Sebastian Barry and Olivia Manning.'
						rows={3} />
				</div>
				<div className="modal-footer">
					<div className="spacer" />
					<button className="btn" onClick={onClose}>Cancel</button>
					<button className="btn primary" onClick={onSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
				</div>
			</div>
		</div>
	);
}

function SpineField({ label, help, value, onChange, placeholder, rows, warn, counterColor }: {
	label: string;
	help: string;
	value: string;
	onChange: (s: string) => void;
	placeholder?: string;
	rows: number;
	warn?: string;
	counterColor?: string;
}) {
	void counterColor;
	return (
		<div className="spine-field">
			<div className="spine-field-h">
				<div className="spine-field-label">{label}</div>
				<div className="spine-field-help">{help}</div>
			</div>
			<textarea
				className="spine-field-textarea"
				value={value}
				onChange={e => onChange(e.target.value)}
				placeholder={placeholder}
				rows={rows}
			/>
			{warn && <div className="spine-field-warn">{warn}</div>}
		</div>
	);
}
