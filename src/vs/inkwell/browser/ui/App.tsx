/*---------------------------------------------------------------------------------------------
 *  Inkwell — top-level React app.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { Header } from './Header.js';
import { Sidebar } from './Sidebar.js';
import { StatusFooter } from './StatusFooter.js';
import { PlanView } from './modes/PlanView.js';
import { WriteViewMonaco } from './modes/WriteViewMonaco.js';
import { ReviewView } from './modes/ReviewView.js';
import { ChatPanel } from './ChatPanel.js';
import { Welcome } from './Welcome.js';
import { LoadingScreen } from './LoadingScreen.js';
import { ProjectProvider, useProjectContext, Codex } from '../state/ProjectContext.js';
import { WritingSessionProvider } from '../state/WritingSession.js';
import { ProseLayoutProvider } from '../state/ProseLayout.js';
import { CodexDetailView } from './CodexDetailView.js';
import { ExportDialog } from './ExportDialog.js';
import { SettingsDialog } from './SettingsDialog.js';
import { AboutDialog } from './AboutDialog.js';
import { ShortcutsDialog } from './ShortcutsDialog.js';
import { StorySpineDialog } from './StorySpineDialog.js';
import { SubmissionsDialog } from './SubmissionsDialog.js';
import { StoryArgumentDialog } from './StoryArgumentDialog.js';
import { StatsDashboard } from './StatsDashboard.js';
import { FixmeDialog } from './FixmeDialog.js';
import { CodexSyncDialog } from './CodexSyncDialog.js';
import { BetaReaderDialog } from './BetaReaderDialog.js';
import { CutSceneGallery } from './CutSceneGallery.js';
import { TrashDialog } from './TrashDialog.js';
import { DialogHost } from './Dialogs.js';
import { PocketCaptureListener } from './PocketCaptureListener.js';
import { CommandPalette } from './CommandPalette.js';
import { OnboardingTour } from './OnboardingTour.js';
import { AutoSnapshotDaemon } from './AutoSnapshotDaemon.js';
import { WellnessDaemon } from './WellnessDaemon.js';
import { applyTheme, readTheme } from '../state/Theme.js';
import { warmSecretCache } from '../services/secretStore.js';
// Side-effect import: registers the multi-provider bridge with aiProvider.ts.
import '../services/aiProviders.js';

export type Mode = 'Plan' | 'Write' | 'Edit';
export type PlanSubMode = 'Grid' | 'Corkboard' | 'Matrix' | 'Outline' | 'Beats' | 'Insights' | 'Drafts';

interface AppState {
	mode: Mode;
	planSubMode: PlanSubMode;
	currentScenePath: string | null;
	codexEntry: { path: string; category: keyof Codex } | null;
	dialog: 'export' | 'settings' | 'about' | 'shortcuts' | 'spine' | 'submissions' | 'argument' | 'stats' | 'fixme' | 'codex-sync' | 'beta-reader' | 'cuts' | 'trash' | null;
	sidebarWidth: number;
	sidebarCollapsed: boolean;
	chatOpen: boolean;
	chatWidth: number;
}

const SIDEBAR_MIN = 240;
const SIDEBAR_MAX = 480;
const CHAT_MIN = 320;
const CHAT_MAX = 640;

const initialState: AppState = {
	mode: 'Plan',
	planSubMode: 'Grid',
	currentScenePath: null,
	codexEntry: null,
	dialog: null,
	sidebarWidth: 320,
	sidebarCollapsed: false,
	chatOpen: false,
	chatWidth: 380,
};

const AppStateContext = React.createContext<{
	state: AppState;
	setMode: (m: Mode) => void;
	setPlanSubMode: (s: PlanSubMode) => void;
	openScene: (path: string) => void;
	openCodexEntry: (entry: { path: string; category: keyof Codex }) => void;
	closeCodexEntry: () => void;
	openDialog: (d: AppState['dialog']) => void;
	setSidebarWidth: (w: number) => void;
	setChatWidth: (w: number) => void;
	toggleSidebar: () => void;
	toggleChat: () => void;
}>(null!);

export function useAppState() {
	return React.useContext(AppStateContext);
}

function Shell() {
	const { project, loading, error } = useProjectContext();
	const [state, setState] = React.useState<AppState>(() => {
		const stored = (() => {
			try { return Number(localStorage.getItem('inkwell.sidebarWidth')); } catch { return NaN; }
		})();
		const collapsed = (() => {
			try { return localStorage.getItem('inkwell.sidebarCollapsed') === '1'; } catch { return false; }
		})();
		const chatOpen = (() => {
			try { return localStorage.getItem('inkwell.chatOpen') === '1'; } catch { return false; }
		})();
		const chatWidthStored = (() => {
			try { return Number(localStorage.getItem('inkwell.chatWidth')); } catch { return NaN; }
		})();
		return {
			...initialState,
			sidebarWidth: !isNaN(stored) && stored >= SIDEBAR_MIN && stored <= SIDEBAR_MAX ? stored : 320,
			sidebarCollapsed: collapsed,
			chatOpen,
			chatWidth: !isNaN(chatWidthStored) && chatWidthStored >= CHAT_MIN && chatWidthStored <= CHAT_MAX ? chatWidthStored : 380,
		};
	});

	// Apply persisted theme on mount.
	React.useEffect(() => { applyTheme(readTheme()); }, []);

	// Migrate any legacy plaintext API keys from localStorage into safeStorage,
	// and warm the in-memory cache so synchronous provider factories see live values.
	React.useEffect(() => { void warmSecretCache(); }, []);

	// Pre-warm the speller during idle time after first paint. nspell parses
	// 1-5 MB of dictionary data and builds an internal automaton on first
	// call; doing that lazily on first scene-open caused a noticeable freeze
	// the moment a chapter was loaded. Bundled English + French + Spanish
	// covers the common cases; downloaded languages still warm on demand.
	React.useEffect(() => {
		const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number };
		const idle = w.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 800));
		idle(async () => {
			try {
				const { getSpeller } = await import('../services/spellcheck.js');
				// Sequentially — letting one finish before starting the next
				// keeps the renderer thread interactive between dictionaries.
				await getSpeller('en');
				await getSpeller('fr');
				await getSpeller('es');
			} catch { /* skip */ }
		}, { timeout: 4000 });
	}, []);

	// Open keyboard shortcuts help on ?; close any open dialog on Escape.
	// Accept either the resolved '?' character (Shift+/ on US layouts) OR a
	// Slash code with shiftKey — some layouts and synthetic key events deliver
	// one but not the other.
	React.useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				setState(s => s.dialog ? { ...s, dialog: null } : s);
				return;
			}
			const isQuestionMark = e.key === '?' || (e.code === 'Slash' && e.shiftKey);
			if (!isQuestionMark) { return; }
			const ae = document.activeElement;
			if (ae && (['INPUT', 'TEXTAREA'].includes(ae.tagName) || (ae as HTMLElement).isContentEditable)) { return; }
			e.preventDefault();
			setState(s => ({ ...s, dialog: 'shortcuts' }));
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, []);

	const setMode = React.useCallback((mode: Mode) => {
		setState(s => ({ ...s, mode }));
	}, []);

	const setPlanSubMode = React.useCallback((planSubMode: PlanSubMode) => {
		setState(s => ({ ...s, mode: 'Plan', planSubMode }));
	}, []);

	const openScene = React.useCallback((scenePath: string) => {
		// Start the scene-open performance trace at the very source — the
		// user's click. Every subsequent phase mark is anchored to this
		// moment so we can attribute lag accurately.
		void import('../services/sceneOpenTrace.js').then(({ traceStart }) => traceStart(scenePath));
		setState(s => ({ ...s, currentScenePath: scenePath, mode: 'Write', codexEntry: null }));
	}, []);

	const openCodexEntry = React.useCallback((entry: { path: string; category: keyof Codex }) => {
		setState(s => ({ ...s, codexEntry: entry }));
	}, []);

	const closeCodexEntry = React.useCallback(() => {
		setState(s => ({ ...s, codexEntry: null }));
	}, []);

	const openDialog = React.useCallback((d: AppState['dialog']) => {
		setState(s => ({ ...s, dialog: d }));
	}, []);

	const setSidebarWidth = React.useCallback((w: number) => {
		const clamped = Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, w));
		setState(s => ({ ...s, sidebarWidth: clamped }));
		try { localStorage.setItem('inkwell.sidebarWidth', String(clamped)); } catch { /* skip */ }
	}, []);

	const toggleSidebar = React.useCallback(() => {
		setState(s => {
			const next = !s.sidebarCollapsed;
			try { localStorage.setItem('inkwell.sidebarCollapsed', next ? '1' : '0'); } catch { /* skip */ }
			return { ...s, sidebarCollapsed: next };
		});
	}, []);

	const setChatWidth = React.useCallback((w: number) => {
		const clamped = Math.max(CHAT_MIN, Math.min(CHAT_MAX, w));
		setState(s => ({ ...s, chatWidth: clamped }));
		try { localStorage.setItem('inkwell.chatWidth', String(clamped)); } catch { /* skip */ }
	}, []);

	const toggleChat = React.useCallback(() => {
		setState(s => {
			const next = !s.chatOpen;
			try { localStorage.setItem('inkwell.chatOpen', next ? '1' : '0'); } catch { /* skip */ }
			return { ...s, chatOpen: next };
		});
	}, []);

	if (loading) { return <><DragStrip />{<LoadingScreen />}</>; }
	if (error) { return <><DragStrip />{<ErrorScreen message={error} />}</>; }
	if (!project) { return <><DragStrip />{<Welcome />}</>; }

	// Footer is shown in every primary mode now — it gates project-wide info
	// (word totals, streak, sprint, drafts shortcut) that's useful regardless
	// of whether a scene is currently focused. Only dialogs / codex full-page
	// views hide it.
	const showFooter = !state.dialog && !state.codexEntry;
	const ctx = { state, setMode, setPlanSubMode, openScene, openCodexEntry, closeCodexEntry, openDialog, setSidebarWidth, setChatWidth, toggleSidebar, toggleChat };

	return (
		<AppStateContext.Provider value={ctx}>
			<div
				className={`app${showFooter ? '' : ' no-footer'}${state.sidebarCollapsed ? ' sidebar-collapsed' : ''}${state.chatOpen ? ' chat-open' : ''}`}
				style={{
					gridTemplateColumns: [
						state.sidebarCollapsed ? null : `${state.sidebarWidth}px`,
						'1fr',
						state.chatOpen ? `${state.chatWidth}px` : null,
					].filter(Boolean).join(' '),
				}}
			>
				<Header />
				{!state.sidebarCollapsed && <Sidebar />}
				<main className="main">
					<MainArea state={state} openDialog={openDialog} closeCodexEntry={closeCodexEntry} />
				</main>
				<ChatPanel />
				{showFooter && <StatusFooter />}
				<PocketCaptureListener />
				<CommandPalette />
				<OnboardingTour />
				<AutoSnapshotDaemon />
				<WellnessDaemon />
			</div>
		</AppStateContext.Provider>
	);
}

