/*---------------------------------------------------------------------------------------------
 *  Inkwell - project Trash and restore.
 *
 *  Author content moved aside by delete operations remains available here.
 *  Restore is conservative: an existing destination is never overwritten.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { listTrash, restoreTrashEntry, type TrashEntry } from '../services/trashService.js';
import { restoreDraftRecord } from '../services/draftsService.js';
import { X } from './icons.js';
import { confirm } from './Dialogs.js';

export function TrashDialog({ onClose }: { onClose: () => void }) {
	const { service, reload } = useProjectContext();
	const [items, setItems] = React.useState<TrashEntry[]>([]);
	const [busy, setBusy] = React.useState<string | null>(null);
	const [error, setError] = React.useState<string | null>(null);

	const refresh = React.useCallback(async () => {
		if (service) { setItems(await listTrash(service.adapter, service.projectRoot)); }
	}, [service]);

	React.useEffect(() => { void refresh(); }, [refresh]);

	const restore = async (item: TrashEntry) => {
		if (!service) { return; }
		const filename = service.adapter.basename(item.originalPath);
		if (!await confirm(`Restore "${filename}" to its original location?`, { confirmLabel: 'Restore' })) { return; }
		setBusy(item.id);
		setError(null);
		try {
			await restoreTrashEntry(service.adapter, service.projectRoot, item);
			if (item.kind === 'draft' && item.draft) { await restoreDraftRecord(service, item.draft); }
			await reload();
			await refresh();
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(null);
		}
	};

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal trash-modal" onClick={event => event.stopPropagation()}>
				<div className="mh">
					<div className="label">Recovery</div>
					<h2>Trash &amp; restore</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body trash-body">
					<p className="trash-intro">
						Deleted scenes, codex entries, and drafts remain here. Restore never overwrites content already present at the original location.
					</p>
					{error && <div className="ai-error">{error}</div>}
					{items.length === 0 ? (
						<div className="trash-empty">Trash is empty.</div>
					) : (
						<ul className="trash-list">
							{items.map(item => (
								<li key={item.id}>
									<div className="trash-item-main">
										<div className="trash-name">{service?.adapter.basename(item.originalPath)}</div>
										<div className="trash-meta">
											{item.kind === 'draft' ? 'Draft' : 'Author content'} · deleted {new Date(item.deletedAt).toLocaleString()}
										</div>
										<div className="trash-path" title={item.originalPath}>{item.originalPath}</div>
									</div>
									<button className="btn ghost" disabled={busy !== null} onClick={() => restore(item)}>
										{busy === item.id ? 'Restoring...' : 'Restore'}
									</button>
								</li>
							))}
						</ul>
					)}
				</div>
			</div>
		</div>
	);
}
