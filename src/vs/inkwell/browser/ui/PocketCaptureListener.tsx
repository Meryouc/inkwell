/*---------------------------------------------------------------------------------------------
 *  Inkwell — Pocket capture listener (M19).
 *
 *  Registers a global hotkey (Ctrl+Shift+I / Cmd+Shift+I) via main process.
 *  When fired, focuses the app and opens a small modal to capture a snippet.
 *  Snippet is appended to notes/inbox.md of the active project.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { getInkwellBridge } from '../services/inkwellBridge.js';

export function PocketCaptureListener() {
	const { service } = useProjectContext();
	const [open, setOpen] = React.useState(false);
	const [text, setText] = React.useState('');
	const taRef = React.useRef<HTMLTextAreaElement>(null);

	React.useEffect(() => {
		const bridge = getInkwellBridge();
		const isMac = navigator.platform.toLowerCase().includes('mac');
		const accel = isMac ? 'Cmd+Shift+I' : 'Ctrl+Shift+I';
		bridge.registerGlobalHotkey(accel, 'capture').catch(() => { /* skip */ });

		const off = bridge.on('inkwell:hotkey-fired', payload => {
			const p = payload as { payloadId?: string };
			if (p.payloadId === 'capture') {
				setOpen(true);
				setTimeout(() => taRef.current?.focus(), 50);
			}
		});
		return () => { off(); };
	}, []);

	const onCancel = () => { setOpen(false); setText(''); };

	const onSave = async () => {
		if (!service || !text.trim()) { onCancel(); return; }
		try {
			await service.appendToInbox(text.trim());
		} catch (e) { console.error('capture save', e); }
		onCancel();
	};

	const onKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
		if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); onSave(); }
	};

	if (!open) { return null; }

	return (
		<div className="modal-veil" onClick={onCancel}>
			<div className="capture-modal" onClick={e => e.stopPropagation()}>
				<div className="capture-h">Quick capture</div>
				<div className="capture-sub">Drop a fragment, an overheard line, or an idea. Saved to <code>notes/inbox.md</code>.</div>
				<textarea
					ref={taRef}
					value={text}
					onChange={e => setText(e.target.value)}
					onKeyDown={onKeyDown}
					rows={6}
					placeholder={'"Edrin\'s smile makes a sound — like paper unfolding."'}
				/>
				<div className="capture-footer">
					<span className="capture-hint">⌘+Enter to save · Esc to cancel</span>
					<div className="spacer" />
					<button className="btn" onClick={onCancel}>Cancel</button>
					<button className="btn primary" onClick={onSave}>Save</button>
				</div>
			</div>
		</div>
	);
}
