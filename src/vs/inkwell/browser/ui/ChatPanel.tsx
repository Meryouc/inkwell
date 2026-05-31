/*---------------------------------------------------------------------------------------------
 *  Inkwell — chat workshop side panel.
 *
 *  Lives inside the .app grid as a third column (mirror of the left sidebar).
 *  Open/close is fully under user control — there is no click-outside auto-close.
 *  Resizable from a left-edge handle.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { ChatView } from './modes/ChatView.js';
import { X } from './icons.js';
import { useAppState } from './App.js';

export function ChatPanel() {
	const { state, toggleChat, setChatWidth } = useAppState();
	const open = state.chatOpen;
	const ref = React.useRef<HTMLElement>(null);
	const [resizing, setResizing] = React.useState(false);

	const onResizeStart = React.useCallback((e: React.PointerEvent) => {
		e.preventDefault();
		setResizing(true);
		const startX = e.clientX;
		const startW = state.chatWidth;
		const handleMove = (ev: PointerEvent) => {
			// Dragging left grows the panel (it's on the right edge of the window).
			setChatWidth(startW + (startX - ev.clientX));
		};
		const handleUp = () => {
			setResizing(false);
			window.removeEventListener('pointermove', handleMove);
			window.removeEventListener('pointerup', handleUp);
		};
		window.addEventListener('pointermove', handleMove);
		window.addEventListener('pointerup', handleUp);
	}, [state.chatWidth, setChatWidth]);

	if (!open) { return null; }

	return (
		<aside ref={ref} className={'chat-panel' + (resizing ? ' resizing' : '')}>
			<div className="chat-panel-resize" onPointerDown={onResizeStart} aria-hidden="true" />
			<header className="chat-panel-h">
				<div className="chat-panel-title">Workshop</div>
				<button className="chat-panel-close" onClick={toggleChat} aria-label="Close chat panel" title="Close chat panel">
					<X size={14} />
				</button>
			</header>
			<div className="chat-panel-body">
				<ChatView />
			</div>
		</aside>
	);
}
