/*---------------------------------------------------------------------------------------------
 *  Inkwell — export dialog (M17).
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { getInkwellBridge } from '../services/inkwellBridge.js';
import { exportProject, ExportFormat, PrintStyle, TrimSize, ChapterStyle } from '../services/exportService.js';
import { readAuthor, shunnHeaderLines } from '../state/AuthorIdentity.js';
import { X } from './icons.js';

const FORMATS: Array<{ id: ExportFormat; label: string; ext: string; tip: string }> = [
	{ id: 'rtf', label: 'Word RTF', ext: 'rtf', tip: 'Opens in Word, Pages, and LibreOffice. Proof before submitting.' },
	{ id: 'pdf', label: 'PDF', ext: 'pdf', tip: 'PDF layout output. Proof margins and pagination before printing or submitting.' },
	{ id: 'epub', label: 'EPUB', ext: 'epub', tip: 'E-reader output. Proof in the target reading app before distributing.' },
	{ id: 'html', label: 'HTML', ext: 'html', tip: 'Single self-contained page. Open in any browser.' },
	{ id: 'md', label: 'Markdown', ext: 'md', tip: 'Concatenated markdown with chapter/scene headings.' },
	{ id: 'txt', label: 'Plain text', ext: 'txt', tip: 'No formatting. Useful for raw word-count tools.' },
	{ id: 'agent-package', label: 'Agent preparation ZIP', ext: 'zip', tip: 'Working query, synopsis, and sample package. Review every file before sending.' },
];

const CONTEST_PRESETS = [
	{ id: 'none', label: 'Generic manuscript format', note: '12pt Times, double-spaced, 1″ margins.' },
	{ id: 'sfwa', label: 'Shunn modern manuscript layout', note: 'Name and address top-left, approximate word count top-right, running header, and "#" scene breaks. Confirm the recipient\'s current requirements before submitting. Author identity comes from Settings → Author identity.' },
];

export function ExportDialog({ onClose }: { onClose: () => void }) {
	const { project, service } = useProjectContext();
	const [format, setFormat] = React.useState<ExportFormat>('rtf');
	const [manuscriptFormat, setManuscriptFormat] = React.useState(true);
	const [contestPreset, setContestPreset] = React.useState<string>('none');
	const [printStyle, setPrintStyle] = React.useState<PrintStyle | ''>('');
	const [trimSize, setTrimSize] = React.useState<TrimSize>('6x9');
	const [chapterStyle, setChapterStyle] = React.useState<ChapterStyle>('drop-cap');
	const [dedication, setDedication] = React.useState('');
	const [alsoBy, setAlsoBy] = React.useState('');
	const [aboutAuthor, setAboutAuthor] = React.useState('');
	const [busy, setBusy] = React.useState(false);
	const [error, setError] = React.useState<string | null>(null);
	const [done, setDone] = React.useState<string | null>(null);

	if (!project || !service) { return null; }

	const onExport = async () => {
		setBusy(true); setError(null); setDone(null);
		try {
			const fmtMeta = FORMATS.find(f => f.id === format)!;
			const sel = await getInkwellBridge().saveFileDialog({
				defaultPath: `${project.title}.${fmtMeta.ext}`,
				filters: [{ name: fmtMeta.label, extensions: [fmtMeta.ext] }],
			});
			if (sel.canceled || !sel.filePath) { setBusy(false); return; }
			const authorHeader = shunnHeaderLines(readAuthor());
			await exportProject(project, service.adapter, sel.filePath, {
				format, includeFrontMatter: false, manuscriptFormat,
				contestPreset: (contestPreset === 'none' ? undefined : contestPreset) as never,
				authorHeader,
				printStyle: printStyle || undefined,
				trimSize: printStyle ? trimSize : undefined,
				chapterStyle: printStyle ? chapterStyle : undefined,
				frontMatter: printStyle ? {
					dedication: dedication || undefined,
					alsoBy: alsoBy || undefined,
				} : undefined,
				backMatter: printStyle ? {
					aboutAuthor: aboutAuthor || undefined,
				} : undefined,
			});
			setDone(sel.filePath);
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(false);
		}
	};

	const onReveal = () => {
		if (done) { getInkwellBridge().showItemInFolder(done); }
	};

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560 }}>
				<div className="mh">
					<div className="label">Export</div>
					<h2>{project.title}</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body">
					<div className="export-formats">
						{FORMATS.map(f => (
							<label key={f.id} className={'export-format' + (format === f.id ? ' on' : '')}>
								<input type="radio" name="fmt" checked={format === f.id} onChange={() => setFormat(f.id)} />
								<div>
									<div className="export-format-label">{f.label}</div>
									<div className="export-format-tip">{f.tip}</div>
								</div>
							</label>
						))}
					</div>
					<label className="export-opt">
						<input type="checkbox" checked={manuscriptFormat} onChange={e => setManuscriptFormat(e.target.checked)} />
						Manuscript format (12pt Times, double-spaced, 1″ margins). Recommended for agent submissions.
					</label>

					<div className="export-section-h">Contest / venue preset</div>
					<select className="contest-select" value={contestPreset} onChange={e => setContestPreset(e.target.value)}>
						{CONTEST_PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
					</select>
					<div className="contest-note">
						{CONTEST_PRESETS.find(p => p.id === contestPreset)?.note}
					</div>

					<div className="export-section-h">Print formatting (HTML / PDF only)</div>
					<select className="contest-select" value={printStyle} onChange={e => setPrintStyle(e.target.value as PrintStyle | '')}>
						<option value="">No print styling (manuscript format only)</option>
						<option value="standard">Standard novel</option>
						<option value="classic-novel">Classic novel (Garamond, * * *)</option>
						<option value="literary">Literary (Crimson Pro)</option>
						<option value="mass-market">Mass-market</option>
					</select>
					{printStyle && (
						<>
							<div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
								<label style={{ flex: 1 }}>
									<div className="sub">Trim size</div>
									<select value={trimSize} onChange={e => setTrimSize(e.target.value as TrimSize)} style={{ width: '100%' }}>
										<option value="5x8">5″ × 8″</option>
										<option value="5.5x8.5">5.5″ × 8.5″</option>
										<option value="6x9">6″ × 9″ (most common)</option>
										<option value="a5">A5 (148 × 210 mm)</option>
									</select>
								</label>
								<label style={{ flex: 1 }}>
									<div className="sub">Chapter style</div>
									<select value={chapterStyle} onChange={e => setChapterStyle(e.target.value as ChapterStyle)} style={{ width: '100%' }}>
										<option value="plain">Plain</option>
										<option value="drop-cap">Drop-cap on first paragraph</option>
										<option value="ornament">Ornament scene breaks</option>
										<option value="flourish">Flourish above chapter title</option>
									</select>
								</label>
							</div>
							<div style={{ marginTop: 10 }}>
								<div className="sub">Dedication (optional)</div>
								<input value={dedication} onChange={e => setDedication(e.target.value)}
									placeholder='for M.' style={{ width: '100%', marginTop: 4 }} />
							</div>
							<div style={{ marginTop: 10 }}>
								<div className="sub">Also by this author (one per line)</div>
								<textarea value={alsoBy} onChange={e => setAlsoBy(e.target.value)} rows={3}
									placeholder={'The First Book\nThe Second Book'}
									style={{ width: '100%', marginTop: 4, fontFamily: 'var(--serif)', fontSize: 12 }} />
							</div>
							<div style={{ marginTop: 10 }}>
								<div className="sub">About the author (optional)</div>
								<textarea value={aboutAuthor} onChange={e => setAboutAuthor(e.target.value)} rows={3}
									placeholder="Short bio paragraph that appears at the back of the book."
									style={{ width: '100%', marginTop: 4, fontFamily: 'var(--serif)', fontSize: 12 }} />
							</div>
						</>
					)}

					{error && <div className="export-error">Export failed: {error}</div>}
					{done && (
						<div className="export-done">
							Saved to <code>{done}</code>
							<button className="btn ghost" onClick={onReveal}>Reveal in folder</button>
						</div>
					)}
				</div>
				<div className="modal-footer">
					<div className="spacer" />
					<button className="btn" onClick={onClose}>Close</button>
					<button className="btn primary" onClick={onExport} disabled={busy}>
						{busy ? 'Exporting…' : 'Export'}
					</button>
				</div>
			</div>
		</div>
	);
}
