/*---------------------------------------------------------------------------------------------
 *  Inkwell — Monaco-powered Write view.
 *
 *  Parallel implementation of WriteView using the standalone Monaco editor
 *  (the engine that powers VS Code). Users opt into this via Settings →
 *  Editor engine.
 *
 *  Why a separate file (not a branch inside WriteView): the contentEditable
 *  WriteView has ~30 DOM-coupled callbacks (innerHTML mutation, caretRange,
 *  selection ranges, drag-drop). Branching every one of them would obscure
 *  the code. Cleaner to ship a focused Monaco WriteView that re-uses the
 *  service layer (ProjectContext, frontmatter, lostWorkService, French
 *  typography) and provides:
 *
 *    - Load scene → display in Monaco
 *    - Autosave with paragraph-ID injection + French typography
 *    - Mass-deletion banner
 *    - SelectionToolbar (works against Monaco's text selection)
 *    - Read-aloud, focus mode, typewriter — Monaco-native equivalents
 *    - Variant picker, scene metadata modal, time-machine drawer
 *    - Explicit optional continuation draft (uses the configured AI provider)
 *
 *  Features that need a bigger rewrite to work against Monaco are deferred
 *  (right-click thesaurus popover, right-click time-machine, drag-drop
 *  text insertion). Classic editor stays available for those.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProject, useProjectContext } from '../../state/ProjectContext.js';
import { getDefaultFileAdapter } from '../../services/fileAdapter.js';
import { parseFrontmatter, serializeFrontmatter, Frontmatter } from '../../services/frontmatter.js';
import { useWritingSession } from '../../state/WritingSession.js';
import { SceneMetadataModal } from '../SceneMetadataModal.js';
import { TimeMachineDrawer } from '../TimeMachineDrawer.js';
import { SelectionToolbar, type SelectionToolbarTarget } from '../SelectionToolbar.js';
import { listVariants, createVariantFromCurrent, promoteVariantToMain, Variant } from '../../services/variantService.js';
import { maybeStashDeletion, stashSaveConflict } from '../../services/lostWorkService.js';
import { getAssistantProvider } from '../../services/aiProvider.js';
import { buildSceneRevisionContext } from '../../services/reviewPasses.js';
import { readTheme } from '../../state/Theme.js';
import { MonacoEditor, MonacoEditorHandle, monaco } from '../MonacoEditor.js';
import { spellcheckText, addCustomWord, readCustomWords, suggestForWord, type SpellLang, type SpellHit } from '../../services/spellcheck.js';
import { detectLanguage } from '../../services/languageDetect.js';
import { prompt, confirm } from '../Dialogs.js';
import { traceMark, traceEnd } from '../../services/sceneOpenTrace.js';
import { useProseLayout } from '../../state/ProseLayout.js';

interface WriteViewProps { scenePath: string | null }
interface LoadedScene { frontmatter: Frontmatter; body: string; original: string }
interface PendingSceneSave {
	revision: number;
	scenePath: string;
	targetPath: string;
	isVariant: boolean;
	frontmatter: Frontmatter;
	previousBody: string;
	original: string;
	text: string;
	projectRoot: string | null;
	projectLanguage?: string;
}

type ProseWidth = 'narrow' | 'standard' | 'wide' | 'full';
const WIDTH_LABELS: Record<ProseWidth, string> = {
	narrow: 'Narrow',
	standard: 'Standard',
	wide: 'Wide',
	full: 'Full',
};

const PARA_ID_RE = /<!--¶id:([a-z0-9]+)-->/;

function paraId(): string {
	return Math.random().toString(36).slice(2, 10);
}

function ensureParagraphIds(body: string): string {
	const paragraphs = body.split(/\n\n+/);
	const out: string[] = [];
	for (const p of paragraphs) {
		const trimmed = p.trimEnd();
		if (!trimmed) { out.push(p); continue; }
		if (PARA_ID_RE.test(trimmed)) { out.push(trimmed); continue; }
		out.push(trimmed + ` <!--¶id:${paraId()}-->`);
	}
	return out.join('\n\n');
}

function stripParaIdsForDisplay(body: string): string {
	return body.replace(/\s*<!--¶id:[a-z0-9]+-->\s*$/gm, '');
}

function countWords(text: string): number {
	const m = text.match(/\b[\p{L}'\-]+\b/gu);
	return m ? m.length : 0;
}

// Maps a free-form language tag ('fr', 'fr-CA', 'pt_BR', 'EN-GB') to a
// SpellLang we can actually run, or null when nothing matches. Kept lenient
// because the field is hand-edited.
function resolveSpellLang(tag: string | undefined): SpellLang | null {
	if (!tag) { return null; }
	const base = tag.toLowerCase().split(/[-_]/)[0];
	const known: SpellLang[] = ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'ru', 'sv', 'da', 'nb'];
	return (known as string[]).includes(base) ? (base as SpellLang) : null;
}

function detectSpellLang(text: string): SpellLang | null {
	try {
		const det = detectLanguage(text.slice(0, 4000));
		if (det.confidence > 0.45) { return resolveSpellLang(det.lang); }
	} catch { /* skip */ }
	return null;
}

