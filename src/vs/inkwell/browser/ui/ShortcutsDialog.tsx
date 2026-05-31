/*---------------------------------------------------------------------------------------------
 *  Inkwell — keyboard shortcuts help.
 *
 *  Opens via ? (or Cmd/Ctrl+/). Lists every shortcut. Read-only — true
 *  customization (M21 stretch goal) waits for a real keybinding service.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { X } from './icons.js';

const SHORTCUTS: Array<{ keys: string; desc: string; group: string }> = [
	{ group: 'Navigation', keys: '⌘P / Ctrl+P', desc: 'Command palette' },
	{ group: 'Navigation', keys: '⌘K / Ctrl+K', desc: 'Focus the search box' },
	{ group: 'Navigation', keys: '?', desc: 'Open this shortcut list' },
	{ group: 'Writing', keys: '⌘S / Ctrl+S', desc: 'Force-save (auto-save already runs every keystroke)' },
	{ group: 'Writing', keys: 'Tab', desc: 'Next sentence (sentence-mode only)' },
	{ group: 'Writing', keys: 'Shift+Tab', desc: 'Previous sentence (sentence-mode only)' },
	{ group: 'Writing', keys: '⌘⇧M / Ctrl+Shift+M', desc: 'Mark sentence as awkward (during read-aloud)' },
	{ group: 'Writing', keys: 'Right-click ¶', desc: 'Open time machine for that paragraph' },
	{ group: 'Capture', keys: '⌃⇧I (global)', desc: 'Quick-capture window from anywhere' },
	{ group: 'Capture', keys: '⌘↵ / Ctrl+Enter', desc: 'Save quick-capture' },
	{ group: 'Capture', keys: 'Esc', desc: 'Cancel quick-capture / close dialog' },
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
	const grouped = new Map<string, typeof SHORTCUTS>();
	for (const s of SHORTCUTS) {
		const arr = grouped.get(s.group) ?? [];
		arr.push(s);
		grouped.set(s.group, arr);
	}
	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 540 }}>
				<div className="mh">
					<div className="label">Reference</div>
					<h2>Keyboard shortcuts</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body">
					{[...grouped.entries()].map(([group, list]) => (
						<div key={group} className="shortcut-group">
							<div className="shortcut-group-h">{group}</div>
							{list.map((s, i) => (
								<div key={i} className="shortcut-row">
									<span className="shortcut-keys"><span className="kbd">{s.keys}</span></span>
									<span className="shortcut-desc">{s.desc}</span>
								</div>
							))}
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
