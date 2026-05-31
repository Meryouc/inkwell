/*---------------------------------------------------------------------------------------------
 *  Inkwell — Monaco editor wrapper.
 *
 *  Mounts the standalone Monaco editor (the engine behind VS Code itself) as
 *  an alternative writing surface to the contentEditable shell. Enabled via
 *  the "Editor engine: Monaco" toggle in Settings.
 *
 *  Wins over contentEditable:
 *    - Proper undo/redo with history coalescing
 *    - Multi-cursor (Alt+click) — rename a character across a scene at once
 *    - Find/Replace dialog (Ctrl/Cmd+F)
 *    - Reliable selection on long documents
 *    - Decoration / marker API — used by the Hunspell spellcheck layer
 *    - Keyboard-friendly word/line navigation
 *
 *  Disables what isn't wanted for prose:
 *    - Line numbers, glyph margin, minimap
 *    - Folding, indent guides, language servers
 *
 *  The editor exposes a small imperative ref so React components can drive it.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import { computeMarkdownDecorations } from '../services/markdownDecorations.js';

// Monaco has many Web Worker integrations for IntelliSense - we do not need any
// of them for prose. Stub the environment so it does not try to spawn workers.
if (typeof window !== 'undefined' && !window.MonacoEnvironment) {
	window.MonacoEnvironment = {
		getWorker: () => {
			// Prose doesn't need language workers. Return a no-op worker so Monaco
			// doesn't crash. A null/undefined return makes Monaco throw on some paths.
			const blob = new Blob([''], { type: 'application/javascript' });
			return new Worker(URL.createObjectURL(blob));
		},
	};
}

export interface MonacoEditorHandle {
	getValue(): string;
	setValue(text: string): void;
	focus(): void;
	getEditor(): monaco.editor.IStandaloneCodeEditor | null;
	addMarkers(owner: string, markers: monaco.editor.IMarkerData[]): void;
	getModel(): monaco.editor.ITextModel | null;
}

interface Props {
	initialValue: string;
	onChange?: (value: string) => void;
	onCursorChange?: (line: number, column: number) => void;
	theme?: 'cream' | 'white' | 'dark' | 'amoled';
	wordWrap?: boolean;
	readOnly?: boolean;
	className?: string;
	style?: React.CSSProperties;
	/** Body font size in pixels. Line height scales with it (~1.65 ratio). */
	fontSize?: number;
	/** When true, applies inline markdown decorations (bold, italic, code, headings). */
	renderMarkdown?: boolean;
}

// ─── Inkwell themes for Monaco ─────────────────────────────────────

function defineInkwellThemes(): void {
	monaco.editor.defineTheme('inkwell-cream', {
		base: 'vs',
		inherit: true,
		rules: [],
		colors: {
			'editor.background': '#FBF8F1',
			'editor.foreground': '#1B2A41',
			'editorCursor.foreground': '#997B4C',
			'editor.lineHighlightBackground': '#F4EFE3',
			'editor.selectionBackground': '#E8D9B8',
			'editor.inactiveSelectionBackground': '#ECE5D3',
			'editorWhitespace.foreground': '#D8CCAE',
		},
	});
	monaco.editor.defineTheme('inkwell-white', {
		base: 'vs',
		inherit: true,
		rules: [],
		colors: {
			'editor.background': '#FFFFFF',
			'editor.foreground': '#1A1A1F',
			'editorCursor.foreground': '#7A6020',
			'editor.lineHighlightBackground': '#F5F5F7',
			'editor.selectionBackground': '#E8DDC0',
		},
	});
	monaco.editor.defineTheme('inkwell-dark', {
		base: 'vs-dark',
		inherit: true,
		rules: [],
		colors: {
			'editor.background': '#1E1E1E',
			'editor.foreground': '#D4D4D4',
			'editorCursor.foreground': '#DCDCAA',
			'editor.lineHighlightBackground': '#252526',
			'editor.selectionBackground': '#3A3A2E',
		},
	});
	monaco.editor.defineTheme('inkwell-amoled', {
		base: 'vs-dark',
		inherit: true,
		rules: [],
		colors: {
			'editor.background': '#000000',
			'editor.foreground': '#E8E8E8',
			'editorCursor.foreground': '#D4AF6A',
			'editor.lineHighlightBackground': '#0A0A0A',
			'editor.selectionBackground': '#2A2316',
		},
	});
}

