/*---------------------------------------------------------------------------------------------
 *  Inkwell — wellness daemon (M18).
 *
 *  Tracks continuous focus on the editor and surfaces a gentle "stretch"
 *  overlay every 90 minutes when anti-doomscroll is on. Dismissable.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { readWellness, COMPASSION_QUOTES } from '../state/Wellness.js';

const STRETCH_AFTER_MS = 90 * 60 * 1000;

export function WellnessDaemon() {
	const [showStretch, setShowStretch] = React.useState(false);
	const [quote] = React.useState(() => COMPASSION_QUOTES[Math.floor(Math.random() * COMPASSION_QUOTES.length)]);
	const lastBreak = React.useRef<number>(Date.now());

	React.useEffect(() => {
		const id = window.setInterval(() => {
			const w = readWellness();
			if (!w.antiDoomscroll) { lastBreak.current = Date.now(); return; }
			if (Date.now() - lastBreak.current > STRETCH_AFTER_MS && !showStretch) {
				setShowStretch(true);
			}
		}, 60_000);
		const onActivity = () => { /* don't reset on activity — we WANT the break prompt */ };
		document.addEventListener('mousemove', onActivity);
		return () => { window.clearInterval(id); document.removeEventListener('mousemove', onActivity); };
	}, [showStretch]);

	if (!showStretch) { return null; }
	return (
		<div className="wellness-overlay" onClick={() => { setShowStretch(false); lastBreak.current = Date.now(); }}>
			<div className="wellness-card" onClick={e => e.stopPropagation()}>
				<div className="wellness-h">90 minutes.</div>
				<p>Look up from the page for a moment. Stretch your shoulders. Drink some water.</p>
				<blockquote>"{quote.q}"<cite>— {quote.a}</cite></blockquote>
				<div className="wellness-actions">
					<button className="btn" onClick={() => { setShowStretch(false); lastBreak.current = Date.now() - STRETCH_AFTER_MS + 10 * 60_000; }}>Just 10 more minutes</button>
					<button className="btn primary" onClick={() => { setShowStretch(false); lastBreak.current = Date.now(); }}>I'll take a break</button>
				</div>
			</div>
		</div>
	);
}