export function WriteViewMonaco({ scenePath }: WriteViewProps) {
	const project = useProject();
	const { updateScene, watcher, projectPath } = useProjectContext();
	const session = useWritingSession();

	const [focusMode, setFocusMode] = React.useState(false);
	const [typewriter, setTypewriter] = React.useState(false);
	// Word wrap is always on for prose — there's no use case for horizontal
	// scrolling in a novel-writing editor.
	const wordWrap = true;

	// Prose-zoom state lives in ProseLayoutContext so the StatusFooter can
	// host the A−/A+ buttons. The MD-rendering toggle stayed as a feature
	// but the toolbar button was removed — markdown formatting is on by
	// default and toggling is rarely useful; advanced users can flip it
	// via `localStorage.setItem('inkwell.proseMarkdown', '0')`.
	const { fontSize: proseFontSize, width: proseWidth, cycleWidth } = useProseLayout();
	const markdownStyling = React.useMemo(() => {
		try { return localStorage.getItem('inkwell.proseMarkdown') !== '0'; }
		catch { return true; }
	}, []);
	const widthLabel = WIDTH_LABELS[proseWidth];
	const [metaOpen, setMetaOpen] = React.useState(false);
	const [tmText, setTmText] = React.useState<string | null>(null);
	const [variants, setVariants] = React.useState<Variant[]>([]);
	const [activeVariant, setActiveVariant] = React.useState<string | null>(null);

	const [loaded, setLoaded] = React.useState<LoadedScene | null>(null);
	const [displayBody, setDisplayBody] = React.useState('');
	const [loadError, setLoadError] = React.useState<string | null>(null);
	const [dirty, setDirty] = React.useState(false);
	const [saving, setSaving] = React.useState(false);
	const [saveConflict, setSaveConflict] = React.useState<string | null>(null);
	const [lastSavedAt, setLastSavedAt] = React.useState<number | null>(null);
	const [liveWordCount, setLiveWordCount] = React.useState(0);
	const [massDeletion, setMassDeletion] = React.useState<{ lost: number; at: number } | null>(null);
	const [toolbarSelection, setToolbarSelection] = React.useState<SelectionToolbarTarget | null>(null);
	const [continuation, setContinuation] = React.useState<{ text: string } | null>(null);
	const [contStreaming, setContStreaming] = React.useState(false);
	const [includeContinuationContext, setIncludeContinuationContext] = React.useState(false);
	const [continuationSharedContext, setContinuationSharedContext] = React.useState(false);

	const editorHandleRef = React.useRef<MonacoEditorHandle | null>(null);
	const editorElRef = React.useRef<HTMLDivElement | null>(null);
	const saveTimer = React.useRef<number | null>(null);
	const pendingSaveRef = React.useRef<PendingSceneSave | null>(null);
	const saveChainRef = React.useRef<Promise<void>>(Promise.resolve());
	const saveRevisionRef = React.useRef(0);
	const activeSaveCountRef = React.useRef(0);
	const currentDocumentRef = React.useRef<string | null>(null);
	const lastCommittedRawRef = React.useRef<Map<string, string>>(new Map());
	const conflictStashedRevisionsRef = React.useRef<Set<number>>(new Set());
	const sessionPeakRef = React.useRef<{ words: number; at: number } | null>(null);
	const focusDecorationsRef = React.useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
	const spellTimer = React.useRef<number | null>(null);
	const lastSpellHitsRef = React.useRef<SpellHit[]>([]);
	const spellLangRef = React.useRef<SpellLang>('en');
	const [spellMenu, setSpellMenu] = React.useState<{ x: number; y: number; hit: SpellHit } | null>(null);

	const scene = React.useMemo(() => {
		if (!project || !scenePath) { return null; }
		for (const act of project.manuscript) {
			for (const ch of act.chapters) {
				const s = ch.scenes.find(sc => sc.path === scenePath);
				if (s) { return { ...s, actTitle: act.title, chapterTitle: ch.title }; }
			}
		}
		return null;
	}, [project, scenePath]);
	const sceneAuthorContext = scene && (scene.revisionMustChange || scene.revisionMustSurvive || scene.revisionEarns
		|| scene.protectedRegister || scene.protectedMotifs?.length || scene.intentionalRepetitions?.length)
		? buildSceneRevisionContext(scene)
		: '';

	React.useEffect(() => {
		setIncludeContinuationContext(false);
		setContinuationSharedContext(false);
	}, [scene?.path]);

	const themeName = readTheme().name;
	currentDocumentRef.current = activeVariant ?? scenePath;

	// Load scene
	React.useEffect(() => {
		if (!scenePath) {
			setLoaded(null); setDisplayBody(''); setLoadError(null); setVariants([]); setActiveVariant(null);
			return;
		}
		let cancelled = false;
		const fa = getDefaultFileAdapter();
		traceMark('writeview-effect-fired');
		(async () => {
			try {
				const targetPath = activeVariant ?? scenePath;
				traceMark('file-read-start');
				const raw = await fa.readText(targetPath);
				traceMark('file-read-done', `${raw.length} bytes`);
				if (cancelled) { return; }
				const parsed = parseFrontmatter(raw);
				traceMark('frontmatter-parsed');
				const display = stripParaIdsForDisplay(parsed.body);
				traceMark('para-ids-stripped', `${display.length} chars`);
				setLoaded({ frontmatter: parsed.frontmatter, body: parsed.body, original: raw });
				lastCommittedRawRef.current.set(targetPath, raw);
				setDisplayBody(display);
				setLiveWordCount(countWords(display));
				setDirty(false);
				setLoadError(null);
				setSaveConflict(null);
				setLastSavedAt(null);
				traceMark('react-state-set');
				if (editorHandleRef.current) {
					editorHandleRef.current.setValue(display);
					traceMark('monaco-setvalue-done');
				} else {
					traceMark('monaco-not-yet-mounted');
				}
			} catch (e) {
				if (cancelled) { return; }
				setLoadError(e instanceof Error ? e.message : String(e));
				setLoaded(null);
				setDisplayBody('');
				traceMark('load-error');
			}
			try {
				traceMark('list-variants-start');
				setVariants(await listVariants(fa, scenePath));
				traceMark('list-variants-done');
			} catch { /* skip */ }
		})();
		return () => { cancelled = true; };
	}, [scenePath, activeVariant]);

	// Save (debounced) - each task owns the text and file identity captured on
	// edit. It must never read from an editor that may already display another
	// scene by the time the debounce expires.
	const flushSave = React.useCallback((_force = false): Promise<void> => {
		const pending = pendingSaveRef.current;
		if (!pending) { return saveChainRef.current; }
		pendingSaveRef.current = null;
		activeSaveCountRef.current += 1;
		setSaving(true);

		const run = async () => {
			try {
				watcher?.pauseFor(3000);
				let currentText = pending.text;
				let lang = (pending.frontmatter.language as string | undefined)?.toLowerCase()
					|| pending.projectLanguage?.toLowerCase();
				if (!lang) {
					try {
						const { detectLanguage } = await import('../../services/languageDetect.js');
						const det = detectLanguage(currentText.slice(0, 4000));
						if (det.confidence > 0.45) { lang = det.lang; }
					} catch { /* skip */ }
				}
				if (lang === 'fr' || lang === 'fr-fr' || lang === 'fr-ca') {
					try {
						const { applyFrenchTypography } = await import('../../services/frenchTypography.js');
						currentText = applyFrenchTypography(currentText);
					} catch { /* skip */ }
				}
				const bodyWithIds = ensureParagraphIds(currentText);
				const fa = getDefaultFileAdapter();
				const diskRaw = await fa.readText(pending.targetPath);
				const expectedRaw = lastCommittedRawRef.current.get(pending.targetPath) ?? pending.original;
				if (diskRaw !== expectedRaw) {
					if (pending.projectRoot && !conflictStashedRevisionsRef.current.has(pending.revision)) {
						try {
							await stashSaveConflict(fa, pending.projectRoot, pending.scenePath, pending.text, diskRaw);
							conflictStashedRevisionsRef.current.add(pending.revision);
						} catch { /* preserve editor state even if recovery write fails */ }
					}
					if (!pendingSaveRef.current || pendingSaveRef.current.revision < pending.revision) {
						pendingSaveRef.current = pending;
					}
					if (currentDocumentRef.current === pending.targetPath) {
						setDirty(true);
						setSaveConflict('Changed outside Inkwell - reopen or resolve before saving');
					}
					return;
				}
				if (!pending.isVariant && pending.previousBody && pending.projectRoot) {
					try { await maybeStashDeletion(fa, pending.projectRoot, pending.scenePath, pending.previousBody, bodyWithIds); }
					catch { /* skip */ }
				}
				if (pending.isVariant) {
					await fa.writeText(pending.targetPath, serializeFrontmatter(pending.frontmatter, bodyWithIds));
				} else {
					await updateScene(pending.scenePath, pending.frontmatter, bodyWithIds);
				}
				const savedRaw = serializeFrontmatter(pending.frontmatter, bodyWithIds);
				lastCommittedRawRef.current.set(pending.targetPath, savedRaw);
				const newerPending = pendingSaveRef.current?.targetPath === pending.targetPath
					&& pendingSaveRef.current.revision > pending.revision;
				if (currentDocumentRef.current === pending.targetPath && !newerPending) {
					setLoaded({
						frontmatter: pending.frontmatter,
						body: bodyWithIds,
						original: serializeFrontmatter(pending.frontmatter, bodyWithIds),
					});
					setDirty(false);
					setLastSavedAt(Date.now());
					setSaveConflict(null);
				}
			} catch (e) {
				console.error('[monaco] save failed', e);
				if (!pendingSaveRef.current || pendingSaveRef.current.revision < pending.revision) {
					pendingSaveRef.current = pending;
				}
				if (currentDocumentRef.current === pending.targetPath) { setDirty(true); }
			} finally {
				activeSaveCountRef.current -= 1;
				if (activeSaveCountRef.current === 0) { setSaving(false); }
			}
		};
		const job = saveChainRef.current.then(run, run);
		saveChainRef.current = job;
		return job;
	}, [updateScene, watcher]);

	const scheduleSave = React.useCallback(() => {
		if (saveTimer.current) { window.clearTimeout(saveTimer.current); }
		saveTimer.current = window.setTimeout(() => {
			void flushSave(false);
			saveTimer.current = null;
		}, 800);
	}, [flushSave]);

	// Spellcheck — defined here so onChange can reference scheduleSpellcheck
	// safely without hitting a temporal-dead-zone error.
	const runSpellcheck = React.useCallback(async () => {
		const handle = editorHandleRef.current;
		const model = handle?.getModel();
		if (!handle || !model) { return; }
		traceMark('spellcheck-run-start');
		const text = model.getValue();
		// Fallback chain: scene frontmatter `language:` → project `language` →
		// detected. Scene-level wins so a bilingual flashback can opt out of
		// the project default; project default kicks in when the scene is
		// silent, which is the common case.
		const sceneLang = (loaded?.frontmatter?.language as string | undefined)?.toLowerCase();
		const projectLang = project?.language?.toLowerCase();
		const lang = resolveSpellLang(sceneLang) ?? resolveSpellLang(projectLang) ?? detectSpellLang(text) ?? 'en';
		spellLangRef.current = lang;
		const customWords = readCustomWords();
		const hits = await spellcheckText(text, lang, customWords);
		traceMark('spellcheck-scan-done', `lang=${lang}, ${hits.length} hits, ${text.length} chars`);
		lastSpellHitsRef.current = hits;
		const markers: monaco.editor.IMarkerData[] = hits.map(h => ({
			severity: monaco.MarkerSeverity.Info,
			// Suggestions are computed lazily on right-click — keep the
			// marker hover short.
			message: `${h.word} — possible misspelling`,
			startLineNumber: h.startLine,
			startColumn: h.startColumn,
			endLineNumber: h.endLine,
			endColumn: h.endColumn,
			source: 'spellcheck',
		}));
		handle.addMarkers('inkwell-spellcheck', markers);
		traceMark('spellcheck-markers-applied');
		// Spellcheck is the last asynchronous phase of a scene-open. Close
		// the trace here so the console summary covers the full pipeline.
		traceEnd('spellcheck-complete');
	}, [loaded, project]);

	const scheduleSpellcheck = React.useCallback(() => {
		if (spellTimer.current) { window.clearTimeout(spellTimer.current); }
		spellTimer.current = window.setTimeout(() => {
			runSpellcheck();
			spellTimer.current = null;
		}, 600);
	}, [runSpellcheck]);

	// Track word count + mass deletion + session words
	const onChange = React.useCallback((text: string) => {
		const wc = countWords(text);
		const delta = wc - liveWordCount;
		if (delta > 0) { session.recordWords(delta); }
		// Mass-deletion detection: same algorithm as classic editor
		const now = Date.now();
		const peak = sessionPeakRef.current;
		if (!peak || wc > peak.words || now - peak.at > 5 * 60_000) {
			sessionPeakRef.current = { words: wc, at: now };
		} else {
			const lost = peak.words - wc;
			if (lost >= 800 || (peak.words > 0 && lost / peak.words > 0.5 && lost >= 200)) {
				if (now - peak.at <= 5 * 60_000) { setMassDeletion({ lost, at: now }); }
			}
		}
		setLiveWordCount(wc);
		setDirty(true);
		if (scenePath && loaded) {
			pendingSaveRef.current = {
				revision: ++saveRevisionRef.current,
				scenePath,
				targetPath: activeVariant ?? scenePath,
				isVariant: activeVariant !== null,
				frontmatter: loaded.frontmatter,
				previousBody: loaded.body,
				original: loaded.original,
				text,
				projectRoot: projectPath,
				projectLanguage: project?.language,
			};
		}
		// Dismiss continuation ghost on any input
		if (continuation) { setContinuation(null); }
		// Re-apply focus decorations on input
		applyFocusDecorations();
		scheduleSave();
		scheduleSpellcheck();
	}, [liveWordCount, session, scheduleSave, continuation, scheduleSpellcheck, scenePath, loaded, activeVariant, projectPath, project]);

	// Save on unmount / scene change
	React.useEffect(() => {
		return () => {
			if (saveTimer.current) {
				window.clearTimeout(saveTimer.current);
				saveTimer.current = null;
			}
			void flushSave(true);
		};
	}, [scenePath, activeVariant, flushSave]);

	// Save on Cmd/Ctrl+S
	React.useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if ((e.metaKey || e.ctrlKey) && e.key === 's') {
				e.preventDefault();
				void flushSave(true);
			}
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [flushSave]);

	React.useEffect(() => {
		const onUnload = () => { void flushSave(true); };
		window.addEventListener('beforeunload', onUnload);
		return () => window.removeEventListener('beforeunload', onUnload);
	}, [flushSave]);

	// Focus mode: dim every line except the one with the cursor
	const applyFocusDecorations = React.useCallback(() => {
		const ed = editorHandleRef.current?.getEditor();
		const model = ed?.getModel();
		if (!ed || !model) { return; }
		if (!focusMode) {
			focusDecorationsRef.current?.clear();
			focusDecorationsRef.current = null;
			return;
		}
		const pos = ed.getPosition();
		if (!pos) { return; }
		// Find paragraph boundaries (blank lines)
		const totalLines = model.getLineCount();
		let startLine = pos.lineNumber;
		while (startLine > 1 && model.getLineContent(startLine - 1).trim() !== '') { startLine--; }
		let endLine = pos.lineNumber;
		while (endLine < totalLines && model.getLineContent(endLine + 1).trim() !== '') { endLine++; }
		// Dim everything OUTSIDE [startLine, endLine]
		const decs: monaco.editor.IModelDeltaDecoration[] = [];
		if (startLine > 1) {
			decs.push({
				range: new monaco.Range(1, 1, startLine - 1, model.getLineMaxColumn(startLine - 1)),
				options: { inlineClassName: 'ink-monaco-dim' },
			});
		}
		if (endLine < totalLines) {
			decs.push({
				range: new monaco.Range(endLine + 1, 1, totalLines, model.getLineMaxColumn(totalLines)),
				options: { inlineClassName: 'ink-monaco-dim' },
			});
		}
		if (!focusDecorationsRef.current) {
			focusDecorationsRef.current = ed.createDecorationsCollection(decs);
		} else {
			focusDecorationsRef.current.set(decs);
		}
	}, [focusMode]);

	React.useEffect(() => { applyFocusDecorations(); }, [focusMode, applyFocusDecorations]);

	// Right-click on a misspelled word → suggestion menu
	React.useEffect(() => {
		const ed = editorHandleRef.current?.getEditor();
		if (!ed) { return; }
		const dom = ed.getDomNode();
		if (!dom) { return; }
		const onContextMenu = (e: MouseEvent) => {
			// Convert mouse position to model position
			const target = ed.getTargetAtClientPoint(e.clientX, e.clientY);
			if (!target || !target.position) { return; }
			const pos = target.position;
			const hit = lastSpellHitsRef.current.find(h =>
				h.startLine === pos.lineNumber && pos.column >= h.startColumn && pos.column <= h.endColumn
			);
			if (!hit) { return; }
			e.preventDefault();
			// Lazy-load suggestions: they're skipped during the initial
			// scan to keep the freeze short. Compute them now (one word
			// only) and stamp the result onto the hit + into the menu
			// state so the menu re-renders with the populated list.
			setSpellMenu({ x: e.clientX, y: e.clientY, hit });
			if (hit.suggestions.length === 0) {
				void suggestForWord(hit.word, spellLangRef.current).then(s => {
					hit.suggestions = s;
					setSpellMenu(cur => (cur && cur.hit === hit) ? { ...cur, hit: { ...hit, suggestions: s } } : cur);
				});
			}
		};
		dom.addEventListener('contextmenu', onContextMenu);
		return () => dom.removeEventListener('contextmenu', onContextMenu);
	}, []);

	// Spell-menu dismissal: Escape, or a mousedown outside the menu itself.
	// The menu's own children call e.stopPropagation() in onMouseDown, so
	// clicks inside the menu (suggestion buttons, "Add to dictionary",
	// "Close") don't trigger this dismissal.
	React.useEffect(() => {
		if (!spellMenu) { return; }
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') { setSpellMenu(null); }
		};
		const onMouseDown = () => setSpellMenu(null);
		window.addEventListener('keydown', onKey);
		// Fire on the capture phase so children's stopPropagation in the
		// bubble phase still works to keep the menu open.
		window.addEventListener('mousedown', onMouseDown);
		return () => {
			window.removeEventListener('keydown', onKey);
			window.removeEventListener('mousedown', onMouseDown);
		};
	}, [spellMenu]);

	const acceptSuggestion = React.useCallback((suggestion: string) => {
		const ed = editorHandleRef.current?.getEditor();
		if (!ed || !spellMenu) { return; }
		const h = spellMenu.hit;
		ed.executeEdits('spell-fix', [{
			range: new monaco.Range(h.startLine, h.startColumn, h.endLine, h.endColumn),
			text: suggestion,
		}]);
		setSpellMenu(null);
		scheduleSpellcheck();
		scheduleSave();
	}, [spellMenu, scheduleSpellcheck, scheduleSave]);

	const addToDictionary = React.useCallback(() => {
		if (!spellMenu) { return; }
		addCustomWord(spellMenu.hit.word);
		setSpellMenu(null);
		runSpellcheck();
	}, [spellMenu, runSpellcheck]);

	// Kick off the first spellcheck after the document loads / scene changes.
	// Delayed deliberately — Monaco's first layout + the dictionary warm-up
	// already compete for the renderer thread the moment a scene opens; we
	// wait until the UI has settled before doing the body scan.
	React.useEffect(() => {
		if (!displayBody) { return; }
		traceMark('spellcheck-defer-armed');
		const id = window.setTimeout(() => {
			traceMark('spellcheck-defer-fired');
			scheduleSpellcheck();
		}, 1500);
		return () => window.clearTimeout(id);
	}, [displayBody, scheduleSpellcheck]);

	// Typewriter scroll — keep cursor centered
	const applyTypewriter = React.useCallback(() => {
		const ed = editorHandleRef.current?.getEditor();
		if (!ed || !typewriter) { return; }
		const pos = ed.getPosition();
		if (!pos) { return; }
		ed.revealLineInCenter(pos.lineNumber);
	}, [typewriter]);

	React.useEffect(() => {
		const ed = editorHandleRef.current?.getEditor();
		if (!ed) { return; }
		const updateToolbarSelection = () => {
			const selection = ed.getSelection();
			const model = ed.getModel();
			if (!selection || selection.isEmpty() || !model) {
				setToolbarSelection(null);
				return;
			}
			const text = model.getValueInRange(selection).trim();
			const visible = ed.getScrolledVisiblePosition(selection.getStartPosition());
			const editorNode = ed.getDomNode();
			if (text.length < 6 || !visible || !editorNode) {
				setToolbarSelection(null);
				return;
			}
			const rect = editorNode.getBoundingClientRect();
			setToolbarSelection({
				text,
				top: window.scrollY + rect.top + visible.top - 44,
				left: window.scrollX + rect.left + visible.left,
			});
		};
		const cursorSub = ed.onDidChangeCursorPosition(() => {
			if (typewriter) { applyTypewriter(); }
			if (focusMode) { applyFocusDecorations(); }
		});
		const selectionSub = ed.onDidChangeCursorSelection(updateToolbarSelection);
		const scrollSub = ed.onDidScrollChange(updateToolbarSelection);
		updateToolbarSelection();
		return () => {
			cursorSub.dispose();
			selectionSub.dispose();
			scrollSub.dispose();
		};
	}, [typewriter, focusMode, applyTypewriter, applyFocusDecorations, scenePath]);

	// Optional draft continuation; it is never requested from ordinary typing.
	const requestContinuation = React.useCallback(async () => {
		const ed = editorHandleRef.current?.getEditor();
		const model = ed?.getModel();
		if (!ed || !model) { return; }
		const pos = ed.getPosition();
		if (!pos) { return; }
		// Take last ~1000 words as context
		const allText = model.getValue();
		const words = allText.split(/\s+/);
		const ctxProse = words.slice(Math.max(0, words.length - 1000)).join(' ');
		const codexNames: string[] = [];
		if (project) {
			for (const c of project.codex.characters) { codexNames.push(c.name); }
		}
		const codexHint = codexNames.length ? `Known characters: ${codexNames.slice(0, 12).join(', ')}.` : '';
		const sharesContext = includeContinuationContext && !!sceneAuthorContext;
		setContStreaming(true);
		setContinuation({ text: '' });
		setContinuationSharedContext(sharesContext);
		try {
			const provider = getAssistantProvider('continue');
			let acc = '';
			await provider.stream('continue', {
				projectTitle: project?.title,
				sceneTitle: scene?.title,
				codexSummary: codexHint,
				authorContext: sharesContext ? sceneAuthorContext : undefined,
				prose: ctxProse,
				userInstruction: 'Write one continuation paragraph of approximately 60 words. Match voice, POV, and tense exactly. Begin in the next sentence. Output only the continuation prose.',
				storyArgument: project?.storyArgument,
			}, c => {
				acc += c.text;
				setContinuation({ text: acc });
			});
		} catch {
			setContinuation(null);
		} finally {
			setContStreaming(false);
		}
	}, [project, scene, includeContinuationContext, sceneAuthorContext]);

	const acceptContinuation = React.useCallback(() => {
		const ed = editorHandleRef.current?.getEditor();
		if (!ed || !continuation) { return; }
		const text = continuation.text.trim();
		if (!text) { setContinuation(null); return; }
		const pos = ed.getPosition();
		if (!pos) { setContinuation(null); return; }
		ed.executeEdits('inkwell-continuation', [{
			range: new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column),
			text: ' ' + text,
		}]);
		setContinuation(null);
		setDirty(true);
		scheduleSave();
	}, [continuation, scheduleSave]);

	const cls = ['write'];
	if (focusMode) { cls.push('focus'); }
	if (typewriter) { cls.push('typewriter'); }
	cls.push('w-' + proseWidth);

	const reading = Math.max(1, Math.round(liveWordCount / 250));

	return (
		<div className={cls.join(' ')}>
			<div className="write-pane">
				<div className="write-toolbar">
					<div className="scene-name">
						<div className="sub">{scene ? `${scene.actTitle} · ${scene.chapterTitle}` : 'No scene'}</div>
						{scene?.title || 'Untitled'}
					</div>
					<div className="spacer" />
					<button
						className="toggle"
						onClick={cycleWidth}
						title={`Page width: ${widthLabel}. Click to cycle Narrow → Standard → Wide → Full.`}
					>{widthLabel}</button>
					<button
						className={'toggle' + (focusMode ? ' on' : '')}
						onClick={() => { const next = !focusMode; setFocusMode(next); setTypewriter(next); }}
						title="Focus — dims surrounding paragraphs and keeps the cursor line centred."
					>
						Focus
					</button>
					{scenePath && variants.length >= 0 && (
						<MonacoVariantPicker
							scenePath={scenePath} activeVariant={activeVariant} variants={variants}
							onPick={setActiveVariant}
							onCreate={async name => {
								if (!scenePath) { return; }
								await flushSave(true);
								const fa = getDefaultFileAdapter();
								const path = await createVariantFromCurrent(fa, scenePath, name);
								setVariants(await listVariants(fa, scenePath));
								setActiveVariant(path);
							}}
							onPromote={async () => {
								if (!scenePath || !activeVariant) { return; }
								await flushSave(true);
								const fa = getDefaultFileAdapter();
								await promoteVariantToMain(fa, scenePath, activeVariant);
								setActiveVariant(null);
								setVariants(await listVariants(fa, scenePath));
							}}
						/>
					)}
					{scenePath && (
						<button className="toggle" onClick={() => setMetaOpen(true)} title="Edit POV, location, status, characters present, beat…">Metadata</button>
					)}
					{scenePath && (
						sceneAuthorContext && (
							<button
								className={'toggle' + (includeContinuationContext ? ' on' : '')}
								onClick={() => setIncludeContinuationContext(value => !value)}
								disabled={contStreaming}
								title="Choose whether Draft continuation receives this scene's revision intent and protected voice notes."
							>{includeContinuationContext ? 'Continuation notes shared' : 'Continuation notes off'}</button>
						)
					)}
					{scenePath && (
						<button
							className="toggle"
							onClick={() => void requestContinuation()}
							disabled={contStreaming}
							title="Generate an optional continuation draft using the last ~1000 words and character names. Nothing is inserted until you accept it."
						>Draft continuation...</button>
					)}
				</div>

				<div className="write-canvas" ref={editorElRef}>
					{loadError ? (
						<div style={{ color: 'var(--warn-red)', fontFamily: 'var(--serif)', fontStyle: 'italic' }}>
							Could not read scene: {loadError}
						</div>
					) : (
						<MonacoEditor
							ref={editorHandleRef}
							initialValue={displayBody}
							onChange={onChange}
							theme={themeName}
							wordWrap={wordWrap}
							fontSize={proseFontSize}
							renderMarkdown={markdownStyling}
						/>
					)}
				</div>

				<div className="write-stats">
					<span>{liveWordCount.toLocaleString()} words</span>
					<span className="sep">·</span>
					<span>≈ {reading} min reading</span>
					<span className="sep">·</span>
					<SaveStatus dirty={dirty} saving={saving} lastSavedAt={lastSavedAt} conflict={saveConflict} />
				</div>
			</div>

			<SelectionToolbar editorRef={editorElRef} selection={toolbarSelection} scene={scene} onApply={text => {
				const ed = editorHandleRef.current?.getEditor();
				if (!ed) { return; }
				const sel = ed.getSelection();
				if (!sel) { return; }
				ed.executeEdits('selection-toolbar', [{ range: sel, text }]);
			}} />

			{continuation && (
				<div className="continuation-ghost" onMouseDown={e => e.stopPropagation()}>
					<div className="continuation-ghost-h">
						<span className="continuation-ghost-label">Optional continuation draft - not inserted</span>
						{continuationSharedContext && <span className="continuation-context-note">scene notes included</span>}
						<span className="spacer" />
						{contStreaming && <span className="continuation-streaming">writing…</span>}
						<button className="btn ghost" onClick={() => setContinuation(null)}>Dismiss</button>
						<button className="btn primary" onClick={acceptContinuation} disabled={!continuation.text.trim() || contStreaming}>
							Insert draft
						</button>
					</div>
					<div className="continuation-ghost-body">
						{continuation.text.trim() || <span style={{ color: 'var(--ink-faint)' }}>Generating…</span>}
					</div>
				</div>
			)}

			{massDeletion && (
				<div className="mass-delete-banner">
					<span className="mass-delete-icon">⚠</span>
					<div className="mass-delete-text">
						You just removed <strong>{massDeletion.lost.toLocaleString()} words</strong> in the last 5 minutes.
						<span style={{ color: 'var(--ink-mute)', marginLeft: 6 }}>
							Undo (Ctrl/Cmd+Z) or check the Cut-scene freezer.
						</span>
					</div>
					<button className="btn ghost" onClick={() => setMassDeletion(null)}>Dismiss</button>
				</div>
			)}

			{spellMenu && (
				<div className="spell-menu" style={{ top: spellMenu.y + 4, left: spellMenu.x }}
					onMouseDown={e => e.stopPropagation()}>
					<div className="spell-menu-h">
						<strong>{spellMenu.hit.word}</strong>
						<span className="spell-menu-lang">{spellLangRef.current.toUpperCase()}</span>
					</div>
					{spellMenu.hit.suggestions.length === 0 ? (
						<div className="spell-menu-empty">Looking up suggestions…</div>
					) : (
						<div className="spell-menu-list">
							{spellMenu.hit.suggestions.map(s => (
								<button key={s} className="spell-menu-item" onClick={() => acceptSuggestion(s)}>
									{s}
								</button>
							))}
						</div>
					)}
					<div className="spell-menu-sep" />
					<button className="spell-menu-item" onClick={addToDictionary}>
						Add "{spellMenu.hit.word}" to dictionary
					</button>
					<button className="spell-menu-item" onClick={() => setSpellMenu(null)}>
						Close
					</button>
				</div>
			)}
			{metaOpen && scenePath && <SceneMetadataModal scenePath={scenePath} onClose={() => setMetaOpen(false)} />}
			{tmText && scenePath && (
				<TimeMachineDrawer scenePath={scenePath} paragraphText={tmText}
					onClose={() => setTmText(null)}
					onRestored={async () => {
						if (!scenePath) { return; }
						try {
							const fa = getDefaultFileAdapter();
							const raw = await fa.readText(scenePath);
							const parsed = parseFrontmatter(raw);
							const display = stripParaIdsForDisplay(parsed.body);
							setLoaded({ frontmatter: parsed.frontmatter, body: parsed.body, original: raw });
							setDisplayBody(display);
							editorHandleRef.current?.setValue(display);
							setLiveWordCount(countWords(display));
							setDirty(false);
						} catch { /* skip */ }
					}}
				/>
			)}
		</div>
	);
}