// MainArea picks the right view for the current mode/dialog/codex state.
// Critically, once WriteViewMonaco has been mounted for a given scene, the
// component is kept mounted (just hidden) on subsequent mode switches so the
// Monaco editor instance — which costs ~1 s on first creation — survives a
// Plan/Edit round-trip and the next Write entry is instant.
function MainArea({
	state, openDialog, closeCodexEntry,
}: {
	state: AppState;
	openDialog: (d: AppState['dialog']) => void;
	closeCodexEntry: () => void;
}) {
	const [writeMounted, setWriteMounted] = React.useState(state.mode === 'Write');
	React.useEffect(() => { if (state.mode === 'Write') { setWriteMounted(true); } }, [state.mode]);

	if (state.dialog) {
		switch (state.dialog) {
			case 'export': return <ExportDialog onClose={() => openDialog(null)} />;
			case 'settings': return <SettingsDialog onClose={() => openDialog(null)} />;
			case 'about': return <AboutDialog onClose={() => openDialog(null)} />;
			case 'shortcuts': return <ShortcutsDialog onClose={() => openDialog(null)} />;
			case 'spine': return <StorySpineDialog onClose={() => openDialog(null)} />;
			case 'submissions': return <SubmissionsDialog onClose={() => openDialog(null)} />;
			case 'argument': return <StoryArgumentDialog onClose={() => openDialog(null)} />;
			case 'stats': return <StatsDashboard onClose={() => openDialog(null)} />;
			case 'fixme': return <FixmeDialog onClose={() => openDialog(null)} />;
			case 'codex-sync': return <CodexSyncDialog onClose={() => openDialog(null)} />;
			case 'beta-reader': return <BetaReaderDialog onClose={() => openDialog(null)} />;
			case 'cuts': return <CutSceneGallery onClose={() => openDialog(null)} />;
			case 'trash': return <TrashDialog onClose={() => openDialog(null)} />;
		}
	}
	if (state.codexEntry) { return <CodexDetailView entry={state.codexEntry} onClose={closeCodexEntry} />; }

	return (
		<>
			{state.mode === 'Plan' && <PlanView />}
			{state.mode === 'Edit' && <ReviewView />}
			{writeMounted && (
				<div style={{ display: state.mode === 'Write' ? 'contents' : 'none' }}>
					<WriteViewMonaco scenePath={state.currentScenePath} />
				</div>
			)}
		</>
	);
}

function DragStrip() {
	return <div className="inkwell-drag-strip" aria-hidden="true" />;
}

function ErrorScreen({ message }: { message: string }) {
	const { closeProject } = useProjectContext();
	return (
		<div className="welcome">
			<div className="welcome-card">
				<h1 style={{ fontSize: 24 }}>Could not open project</h1>
				<p className="subtitle">{message}</p>
				<div className="actions">
					<button className="btn primary" onClick={closeProject}>Back to Welcome</button>
				</div>
			</div>
		</div>
	);
}

export function App() {
	return (
		<ProjectProvider>
			<WritingSessionProvider>
				<ProseLayoutProvider>
					<Shell />
					<DialogHost />
				</ProseLayoutProvider>
			</WritingSessionProvider>
		</ProjectProvider>
	);
}
