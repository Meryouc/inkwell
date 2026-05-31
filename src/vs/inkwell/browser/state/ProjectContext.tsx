/*---------------------------------------------------------------------------------------------
 *  Inkwell — project state context.
 *
 *  Real file-system reading via ManuscriptService. Resolves project path via
 *  (1) INKWELL_PROJECT_PATH env, (2) recent.json, (3) localStorage,
 *  (4) Welcome screen.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { ManuscriptService } from '../services/manuscriptService.js';
import { getInkwellBridge } from '../services/inkwellBridge.js';
import { getDefaultFileAdapter } from '../services/fileAdapter.js';
import { parseFrontmatter, serializeFrontmatter, Frontmatter } from '../services/frontmatter.js';
import { InkwellFileWatcher } from '../services/fileWatcher.js';
import type { CodexEntry, Codex, SceneCard, Chapter, Act, Project } from './projectTypes.js';
export type { CodexEntry, Codex, SceneCard, Chapter, Act, Project };

interface ProjectContextValue {
	project: Project | null;
	projectPath: string | null;
	loading: boolean;
	error: string | null;
	openProject: (path: string) => Promise<void>;
	closeProject: () => void;
	reload: () => Promise<void>;
	service: ManuscriptService | null;
	watcher: InkwellFileWatcher | null;

	// CRUD helpers — all reload after success.
	createScene: (actDir: string, chapterNum: number, title: string) => Promise<string>;
	createChapter: (actDir: string, title: string) => Promise<string>;
	createAct: (title: string) => Promise<string>;
	createCodexEntry: (category: keyof Codex, name: string) => Promise<string>;
	deleteFile: (absPath: string) => Promise<void>;
	updateScene: (path: string, frontmatter: Frontmatter, body: string) => Promise<void>;
	updateCodexEntry: (path: string, frontmatter: Frontmatter, body: string) => Promise<void>;
	updateManifest: (mutator: (m: Record<string, unknown>) => Record<string, unknown>) => Promise<void>;

	// Series-mode helpers
	promoteToSeries: (firstBookTitle: string) => Promise<void>;
	createBook: (title: string) => Promise<string>;
	switchActiveBook: (bookId: string) => Promise<void>;
}

const ProjectContext = React.createContext<ProjectContextValue | null>(null);

export function ProjectProvider({ children }: { children: React.ReactNode }) {
	const [project, setProject] = React.useState<Project | null>(null);
	const [projectPath, setProjectPath] = React.useState<string | null>(null);
	const [service, setService] = React.useState<ManuscriptService | null>(null);
	const [watcher, setWatcher] = React.useState<InkwellFileWatcher | null>(null);
	const [loading, setLoading] = React.useState(true);
	const [error, setError] = React.useState<string | null>(null);

	const reloadRef = React.useRef<() => Promise<void>>(async () => { });

	const openProject = React.useCallback(async (folderPath: string) => {
		setLoading(true);
		setError(null);
		try {
			const svc = new ManuscriptService(folderPath);
			const loaded = await svc.load();
			setService(svc);
			setProject(loaded);
			setProjectPath(folderPath);
			try { localStorage.setItem('inkwell.lastProject', folderPath); } catch { /* skip */ }
			await pushRecent(folderPath, loaded.title);
			// Start file watcher — reload model when any project file changes externally.
			const w = new InkwellFileWatcher(folderPath, svc.adapter, () => {
				reloadRef.current().catch(() => { /* skip */ });
			});
			await w.start();
			setWatcher(prev => { prev?.stop(); return w; });
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
			setProject(null);
			setService(null);
		} finally {
			setLoading(false);
		}
	}, []);

	const closeProject = React.useCallback(() => {
		setProject(null);
		setProjectPath(null);
		setService(null);
		setWatcher(w => { w?.stop(); return null; });
		try { localStorage.removeItem('inkwell.lastProject'); } catch { /* skip */ }
	}, []);

	const reload = React.useCallback(async () => {
		if (!service) { return; }
		try {
			// Preserve the active book across reloads so series projects don't
			// jump back to book 1 on every file watcher event.
			const activeBookHint = (() => {
				try { return localStorage.getItem('inkwell.activeBook'); } catch { return null; }
			})();
			const loaded = await service.load(activeBookHint);
			setProject(loaded);
			if (loaded.series && loaded.activeBookId) {
				try { localStorage.setItem('inkwell.activeBook', loaded.activeBookId); } catch { /* skip */ }
			}
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		}
	}, [service]);
	reloadRef.current = reload;

	const createScene = React.useCallback(async (actDir: string, chapterNum: number, title: string) => {
		if (!service) { throw new Error('No project open'); }
		const p = await service.createScene(actDir, chapterNum, title);
		await reload();
		return p;
	}, [service, reload]);

	const createChapter = React.useCallback(async (actDir: string, title: string) => {
		if (!service) { throw new Error('No project open'); }
		const p = await service.createChapter(actDir, title);
		// Seed first scene so the chapter shows.
		await service.createScene(p, 1, 'New scene');
		await reload();
		return p;
	}, [service, reload]);

	const createAct = React.useCallback(async (title: string) => {
		if (!service) { throw new Error('No project open'); }
		const p = await service.createAct(title);
		const ch = await service.createChapter(p, 'Chapter 1');
		await service.createScene(ch, 1, 'New scene');
		await reload();
		return p;
	}, [service, reload]);

	const createCodexEntry = React.useCallback(async (category: keyof Codex, name: string) => {
		if (!service) { throw new Error('No project open'); }
		const p = await service.createCodexEntry(category, name);
		await reload();
		return p;
	}, [service, reload]);

	const deleteFile = React.useCallback(async (absPath: string) => {
		if (!service) { throw new Error('No project open'); }
		await service.deleteFile(absPath);
		await reload();
	}, [service, reload]);

	const updateScene = React.useCallback(async (path: string, frontmatter: Frontmatter, body: string) => {
		if (!service) { throw new Error('No project open'); }
		await service.writeScene({ path, frontmatter, body });
		await reload();
	}, [service, reload]);

	const updateCodexEntry = React.useCallback(async (path: string, frontmatter: Frontmatter, body: string) => {
		if (!service) { throw new Error('No project open'); }
		await service.writeCodexEntry({ path, frontmatter, body });
		await reload();
	}, [service, reload]);

	const updateManifest = React.useCallback(async (mutator: (m: Record<string, unknown>) => Record<string, unknown>) => {
		if (!service) { throw new Error('No project open'); }
		const cur = await service.getManifest();
		const next = mutator({ ...cur });
		await service.saveManifest(next);
		await reload();
	}, [service, reload]);

	// ─── Series-mode actions ───────────────────────────────────────────
	const promoteToSeries = React.useCallback(async (firstBookTitle: string) => {
		if (!service) { throw new Error('No project open'); }
		await service.promoteToSeries(firstBookTitle);
		await reload();
	}, [service, reload]);

	const createBook = React.useCallback(async (title: string) => {
		if (!service) { throw new Error('No project open'); }
		const id = await service.createBook(title);
		try { localStorage.setItem('inkwell.activeBook', id); } catch { /* skip */ }
		await reload();
		return id;
	}, [service, reload]);

	const switchActiveBook = React.useCallback(async (bookId: string) => {
		try { localStorage.setItem('inkwell.activeBook', bookId); } catch { /* skip */ }
		await reload();
	}, [reload]);

	React.useEffect(() => {
		(async () => {
			// Boot priority:
			//   1. `inkwell.lastProject` localStorage — the project the user
			//      last had open. This is what most users expect — restart
			//      the app and you're back where you left off.
			//   2. INKWELL_PROJECT_PATH env var — explicit override, useful
			//      for batch scripts / dev launchers that want to force a
			//      particular project regardless of session state.
			//
			// The previous order had env winning, which meant the dev .bat
			// (which sets INKWELL_PROJECT_PATH to the sample project) always
			// reopened sample-project instead of the user's last manuscript.
			let bootPath: string | null = null;
			try { bootPath = localStorage.getItem('inkwell.lastProject'); } catch { /* skip */ }
			if (!bootPath) {
				try {
					const env = await getInkwellBridge().getEnv();
					if (env.INKWELL_PROJECT_PATH) { bootPath = env.INKWELL_PROJECT_PATH; }
				} catch { /* skip */ }
			}
			if (bootPath) { await openProject(bootPath); }
			else { setLoading(false); }
		})();
	}, [openProject]);

	const value: ProjectContextValue = {
		project, projectPath, loading, error, service, watcher,
		openProject, closeProject, reload,
		createScene, createChapter, createAct, createCodexEntry, deleteFile,
		updateScene, updateCodexEntry, updateManifest,
		promoteToSeries, createBook, switchActiveBook,
	};

	return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject(): Project | null {
	return React.useContext(ProjectContext)?.project ?? null;
}

