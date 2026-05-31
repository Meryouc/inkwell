/*---------------------------------------------------------------------------------------------
 *  Inkwell — Things-That-Need-Fixing dialog (Brody).
 *
 *  A single project-wide TODO list that aggregates:
 *    - per-scene `fixme:` frontmatter entries (editable inside the scene)
 *    - project-level free entries (the writer adds them here directly)
 *
 *  Used during revision passes — write down the bug, keep writing, fix in
 *  the next pass. Brody's discipline.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { useAppState } from './App.js';
import {
	listAllFixmes, addProjectFixme, deleteProjectFixme, toggleProjectFixme,
	FixmeItem,
} from '../services/fixmeService.js';
import { X } from './icons.js';

export function FixmeDialog({ onClose }: { onClose: () => void }) {
	const { project, service } = useProjectContext();
	const { openScene } = useAppState();
	const [items, setItems] = React.useState<FixmeItem[]>([]);
	const [busy, setBusy] = React.useState(false);
	const [input, setInput] = React.useState('');

	const refresh = React.useCallback(async () => {
		if (!project || !service) { return; }
		setBusy(true);
		try { setItems(await listAllFixmes(project, service)); }
		finally { setBusy(false); }
	}, [project, service]);

	React.useEffect(() => { refresh(); }, [refresh]);

	const add = async () => {
		if (!service || !input.trim()) { return; }
		await addProjectFixme(service, input.trim());
		setInput('');
		await refresh();
	};

	const remove = async (id: string) => {
		if (!service) { return; }
		await deleteProjectFixme(service, id);
		await refresh();
	};

	const toggle = async (id: string) => {
		if (!service || !id.startsWith('project:')) { return; }
		await toggleProjectFixme(service, id);
		await refresh();
	};

	const sceneItems = items.filter(i => i.origin === 'scene');
	const projectItems = items.filter(i => i.origin === 'project');
	const pending = projectItems.filter(i => !i.done);
	const done = projectItems.filter(i => i.done);

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal fixme-modal" onClick={e => e.stopPropagation()}>
				<div className="mh">
					<div className="label">revision</div>
					<h2>Things to fix</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body fixme-body">
					<p style={{ color: 'var(--ink-mute)', fontStyle: 'italic', marginTop: 0 }}>
						Jot fixes as you spot them so you don't lose them. Per-scene items come from each scene's <code>fixme:</code> frontmatter. Project-level items live here.
					</p>

					<div className="fixme-input-row">
						<input
							value={input}
							onChange={e => setInput(e.target.value)}
							onKeyDown={e => { if (e.key === 'Enter') { add(); } }}
							placeholder="Add a fix — e.g. 'Maren's mother appears twice — collapse to one mention'"
						/>
						<button className="btn primary" onClick={add} disabled={!input.trim()}>+ Add</button>
					</div>

					<div className="fixme-section">
						<div className="fixme-section-h">Project-level ({pending.length} pending)</div>
						{busy && pending.length === 0 && <div style={{ color: 'var(--ink-mute)', fontStyle: 'italic' }}>Loading…</div>}
						{!busy && pending.length === 0 && <div style={{ color: 'var(--ink-faint)', fontStyle: 'italic' }}>No project-level fixes pending.</div>}
						{pending.map(i => (
							<div key={i.id} className="fixme-row">
								<input type="checkbox" checked={false} onChange={() => toggle(i.id)} />
								<div className="fixme-text">{i.text}</div>
								<div className="fixme-meta">{i.createdAt ? new Date(i.createdAt).toLocaleDateString() : ''}</div>
								<button className="btn ghost" onClick={() => remove(i.id)}>×</button>
							</div>
						))}
					</div>

					{sceneItems.length > 0 && (
						<div className="fixme-section">
							<div className="fixme-section-h">In scenes ({sceneItems.length})</div>
							{sceneItems.map(i => (
								<div key={i.id} className="fixme-row fixme-row-scene">
									<div className="fixme-text">{i.text}</div>
									<button className="echo-jump" onClick={() => i.scenePath && openScene(i.scenePath)}>
										{i.sceneTitle}
									</button>
								</div>
							))}
						</div>
					)}

					{done.length > 0 && (
						<div className="fixme-section">
							<div className="fixme-section-h">Done ({done.length})</div>
							{done.map(i => (
								<div key={i.id} className="fixme-row fixme-row-done">
									<input type="checkbox" checked={true} onChange={() => toggle(i.id)} />
									<div className="fixme-text">{i.text}</div>
									<button className="btn ghost" onClick={() => remove(i.id)}>×</button>
								</div>
							))}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
