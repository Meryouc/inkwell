/*---------------------------------------------------------------------------------------------
 *  Inkwell — Beta-reader share dialog.
 *
 *  Exports a single self-contained HTML file the writer can email to a beta
 *  reader. Optional inline-comment mode where the reader highlights text and
 *  Inkwell builds a Markdown comment file they paste into a reply.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { getInkwellBridge } from '../services/inkwellBridge.js';
import { buildBetaReaderHtml } from '../services/betaReaderExport.js';
import { readAuthor } from '../state/AuthorIdentity.js';
import { X } from './icons.js';

export function BetaReaderDialog({ onClose }: { onClose: () => void }) {
	const { project, service } = useProjectContext();
	const author = readAuthor();
	const [allowComments, setAllowComments] = React.useState(true);
	const [dedication, setDedication] = React.useState('');
	const [cutoffWords, setCutoffWords] = React.useState<number>(0);
	const [busy, setBusy] = React.useState(false);
	const [done, setDone] = React.useState<string | null>(null);
	const [error, setError] = React.useState<string | null>(null);

	if (!project || !service) { return null; }

	const exportNow = async () => {
		setBusy(true); setError(null); setDone(null);
		try {
			const html = await buildBetaReaderHtml(project, service.adapter, {
				manuscriptTitle: project.title,
				authorName: author.penName || author.legalName || undefined,
				allowComments,
				dedication: dedication || undefined,
				cutoffWords: cutoffWords > 0 ? cutoffWords : undefined,
			});
			const sel = await getInkwellBridge().saveFileDialog({
				defaultPath: `${project.title}-beta.html`,
				filters: [{ name: 'HTML', extensions: ['html'] }],
			});
			if (sel.canceled || !sel.filePath) { setBusy(false); return; }
			await service.adapter.writeText(sel.filePath, html);
			setDone(sel.filePath);
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(false);
		}
	};

	const reveal = () => { if (done) { getInkwellBridge().showItemInFolder(done); } };

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal beta-reader-modal" onClick={e => e.stopPropagation()}>
				<div className="mh">
					<div className="label">share</div>
					<h2>Beta-reader package</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body">
					<p style={{ color: 'var(--ink-mute)', fontStyle: 'italic', marginTop: 0 }}>
						Exports a single HTML file. Your reader opens it in any browser — no install, no account, no server. If inline comments are on, the reader highlights passages and Inkwell builds a Markdown comment block they paste back into an email.
					</p>

					<label className="opt-row">
						<input type="checkbox" checked={allowComments} onChange={e => setAllowComments(e.target.checked)} />
						<div>
							<div>Allow inline comments</div>
							<div className="sub">Reader can highlight any passage and add a note. Comments accumulate in a corner panel they copy to clipboard at the end.</div>
						</div>
					</label>
					<label className="opt-row">
						<div style={{ flex: 1 }}>
							<div>Dedication (optional)</div>
							<div className="sub">Appears below the title on the cover page.</div>
						</div>
						<input value={dedication} onChange={e => setDedication(e.target.value)}
							placeholder='for M.' style={{ width: 220 }} />
					</label>
					<label className="opt-row">
						<div style={{ flex: 1 }}>
							<div>Word limit (optional)</div>
							<div className="sub">Cut off the export after N words. Useful for "first chapters only" reads. 0 = entire manuscript.</div>
						</div>
						<input type="number" min={0} step={500} value={cutoffWords} onChange={e => setCutoffWords(Number(e.target.value))} style={{ width: 100 }} />
					</label>

					{error && <div className="export-error">Export failed: {error}</div>}
					{done && (
						<div className="export-done">
							Saved to <code>{done}</code> · <button className="btn" onClick={reveal}>Reveal in folder</button>
						</div>
					)}
				</div>
				<div className="modal-footer">
					<div className="spacer" />
					<button className="btn" onClick={onClose}>Close</button>
					<button className="btn primary" disabled={busy} onClick={exportNow}>{busy ? 'Building…' : 'Export beta package'}</button>
				</div>
			</div>
		</div>
	);
}
