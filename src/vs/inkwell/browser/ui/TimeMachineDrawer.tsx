/*---------------------------------------------------------------------------------------------
 *  Inkwell — paragraph time machine drawer (M11).
 *
 *  Opened from the editor for a selected paragraph. Lists every prior version
 *  found across project snapshots, ordered newest-first. Per-version Restore
 *  button writes the chosen text back to the live scene.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { findParagraphHistory, restoreParagraph, ParagraphVersion } from '../services/timeMachineService.js';
import { X } from './icons.js';
import { confirm } from './Dialogs.js';

interface Props {
	scenePath: string;
	paragraphText: string;
	onClose: () => void;
	onRestored?: () => void;
}

export function TimeMachineDrawer({ scenePath, paragraphText, onClose, onRestored }: Props) {
	const { service } = useProjectContext();
	const [versions, setVersions] = React.useState<ParagraphVersion[]>([]);
	const [loading, setLoading] = React.useState(true);
	const [error, setError] = React.useState<string | null>(null);

	React.useEffect(() => {
		if (!service) { return; }
		(async () => {
			setLoading(true);
			try { setVersions(await findParagraphHistory(service, scenePath, paragraphText)); }
			catch (e) { setError(e instanceof Error ? e.message : String(e)); }
			finally { setLoading(false); }
		})();
	}, [service, scenePath, paragraphText]);

	const onRestore = async (v: ParagraphVersion) => {
		if (!service) { return; }
		if (!await confirm('Replace the current paragraph with this version?', { confirmLabel: 'Replace' })) { return; }
		try {
			await restoreParagraph(service, scenePath, paragraphText, v.text);
			onRestored?.();
			onClose();
		} catch (e) { setError(e instanceof Error ? e.message : String(e)); }
	};

	return (
		<div className="tm-drawer" onClick={e => e.stopPropagation()}>
			<div className="tm-h">
				<div>
					<div className="label">Time machine</div>
					<div className="sub">{versions.length} prior version{versions.length === 1 ? '' : 's'}</div>
				</div>
				<div className="spacer" />
				<button className="x" onClick={onClose}><X size={14} /></button>
			</div>

			<div className="tm-current">
				<div className="tm-current-label">Current</div>
				<div className="tm-current-text">{paragraphText.replace(/<!--¶id:[a-z0-9]+-->/, '').trim()}</div>
			</div>

			<div className="tm-list">
				{loading && <div className="tm-state">Searching snapshots…</div>}
				{error && <div className="tm-state error">{error}</div>}
				{!loading && !error && versions.length === 0 && (
					<div className="tm-state">
						No prior versions found.
						<div className="tm-hint">
							Snapshots are made manually from the footer's <em>Drafts</em> button. Take a snapshot before a big revision to enable history here.
						</div>
					</div>
				)}
				{versions.map((v, i) => (
					<div key={i} className="tm-version">
						<div className="tm-meta">
							<span className="snap-name">{v.snapshotName}</span>
							{v.createdAt && <span className="when">· {new Date(v.createdAt).toLocaleString()}</span>}
							<span className={'match ' + v.matchKind}>
								{v.matchKind === 'id' ? 'exact match' : `${Math.round(v.similarity * 100)}% similar`}
							</span>
						</div>
						<div className="tm-text">{v.text}</div>
						<div className="tm-actions">
							<button className="btn ghost" onClick={() => navigator.clipboard?.writeText(v.text)}>Copy</button>
							<button className="btn primary" onClick={() => onRestore(v)}>Restore</button>
						</div>
					</div>
				))}
			</div>
		</div>
	);
}
