/*---------------------------------------------------------------------------------------------
 *  Inkwell — splash screen.
 *
 *  Shows on initial app open while the project loads. Auto-fades when project
 *  data becomes available or after a 2-second floor (to avoid jarring flash).
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';

export function SplashScreen() {
	return (
		<div className="splash">
			<svg width="120" height="120" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className="splash-nib">
				<path d="M20 4 C 16 4, 8 8, 5 14 L 4 18 L 4.5 19.5 L 6 20 L 10 19 C 16 16, 20 8, 20 4 Z" />
				<path d="M5.5 16.5 L 9 13" />
			</svg>
			<div className="splash-title">Inkwell</div>
			<div className="splash-sub">A writing environment for novelists</div>
		</div>
	);
}