export function useProjectContext(): ProjectContextValue {
	const ctx = React.useContext(ProjectContext);
	if (!ctx) { throw new Error('useProjectContext: ProjectProvider missing'); }
	return ctx;
}

// ─── Recent projects (~/.inkwell/recent.json) ─────────────────────

export interface RecentEntry { path: string; title: string; opened: string; }

async function recentPath(): Promise<string> {
	const fa = getDefaultFileAdapter();
	const home = fa.homedir();
	const dir = fa.join(home, '.inkwell');
	await fa.mkdir(dir);
	return fa.join(dir, 'recent.json');
}

export async function readRecent(): Promise<RecentEntry[]> {
	const fa = getDefaultFileAdapter();
	try {
		const p = await recentPath();
		const raw = await fa.readText(p);
		const parsed = JSON.parse(raw) as RecentEntry[];
		return Array.isArray(parsed) ? parsed : [];
	} catch { return []; }
}

async function pushRecent(path: string, title: string): Promise<void> {
	try {
		const fa = getDefaultFileAdapter();
		const existing = await readRecent();
		const filtered = existing.filter(e => e.path !== path);
		filtered.unshift({ path, title, opened: new Date().toISOString() });
		const trimmed = filtered.slice(0, 12);
		const p = await recentPath();
		await fa.writeText(p, JSON.stringify(trimmed, null, 2));
	} catch { /* skip */ }
}

export { parseFrontmatter, serializeFrontmatter };
export type { Frontmatter };
