/*---------------------------------------------------------------------------------------------
 *  Inkwell — About dialog.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { X, Nib } from './icons.js';
import { getInkwellBridge } from '../services/inkwellBridge.js';

export function AboutDialog({ onClose }: { onClose: () => void }) {
	const openUrl = (url: string) => getInkwellBridge().openExternal(url);
	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal about-modal" onClick={e => e.stopPropagation()}>
				<div className="mh">
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body about-body">
					<div className="about-nib"><Nib size={56} /></div>
					<h1>Inkwell</h1>
					<div className="about-sub">A writing environment for novelists.</div>
					<div className="about-version">version 0.1 · MIT license</div>
					<p className="about-blurb">
						Inkwell is built on the Code – OSS engine. The renderer is rewritten from scratch
						to put the manuscript, codex, and craft at the center — no extensions, no tabs,
						no IDE clutter. Your work lives as plain Markdown on disk, yours forever.
					</p>
					<div className="about-links">
						<a href="#" onClick={e => { e.preventDefault(); openUrl('https://inkwell.app'); }}>inkwell.app</a>
						<span>·</span>
						<a href="#" onClick={e => { e.preventDefault(); openUrl('https://github.com/inkwell/inkwell'); }}>GitHub</a>
						<span>·</span>
						<a href="#" onClick={e => { e.preventDefault(); openUrl('https://inkwell.app/docs'); }}>Docs</a>
					</div>
					<div className="about-credits">
						Built on Code – OSS · Monaco · React · esbuild. Quotes from Hemingway, Lamott, Le Guin,
						Pratchett, Allende, and many others have shaped the tone.
					</div>
				</div>
			</div>
		</div>
	);
}