let themesDefined = false;
function ensureThemes(): void {
	if (!themesDefined) { defineInkwellThemes(); themesDefined = true; }
}

export const MonacoEditor = React.forwardRef<MonacoEditorHandle, Props>(function MonacoEditor(props, ref) {
	const containerRef = React.useRef<HTMLDivElement>(null);
	const editorRef = React.useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
	const onChangeRef = React.useRef(props.onChange);
	const onCursorChangeRef = React.useRef(props.onCursorChange);
	onChangeRef.current = props.onChange;
	onCursorChangeRef.current = props.onCursorChange;
	// Set true around a programmatic setValue. Belt-and-suspenders against the
	// onChange pipeline thinking the scene swap is a user edit.
	const programmaticSwapRef = React.useRef(false);

	// Imperative handle
	React.useImperativeHandle(ref, () => ({
		getValue: () => editorRef.current?.getValue() ?? '',
		setValue: (text: string) => {
			const ed = editorRef.current;
			if (!ed) { return; }
			const model = ed.getModel();
			if (!model) { return; }
			if (model.getValue() === text) { return; }
			const t0 = performance.now();
			// model.setValue (not executeEdits) is the only path that sets
			// `isFlush: true` on the resulting change event. With executeEdits,
			// isFlush stayed false, so the onChange consumer treated every
			// scene swap as a user edit — firing the mass-deletion check,
			// scheduling spellcheck + autosave, recomputing focus decorations,
			// re-rendering the session provider, etc. That was the actual
			// scene-open lag. Trade-off: setValue clears Monaco's undo stack,
			// which is the correct UX for crossing scene boundaries anyway.
			programmaticSwapRef.current = true;
			try {
				model.setValue(text);
			} finally {
				// Cleared after the synchronous change event has had a chance
				// to fire on the next microtask.
				queueMicrotask(() => { programmaticSwapRef.current = false; });
			}
			void import('../services/sceneOpenTrace.js').then(({ traceMark }) =>
				traceMark('monaco-setValue', `${Math.round(performance.now() - t0)} ms · ${text.length} chars`));
		},
		focus: () => editorRef.current?.focus(),
		getEditor: () => editorRef.current,
		addMarkers: (owner, markers) => {
			const ed = editorRef.current;
			if (!ed) { return; }
			const model = ed.getModel();
			if (!model) { return; }
			monaco.editor.setModelMarkers(model, owner, markers);
		},
		getModel: () => editorRef.current?.getModel() ?? null,
	}), []);

	// Mount the editor once
	React.useEffect(() => {
		if (!containerRef.current) { return; }
		const t0 = performance.now();
		void import('../services/sceneOpenTrace.js').then(({ traceMark }) => traceMark('monaco-create-start'));
		ensureThemes();
		const themeName = 'inkwell-' + (props.theme ?? 'cream');
		const initialFontSize = props.fontSize ?? 17;
		const editor = monaco.editor.create(containerRef.current, {
			value: props.initialValue,
			language: 'markdown',
			theme: themeName,
			fontFamily: 'Iowan Old Style, Constantia, Charter, Georgia, Cambria, serif',
			fontSize: initialFontSize,
			lineHeight: Math.round(initialFontSize * 1.65),
			wordWrap: props.wordWrap !== false ? 'on' : 'off',
			wrappingIndent: 'none',
			readOnly: !!props.readOnly,
			// Prose-friendly: hide all the code-editor chrome
			lineNumbers: 'off',
			glyphMargin: false,
			folding: false,
			minimap: { enabled: false },
			renderLineHighlight: 'none',
			renderWhitespace: 'none',
			scrollbar: { vertical: 'auto', horizontal: 'hidden', useShadows: false },
			overviewRulerLanes: 0,
			overviewRulerBorder: false,
			hideCursorInOverviewRuler: true,
			occurrencesHighlight: 'off',
			selectionHighlight: false,
			matchBrackets: 'never',
			scrollBeyondLastLine: false,
			automaticLayout: true,
			padding: { top: 16, bottom: 48 },
			// In focus/typewriter mode the wrapper class .write.typewriter is
			// applied; cursorSurroundingLines pulls the active line toward
			// the centre of the viewport without needing huge CSS padding.
			cursorSurroundingLines: 8,
			cursorSurroundingLinesStyle: 'all',
			cursorBlinking: 'smooth',
			cursorWidth: 2,
			contextmenu: false,    // we provide our own
			quickSuggestions: false,
			suggestOnTriggerCharacters: false,
			parameterHints: { enabled: false },
			renderControlCharacters: false,
			roundedSelection: true,
			smoothScrolling: true,
			mouseWheelZoom: false,
		});
		editorRef.current = editor;
		void import('../services/sceneOpenTrace.js').then(({ traceMark }) =>
			traceMark('monaco-create-done', `${Math.round(performance.now() - t0)} ms`));

		// Change listener — `isFlush` is true when the model was replaced wholesale
		// (e.g. setValue on scene switch). Treat those as programmatic and skip
		// the consumer's onChange so the user-edit pipeline (word-count diff,
		// mass-deletion check, dirty flag, focus-mode decorations, spellcheck
		// scheduling) doesn't run on every scene load. We also check the
		// programmaticSwapRef as a belt-and-suspenders guard: if any future
		// code path triggers a non-flush programmatic edit, we'll still skip
		// the user pipeline.
		const changeSub = editor.onDidChangeModelContent(e => {
			if (e.isFlush || programmaticSwapRef.current) { return; }
			onChangeRef.current?.(editor.getValue());
		});
		const cursorSub = editor.onDidChangeCursorPosition(e => {
			onCursorChangeRef.current?.(e.position.lineNumber, e.position.column);
		});

		return () => {
			changeSub.dispose();
			cursorSub.dispose();
			editor.dispose();
			editorRef.current = null;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// React to theme changes
	React.useEffect(() => {
		ensureThemes();
		monaco.editor.setTheme('inkwell-' + (props.theme ?? 'cream'));
	}, [props.theme]);

	// React to word-wrap changes
	React.useEffect(() => {
		editorRef.current?.updateOptions({ wordWrap: props.wordWrap !== false ? 'on' : 'off' });
	}, [props.wordWrap]);

	// React to read-only changes
	React.useEffect(() => {
		editorRef.current?.updateOptions({ readOnly: !!props.readOnly });
	}, [props.readOnly]);

	// React to font-size changes — also re-derive line height so the ratio
	// stays comfortable for prose.
	React.useEffect(() => {
		const fs = props.fontSize ?? 17;
		editorRef.current?.updateOptions({
			fontSize: fs,
			lineHeight: Math.round(fs * 1.65),
		});
	}, [props.fontSize]);

	// Markdown inline decorations. Recomputed (debounced) on every model-
	// content change and on the toggle. We hold the decorations collection
	// in a ref so updates replace the previous set instead of stacking.
	const mdCollectionRef = React.useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
	const mdTimerRef = React.useRef<number | null>(null);
	React.useEffect(() => {
		const ed = editorRef.current;
		if (!ed) { return; }
		const model = ed.getModel();
		if (!model) { return; }

		const recompute = () => {
			if (!props.renderMarkdown) {
				mdCollectionRef.current?.clear();
				mdCollectionRef.current = null;
				return;
			}
			const decos = computeMarkdownDecorations(monaco, model);
			if (!mdCollectionRef.current) {
				mdCollectionRef.current = ed.createDecorationsCollection(decos);
			} else {
				mdCollectionRef.current.set(decos);
			}
		};
		recompute();

		const sub = model.onDidChangeContent(() => {
			if (mdTimerRef.current != null) { window.clearTimeout(mdTimerRef.current); }
			mdTimerRef.current = window.setTimeout(recompute, 80);
		});
		return () => {
			sub.dispose();
			if (mdTimerRef.current != null) { window.clearTimeout(mdTimerRef.current); mdTimerRef.current = null; }
		};
	}, [props.renderMarkdown]);

	return (
		<div
			ref={containerRef}
			className={'monaco-editor-host ' + (props.className ?? '')}
			style={{ width: '100%', height: '100%', ...(props.style ?? {}) }}
		/>
	);
});

// Re-export the monaco namespace so other components can use Range / Position / etc.
export { monaco };
