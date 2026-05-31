/*---------------------------------------------------------------------------------------------
 *  Inkwell — Cut-scene gallery.
 *
 *  Browse every passage Inkwell stashed when the writer deleted >500 words.
 *  Lets them re-read severed material, restore it as a variant of the original
 *  scene, or dismiss it permanently.
 *
 *  This finishes the lost-work loop: stashing was implemented; this is the
 *  surface for browsing the freezer (the report's "scene freezer" need).
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { useAppState } from './App.js';
import { listRecoveries, dismissRecovery, RecoveryItem } from '../services/lostWorkService.js';
import { X } from './icons.js';
import { confirm } from './Dialogs.js';

export function CutSceneGallery({ onClose }: { onClose: () => void }) {
	const { service, projectPath } = useProjectContext();
	const { openScene } = useAppState();
	const [items, setItems] = React.useState<RecoveryItem[]>([]);
	const [preview, setPreview] = React.useState<{ item: RecoveryItem; body: string } | null>(null);
	const [busy, setBusy] = React.useState(false);

	const refresh = React.useCallback(async () => {
		if (!service || !projectPath) { return; }
		setItems(await listRecoveries(service.adapter, projectPath));
	}, [service, projectPath]);

	React.useEffect(() => { refresh(); }, [refresh]);

	const openPreview = async (it: RecoveryItem) => {
		if (!service) { return; }
		try {
			const body = await service.adapter.readText(it.beforeBodyPath);
			setPreview({ item: it, body });
		} catch { /* skip */ }
	};

	const restoreAsVariant = async (it: RecoveryItem) => {
		if (!service || !projectPath) { return; }
		setBusy(true);
		try {
			const body = await service.adapter.readText(it.beforeBodyPath);
			const stamp = new Date(it.deletedAt).toISOString().slice(0, 10);
			const variantName = `cut-${stamp}`;
			const fa = service.adapter;
			const sceneDir = fa.dirname(it.scenePath);
			const sceneFile = fa.basename(it.scenePath);
			const variantsDir = fa.join(sceneDir, '_variants', sceneFile.replace(/\.md$/, ''));
			await fa.mkdir(variantsDir);
			let variantPath = fa.join(variantsDir, `${variantName}.md`);
			let suffix = 2;
			while (await fa.exists(variantPath)) {
				variantPath = fa.join(variantsDir, `${variantName}-${suffix++}.md`);
			}
			await fa.writeText(variantPath, body);
			await dismissRecovery(service.adapter, projectPath, it.id);
			await refresh();
			openScene(it.scenePath);
		} finally {
			setBusy(false);
			setPreview(null);
		}
	};

	const drop = async (it: RecoveryItem) => {
		if (!service || !projectPath) { return; }
		if (!await confirm('Permanently delete this cut passage? Cannot be undone.', { confirmLabel: 'Delete', danger: true })) { return; }
		await dismissRecovery(service.adapter, projectPath, it.id);
		await refresh();
		if (preview?.item.id === it.id) { setPreview(null); }
	};

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal cut-scene-modal" onClick={e => e.stopPropagation()}>
				<div className="mh">
					<div className="label">freezer</div>
					<h2>Cut scenes</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body cut-scene-body">
					<p style={{ color: 'var(--ink-mute)', fontStyle: 'italic', marginTop: 0 }}>
						Anything you deleted in chunks of 500+ words sits here for two weeks. Restore as a scene variant if you change your mind.
					</p>

					{items.length === 0 && (
						<div style={{ color: 'var(--ok-sage)', fontStyle: 'italic', padding: '24px 0' }}>
							Nothing in the freezer. ✓
						</div>
					)}

					<div className="cut-scene-grid">
						<div className="cut-scene-list">
							{items.map(it => {
								const sceneTitle = it.scenePath.split(/[\\/]/).pop()?.replace(/\.md$/, '') ?? '';
								const lostWords = it.beforeWords - it.afterWords;
								return (
									<button key={it.id}
										className={'cut-scene-item' + (preview?.item.id === it.id ? ' active' : '')}
										onClick={() => openPreview(it)}>
										<div className="cut-scene-item-h">
											<strong>{sceneTitle}</strong>
											<span className="cut-scene-words">−{lostWords.toLocaleString()}w</span>
										</div>
										<div className="cut-scene-when">{new Date(it.deletedAt).toLocaleString()}</div>
									</button>
								);
							})}
						</div>
						<div className="cut-scene-preview">
							{!preview && items.length > 0 && (
								<div style={{ color: 'var(--ink-faint)', fontStyle: 'italic' }}>Pick a cut to preview.</div>
							)}
							{preview && (
								<>
									<div className="cut-scene-preview-actions">
										<button className="btn primary" onClick={() => restoreAsVariant(preview.item)} disabled={busy}>
											Restore as variant
										</button>
										<button className="btn ghost" onClick={() => drop(preview.item)} disabled={busy}>
											Drop permanently
										</button>
									</div>
									<div className="cut-scene-prose">
										{preview.body.split(/\n\n+/).map((p, i) => <p key={i}>{p}</p>)}
									</div>
								</>
							)}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
