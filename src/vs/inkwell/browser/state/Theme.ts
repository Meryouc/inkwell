/*---------------------------------------------------------------------------------------------
 *  Inkwell — theme management.
 *
 *  Exactly four themes:
 *    cream    (default warm paper — Inkwell signature)
 *    white    (clean white background)
 *    dark     (VS Code-style dark)
 *    amoled   (true black for OLED panels)
 *
 *  Modifiers (cumulative):
 *    dyslexic  (uses OpenDyslexic / fallback)
 *    colorblind (deuteranopia-safe palette swap)
 *--------------------------------------------------------------------------------------------*/

export type ThemeName = 'cream' | 'white' | 'dark' | 'amoled';

export interface ThemeState {
	name: ThemeName;
	dyslexic: boolean;
	colorblind: boolean;
}

const DEFAULT: ThemeState = { name: 'cream', dyslexic: false, colorblind: false };
const STORAGE_KEY = 'inkwell.theme';

export function readTheme(): ThemeState {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) { return DEFAULT; }
		const parsed = JSON.parse(raw) as Partial<ThemeState> & { name?: string };
		// Migrate legacy names — old "paper" → cream, "sepia"/"night" → dark, "oled" → amoled, "contrast" → cream
		let name: ThemeName = DEFAULT.name;
		if (parsed.name === 'cream' || parsed.name === 'white' || parsed.name === 'dark' || parsed.name === 'amoled') {
			name = parsed.name;
		} else if (parsed.name === 'paper' || parsed.name === 'contrast') {
			name = 'cream';
		} else if (parsed.name === 'sepia' || parsed.name === 'night') {
			name = 'dark';
		} else if (parsed.name === 'oled') {
			name = 'amoled';
		}
		return { ...DEFAULT, ...parsed, name };
	} catch { return DEFAULT; }
}

export function writeTheme(t: ThemeState): void {
	try { localStorage.setItem(STORAGE_KEY, JSON.stringify(t)); } catch { /* skip */ }
}

// Hex paper + ink for each theme — keeps the Windows title-bar overlay in sync
// with the React UI palette via the inkwell:set-titlebar-theme IPC.
const THEME_TITLEBAR: Record<ThemeName, { bg: string; fg: string }> = {
	// Keep these in lockstep with the --paper / --ink tokens in inkwell.css.
	cream:  { bg: '#FBF8F1', fg: '#14233A' },
	white:  { bg: '#FFFFFF', fg: '#14141B' },
	dark:   { bg: '#1E1E1E', fg: '#E6E6E6' },
	amoled: { bg: '#000000', fg: '#F0F0F0' },
};

export function applyTheme(t: ThemeState): void {
	const root = document.documentElement;
	root.dataset.theme = t.name;
	root.classList.toggle('ink-dyslexic', t.dyslexic);
	root.classList.toggle('ink-colorblind', t.colorblind);
	writeTheme(t);

	// Push the matching color to the native title-bar overlay so the
	// minimize / maximize / close buttons re-skin with the theme.
	try {
		const palette = THEME_TITLEBAR[t.name];
		const native = (window as unknown as { inkwellNative?: { ipc: { invoke: (c: string, p: unknown) => Promise<unknown> } } }).inkwellNative;
		if (palette && native) {
			native.ipc.invoke('inkwell:set-titlebar-theme', palette).catch(() => { /* skip */ });
		}
	} catch { /* skip */ }
}
