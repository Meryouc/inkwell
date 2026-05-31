/*---------------------------------------------------------------------------------------------
 *  Inkwell — prose-layout context.
 *
 *  Holds the writer's font-size and width preferences for the Write view.
 *  Lifted out of WriteViewMonaco so the StatusFooter can render the zoom
 *  controls in the bottom status bar (closer to where Word, Pages, etc.
 *  put theirs) while WriteViewMonaco still consumes the values.
 *
 *  Persists to localStorage so the choice survives restarts.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';

export type ProseWidth = 'narrow' | 'standard' | 'wide' | 'full';
export const PROSE_WIDTHS: ProseWidth[] = ['narrow', 'standard', 'wide', 'full'];

export const PROSE_WIDTH_LABELS: Record<ProseWidth, string> = {
	narrow: 'Narrow',
	standard: 'Standard',
	wide: 'Wide',
	full: 'Full',
};

export const PROSE_FONT_MIN = 12;
export const PROSE_FONT_MAX = 28;

interface ProseLayoutValue {
	fontSize: number;
	width: ProseWidth;
	setFontSize: (size: number) => void;
	setWidth: (width: ProseWidth) => void;
	nudgeFontSize: (delta: number) => void;
	cycleWidth: () => void;
}

const Ctx = React.createContext<ProseLayoutValue | null>(null);

function readInitialFontSize(): number {
	try {
		const v = Number(localStorage.getItem('inkwell.proseFontSize'));
		if (v >= PROSE_FONT_MIN && v <= PROSE_FONT_MAX) { return v; }
	} catch { /* skip */ }
	return 17;
}

function readInitialWidth(): ProseWidth {
	try {
		const v = localStorage.getItem('inkwell.proseWidth');
		if (v === 'narrow' || v === 'standard' || v === 'wide' || v === 'full') { return v; }
	} catch { /* skip */ }
	return 'standard';
}

export function ProseLayoutProvider({ children }: { children: React.ReactNode }) {
	const [fontSize, setFontSizeState] = React.useState<number>(readInitialFontSize);
	const [width, setWidthState] = React.useState<ProseWidth>(readInitialWidth);

	const setFontSize = React.useCallback((size: number) => {
		const clamped = Math.max(PROSE_FONT_MIN, Math.min(PROSE_FONT_MAX, Math.round(size)));
		setFontSizeState(clamped);
		try { localStorage.setItem('inkwell.proseFontSize', String(clamped)); } catch { /* skip */ }
	}, []);

	const setWidth = React.useCallback((w: ProseWidth) => {
		setWidthState(w);
		try { localStorage.setItem('inkwell.proseWidth', w); } catch { /* skip */ }
	}, []);

	const nudgeFontSize = React.useCallback((delta: number) => {
		setFontSizeState(prev => {
			const next = Math.max(PROSE_FONT_MIN, Math.min(PROSE_FONT_MAX, prev + delta));
			try { localStorage.setItem('inkwell.proseFontSize', String(next)); } catch { /* skip */ }
			return next;
		});
	}, []);

	const cycleWidth = React.useCallback(() => {
		setWidthState(prev => {
			const next = PROSE_WIDTHS[(PROSE_WIDTHS.indexOf(prev) + 1) % PROSE_WIDTHS.length];
			try { localStorage.setItem('inkwell.proseWidth', next); } catch { /* skip */ }
			return next;
		});
	}, []);

	const value = React.useMemo<ProseLayoutValue>(() => ({
		fontSize, width, setFontSize, setWidth, nudgeFontSize, cycleWidth,
	}), [fontSize, width, setFontSize, setWidth, nudgeFontSize, cycleWidth]);

	return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useProseLayout(): ProseLayoutValue {
	const v = React.useContext(Ctx);
	if (!v) { throw new Error('useProseLayout: ProseLayoutProvider missing'); }
	return v;
}