function SaveStatus({ dirty, saving, lastSavedAt, conflict }: { dirty: boolean; saving: boolean; lastSavedAt: number | null; conflict: string | null }) {
	if (conflict) { return <span style={{ color: 'var(--warn-red)' }}>{conflict}</span>; }
	if (saving) { return <span style={{ color: 'var(--gold-deep)' }}>Saving…</span>; }
	if (dirty) { return <span style={{ color: 'var(--ink-mute)' }}>Unsaved</span>; }
	if (lastSavedAt) {
		const secs = Math.round((Date.now() - lastSavedAt) / 1000);
		return <span style={{ color: 'var(--ink-faint)' }}>Saved {secs < 5 ? 'just now' : `${secs}s ago`}</span>;
	}
	return <span style={{ color: 'var(--ink-faint)' }}>Saved</span>;
}

function MonacoVariantPicker({
	scenePath, activeVariant, variants, onPick, onCreate, onPromote,
}: {
	scenePath: string;
	activeVariant: string | null;
	variants: Variant[];
	onPick: (path: string | null) => void;
	onCreate: (name: string) => Promise<void>;
	onPromote: () => Promise<void>;
}) {
	const [open, setOpen] = React.useState(false);
	const wrap = React.useRef<HTMLDivElement>(null);
	React.useEffect(() => {
		if (!open) { return; }
		const onClick = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) { setOpen(false); } };
		window.addEventListener('mousedown', onClick);
		return () => window.removeEventListener('mousedown', onClick);
	}, [open]);
	const activeName = activeVariant ? variants.find(v => v.path === activeVariant)?.name ?? '…' : 'main';
	void scenePath;
	return (
		<div ref={wrap} className="variant-picker">
			<button className={'toggle' + (activeVariant ? ' on' : '')} onClick={() => setOpen(o => !o)}>
				⌥ {activeName}
			</button>
			{open && (
				<div className="variant-menu">
					<button className={!activeVariant ? 'on' : ''} onClick={() => { onPick(null); setOpen(false); }}>main</button>
					{variants.map(v => (
						<button key={v.path} className={activeVariant === v.path ? 'on' : ''} onClick={() => { onPick(v.path); setOpen(false); }}>{v.name}</button>
					))}
					<div className="variant-menu-sep" />
					<button onClick={async () => {
						const name = await prompt('Variant name?');
						if (!name) { return; }
						setOpen(false);
						await onCreate(name.trim());
					}}>+ New variant from current</button>
					{activeVariant && (
						<button onClick={async () => {
							if (!await confirm('Promote this variant to main?', { confirmLabel: 'Promote' })) { return; }
							setOpen(false);
							await onPromote();
						}}>↑ Promote variant to main</button>
					)}
				</div>
			)}
		</div>
	);
}
