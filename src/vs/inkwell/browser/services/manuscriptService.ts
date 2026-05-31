/*---------------------------------------------------------------------------------------------
 *  Inkwell — manuscript service.
 *
 *  Reads/writes a writing-project folder via an InkwellFileAdapter.
 *
 *  Expected layout:
 *    project-root/
 *      inkwell.json
 *      manuscript/
 *        01-act-one/
 *          01-opening.md
 *      codex/
 *        characters/ places/ items/ lore/ factions/
 *      outline/  (beats.md, threads.md, …)
 *      notes/    (inbox.md, …)
 *      drafts/
 *      .inkwell/snapshots/
 *--------------------------------------------------------------------------------------------*/

import { getDefaultFileAdapter, InkwellFileAdapter } from './fileAdapter.js';
import type {
	Project, Act, Chapter, SceneCard, Codex, CodexEntry,
} from '../state/projectTypes.js';
import { parseFrontmatter, serializeFrontmatter, Frontmatter } from './frontmatter.js';
import { moveToTrash } from './trashService.js';

const SCENE_EXTENSIONS = new Set(['.md', '.markdown', '.txt']);

export class ManuscriptService {
	private readonly fa: InkwellFileAdapter;

	constructor(
		private readonly root: string,
		fileAdapter?: InkwellFileAdapter,
	) {
		this.fa = fileAdapter ?? getDefaultFileAdapter();
	}

	get projectRoot(): string { return this.root; }
	get adapter(): InkwellFileAdapter { return this.fa; }

	async load(activeBookHint?: string | null): Promise<Project> {
		const manifest = await this.loadManifest();
		const codex = await this.loadCodex();

		// Series mode: a project with `series: true` in inkwell.json and a
		// books/ folder loads each book as a sibling manuscript. The active
		// book's manuscript is also exposed at the top-level `manuscript`
		// field so existing single-book code paths keep working unchanged.
		const isSeries = manifest.series === true && await this.fa.isDirectory(this.fa.join(this.root, 'books'));

		if (isSeries) {
			const books = await this.loadBooks();
			const activeId = (activeBookHint && books.find(b => b.id === activeBookHint)?.id)
				|| books[0]?.id;
			const active = books.find(b => b.id === activeId);
			return {
				title: manifest.title || this.fa.basename(this.root),
				subtitle: manifest.subtitle,
				genre: manifest.genre,
				language: manifest.language,
				wordGoal: manifest.wordGoal,
				dailyGoal: manifest.dailyGoal,
				beatTemplate: manifest.beatTemplate,
				designingPrinciple: manifest.designingPrinciple,
				plotShape: manifest.plotShape,
				plotTheme: manifest.plotTheme,
				theme: manifest.theme,
				logline: manifest.logline,
				castNote: manifest.castNote,
				placeAndTime: manifest.placeAndTime,
				voiceNote: manifest.voiceNote,
				storyArgument: manifest.storyArgument,
				manuscript: active?.manuscript ?? [],
				codex,
				series: true,
				books,
				activeBookId: activeId,
			};
		}

		const manuscript = await this.loadManuscript();
		return {
			title: manifest.title || this.fa.basename(this.root),
			subtitle: manifest.subtitle,
			genre: manifest.genre,
			language: manifest.language,
			wordGoal: manifest.wordGoal,
			dailyGoal: manifest.dailyGoal,
			beatTemplate: manifest.beatTemplate,
			designingPrinciple: manifest.designingPrinciple,
			plotShape: manifest.plotShape,
			plotTheme: manifest.plotTheme,
			theme: manifest.theme,
			logline: manifest.logline,
			castNote: manifest.castNote,
			placeAndTime: manifest.placeAndTime,
			voiceNote: manifest.voiceNote,
			storyArgument: manifest.storyArgument,
			manuscript,
			codex,
		};
	}

	/**
	 * Load every book under `<root>/books/<NN-slug>/`. Each book has its own
	 * `manuscript/` subfolder; the shared codex stays at the project root.
	 */
	private async loadBooks(): Promise<import('../state/projectTypes.js').BookEntry[]> {
		const booksRoot = this.fa.join(this.root, 'books');
		const bookDirs = await this.listDirs(booksRoot);
		const out: import('../state/projectTypes.js').BookEntry[] = [];
		for (const bookDir of bookDirs) {
			const id = this.fa.basename(bookDir);
			const manifestPath = this.fa.join(bookDir, 'inkwell.json');
			let bookManifest: { title?: string; subtitle?: string } = {};
			try { bookManifest = JSON.parse(await this.fa.readText(manifestPath)); }
			catch { /* fine — fall back to folder name */ }
			const manuscriptDir = this.fa.join(bookDir, 'manuscript');
			const manuscript = (await this.fa.isDirectory(manuscriptDir))
				? await this.loadManuscriptAt(manuscriptDir)
				: [];
			out.push({
				id, dir: bookDir,
				title: bookManifest.title || humanizeFolderName(id),
				subtitle: bookManifest.subtitle,
				number: numberFromFileName(id) ?? out.length + 1,
				manuscript,
			});
		}
		return out.sort((a, b) => a.number - b.number || a.id.localeCompare(b.id));
	}

	/**
	 * Load a manuscript tree from an arbitrary directory (used by both the
	 * single-book root path and the per-book series path).
	 *
	 * Three layouts are supported (and acts are optional):
	 *   1) acts: manuscript/<NN-act>/<NN-chapter>/<NN-scene>.md
	 *   2) chapters-only: manuscript/<NN-chapter>/<NN-scene>.md
	 *   3) flat: manuscript/<NN-scene>.md
	 * Layouts 2 and 3 return an implicit act so existing code paths still work.
	 */
	private async loadManuscriptAt(manuscriptDir: string): Promise<Act[]> {
		if (!(await this.fa.isDirectory(manuscriptDir))) { return []; }
		const topDirs = await this.listDirs(manuscriptDir);

		// Decide whether the top-level dirs are acts or chapters by peeking
		// inside the first one: if it contains scene files, this is a
		// chapter-only layout; if it contains only subdirs, treat as acts.
		const looksLikeChapterLayout = topDirs.length > 0
			&& await this.directoryContainsScenes(topDirs[0]);

		if (looksLikeChapterLayout) {
			const chapters: Chapter[] = [];
			for (const chDir of topDirs) {
				const scenes = await this.loadScenesIn(chDir);
				if (!scenes.length) { continue; }
				chapters.push({
					id: this.fa.basename(chDir), dir: chDir,
					title: humanizeFolderName(this.fa.basename(chDir)),
					wordCount: sum(scenes, s => s.wordCount), scenes,
				});
			}
			if (!chapters.length) { return []; }
			return [{
				id: 'manuscript', dir: manuscriptDir, title: 'Manuscript',
				wordCount: sum(chapters, c => c.wordCount), chapters, isImplicit: true,
			}];
		}

		const acts: Act[] = [];
		for (const actDir of topDirs) {
			const actName = humanizeFolderName(this.fa.basename(actDir));
			const actId = this.fa.basename(actDir);
			const chapters = await this.loadChaptersFlat(actDir);
			if (!chapters.length) { continue; }
			acts.push({ id: actId, dir: actDir, title: actName, wordCount: sum(chapters, c => c.wordCount), chapters });
		}
		return acts;
	}

	private async directoryContainsScenes(dir: string): Promise<boolean> {
		const entries = await this.fa.listEntries(dir);
		for (const e of entries) {
			if (e.startsWith('.')) { continue; }
			const ext = this.fa.extname(e).toLowerCase();
			if (!SCENE_EXTENSIONS.has(ext)) { continue; }
			if (!(await this.fa.isDirectory(this.fa.join(dir, e)))) { return true; }
		}
		return false;
	}

	// ─── Read ───────────────────────────────────────────────────────

	private async loadManifest(): Promise<{
		title?: string; subtitle?: string; genre?: string; language?: string;
		wordGoal?: number; dailyGoal?: number; beatTemplate?: string;
		designingPrinciple?: string; plotShape?: string; plotTheme?: string;
		theme?: string; logline?: string;
		castNote?: string; placeAndTime?: string; voiceNote?: string;
		storyArgument?: import('../state/projectTypes.js').StoryArgument;
		series?: boolean;
	}> {
		const manifestPath = this.fa.join(this.root, 'inkwell.json');
		try {
			const raw = await this.fa.readText(manifestPath);
			return JSON.parse(raw);
		} catch { return {}; }
	}

	async saveManifest(manifest: Record<string, unknown>): Promise<void> {
		const manifestPath = this.fa.join(this.root, 'inkwell.json');
		await this.fa.writeText(manifestPath, JSON.stringify(manifest, null, 2));
	}

	async getManifest(): Promise<Record<string, unknown>> {
		const manifestPath = this.fa.join(this.root, 'inkwell.json');
		try {
			const raw = await this.fa.readText(manifestPath);
			return JSON.parse(raw);
		} catch { return {}; }
	}

	private async loadManuscript(): Promise<Act[]> {
		const manuscriptDir = this.fa.join(this.root, 'manuscript');
		if (!(await this.fa.isDirectory(manuscriptDir))) { return []; }
		// Use the shared loader for the act-folder layout so single-book and
		// series paths stay aligned.
		const acts = await this.loadManuscriptAt(manuscriptDir);

		if (!acts.length) {
			const flatScenes = await this.loadScenesIn(manuscriptDir);
			if (flatScenes.length) {
				// Flat layout: one synthetic chapter holding every scene.
				// The act AND chapter are marked implicit so the sidebar/Plan
				// view hide their headers and show scenes directly.
				acts.push({
					id: 'manuscript',
					dir: manuscriptDir,
					title: 'Manuscript',
					wordCount: sum(flatScenes, s => s.wordCount),
					chapters: [{
						id: 'manuscript', dir: manuscriptDir, title: 'Manuscript',
						wordCount: sum(flatScenes, s => s.wordCount),
						scenes: flatScenes,
					}],
					isImplicit: true,
				});
			}
		}
		return acts;
	}

	private async loadChaptersFlat(actDir: string): Promise<Chapter[]> {
		const entries = await this.fa.listEntries(actDir);
		const subdirs: string[] = [];
		for (const e of entries) {
			if (e.startsWith('.')) { continue; }
			if (await this.fa.isDirectory(this.fa.join(actDir, e))) { subdirs.push(e); }
		}

		const chapters: Chapter[] = [];
		if (subdirs.length > 0) {
			subdirs.sort();
			for (const sub of subdirs) {
				const chapterDir = this.fa.join(actDir, sub);
				const scenes = await this.loadScenesIn(chapterDir);
				if (!scenes.length) { continue; }
				chapters.push({
					id: sub, dir: chapterDir, title: humanizeFolderName(sub),
					wordCount: sum(scenes, s => s.wordCount), scenes,
				});
			}
		} else {
			const scenes = await this.loadScenesIn(actDir);
			const byChapter = new Map<string, SceneCard[]>();
			for (const s of scenes) {
				const key = String(s.chapter ?? 1);
				if (!byChapter.has(key)) { byChapter.set(key, []); }
				byChapter.get(key)!.push(s);
			}
			const sortedKeys = [...byChapter.keys()].sort((a, b) => Number(a) - Number(b));
			for (const key of sortedKeys) {
				const chScenes = byChapter.get(key)!;
				chapters.push({
					id: `ch-${key}`, dir: actDir, title: `Chapter ${key}`,
					wordCount: sum(chScenes, s => s.wordCount), scenes: chScenes,
				});
			}
		}
		return chapters;
	}

	private async loadScenesIn(dir: string): Promise<SceneCard[]> {
		const entries = await this.fa.listEntries(dir);
		const scenes: SceneCard[] = [];
		for (const file of entries) {
			if (file.startsWith('.')) { continue; }
			const ext = this.fa.extname(file).toLowerCase();
			if (!SCENE_EXTENSIONS.has(ext)) { continue; }
			const full = this.fa.join(dir, file);
			if (await this.fa.isDirectory(full)) { continue; }

			let body = '';
			let frontmatter: Frontmatter = {};
			try {
				const raw = await this.fa.readText(full);
				const parsed = parseFrontmatter(raw);
				frontmatter = parsed.frontmatter;
				body = parsed.body;
			} catch { continue; }

			// Title fallback chain: explicit frontmatter title → the scene's
			// own first heading (`# Title` or `## Title`) → a humanized file-
			// name. A heading-derived title produces the right thing for a
			// French manuscript that uses `## 27 — Aphasie` to mark scenes,
			// instead of falling back to a generic "Ch27".
			const title = stringOf(frontmatter.title)
				|| extractFirstHeading(body)
				|| humanizeFileName(file)
				|| 'Untitled scene';
			const status = (stringOf(frontmatter.status) as SceneCard['status']) || 'draft';

			scenes.push({
				path: full,
				title,
				chapter: Number(frontmatter.chapter) || numberFromFileName(file) || 0,
				order: Number(frontmatter.order) || numberFromFileName(file) || 0,
				wordCount: countWords(body),
				summary: stringOf(frontmatter.summary)
					|| stringOf(frontmatter.alpha_point)
					|| firstParagraphPreview(body),
				status,
				beat: stringOf(frontmatter.beat),
				pov: stringOf(frontmatter.pov),
				location: stringOf(frontmatter.location),
				timeOfDay: stringOf(frontmatter.time_of_day),
				dateInStory: stringOf(frontmatter.date_in_story),
				charactersPresent: stringArrayOf(frontmatter.characters_present)
					|| stringArrayOf(frontmatter.characters) || [],
				promises: stringArrayOf(frontmatter.promises) || [],
				payoffs: stringArrayOf(frontmatter.payoffs) || [],
				alphaPlot: stringOf(frontmatter.alpha_plot),
				consequencePlot: stringOf(frontmatter.consequence_plot),
				alphaInner: stringOf(frontmatter.alpha_inner),
				consequenceInner: stringOf(frontmatter.consequence_inner),
				revisionMustChange: stringOf(frontmatter.revision_must_change),
				revisionMustSurvive: stringOf(frontmatter.revision_must_survive),
				revisionEarns: stringOf(frontmatter.revision_earns),
				protectedRegister: stringOf(frontmatter.protected_register),
				protectedMotifs: stringArrayOf(frontmatter.protected_motifs) || [],
				intentionalRepetitions: stringArrayOf(frontmatter.intentional_repetitions) || [],
			});
		}
		scenes.sort((a, b) => (a.order || 0) - (b.order || 0));
		return scenes;
	}

	private async loadCodex(): Promise<Codex> {
		const codexDir = this.fa.join(this.root, 'codex');
		const empty: Codex = { characters: [], places: [], items: [], lore: [], factions: [], symbols: [], arguments: [] };
		if (!(await this.fa.isDirectory(codexDir))) { return empty; }

		const result = { ...empty };
		for (const [folderName, key] of [
			['characters', 'characters'],
			['places', 'places'],
			['locations', 'places'],
			['items', 'items'],
			['objects', 'items'],
			['lore', 'lore'],
			['factions', 'factions'],
			['groups', 'factions'],
			['symbols', 'symbols'],
			['arguments', 'arguments'],
			['themes', 'arguments'],
		] as const) {
			const dir = this.fa.join(codexDir, folderName);
			if (!(await this.fa.isDirectory(dir))) { continue; }
			const entries = await this.loadCodexEntries(dir, key);
			result[key as keyof Codex] = [...(result[key as keyof Codex] || []), ...entries] as CodexEntry[];
		}
		return result;
	}

	private async loadCodexEntries(dir: string, category: keyof Codex): Promise<CodexEntry[]> {
		const files = await this.fa.listEntries(dir);
		const out: CodexEntry[] = [];
		for (const file of files) {
			if (file.startsWith('.')) { continue; }
			const ext = this.fa.extname(file).toLowerCase();
			if (!SCENE_EXTENSIONS.has(ext)) { continue; }
			const full = this.fa.join(dir, file);
			try {
				const raw = await this.fa.readText(full);
				const { frontmatter, body } = parseFrontmatter(raw);
				const name = stringOf(frontmatter.name)
					|| extractFirstH1(body) || humanizeFileName(file) || 'Untitled';
				const role = stringOf(frontmatter.role);
				const subtitle = stringOf(frontmatter.subtitle)
					|| stringOf(frontmatter.summary) || extractFirstSentence(body);
				const aliases = stringArrayOf(frontmatter.aliases) || [];
				const attrs: Record<string, string> = {};
				for (const k of Object.keys(frontmatter)) {
					if (['name', 'role', 'subtitle', 'summary', 'aliases',
						'lie', 'truth', 'want', 'need', 'ghost', 'wound', 'arc_type',
						'characteristic_moment', 'category', 'status'].includes(k)) { continue; }
					if (k.startsWith('rel_')) { continue; }
					const v = frontmatter[k];
					if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
						attrs[k] = String(v);
					}
				}
				// Relations encoded in frontmatter as `rel_<Name>: <kind>` keys.
				const relations: Array<{ to: string; kind: string }> = [];
				for (const k of Object.keys(frontmatter)) {
					if (k.startsWith('rel_')) {
						const to = k.substring(4).replace(/_/g, ' ');
						const kind = stringOf(frontmatter[k]) ?? '';
						if (to && kind) { relations.push({ to, kind }); }
					}
				}
				out.push({
					path: full,
					category,
					name,
					role,
					subtitle,
					aliases,
					attributes: attrs,
					relations: relations.length ? relations : undefined,
					lie: stringOf(frontmatter.lie),
					truth: stringOf(frontmatter.truth),
					want: stringOf(frontmatter.want),
					need: stringOf(frontmatter.need),
					ghost: stringOf(frontmatter.ghost),
					wound: stringOf(frontmatter.wound),
					arcType: stringOf(frontmatter.arc_type),
					canon: frontmatter.canon === true || frontmatter.canon === 'true',
					bookScope: stringArrayOf(frontmatter.book_scope) ?? undefined,
					characteristicMoment: stringOf(frontmatter.characteristic_moment),
					needPsychological: stringOf(frontmatter.need_psychological),
					needMoral: stringOf(frontmatter.need_moral),
					lieProvisos: stringOf(frontmatter.lie_provisos),
					lieSymptoms: stringArrayOf(frontmatter.lie_symptoms) ?? undefined,
					edge: stringOf(frontmatter.edge),
					innerLion: stringOf(frontmatter.inner_lion),
					realWant: stringOf(frontmatter.real_want),
					storyFunctions: (stringArrayOf(frontmatter.story_functions) ?? [])
						.filter((f): f is import('../state/projectTypes.js').CharacterFunction =>
							['protagonist', 'antagonist', 'reason', 'emotion', 'sidekick', 'skeptic', 'guardian', 'foil'].includes(f as string)),
					biography: body,
				});
			} catch { /* skip */ }
		}
		out.sort((a, b) => a.name.localeCompare(b.name));
		return out;
	}

	// ─── Write (CRUD) ───────────────────────────────────────────────

	async writeScene(scene: { path: string; frontmatter: Frontmatter; body: string }): Promise<void> {
		const text = serializeFrontmatter(scene.frontmatter, scene.body);
		await this.fa.writeText(scene.path, text);
	}

	async writeCodexEntry(entry: { path: string; frontmatter: Frontmatter; body: string }): Promise<void> {
		const text = serializeFrontmatter(entry.frontmatter, entry.body);
		await this.fa.writeText(entry.path, text);
	}

	async createScene(actDir: string, chapterNum: number, title: string): Promise<string> {
		const slug = slugify(title) || `scene-${Date.now()}`;
		const existing = await this.fa.listEntries(actDir);
		let max = 0;
		for (const f of existing) {
			const m = f.match(/^(\d+)/);
			if (m) { max = Math.max(max, Number(m[1])); }
		}
		const filename = `${String(max + 1).padStart(2, '0')}-${slug}.md`;
		const full = this.fa.join(actDir, filename);
		const fm: Frontmatter = {
			title,
			chapter: chapterNum,
			order: max + 1,
			status: 'draft',
		};
		await this.fa.writeText(full, serializeFrontmatter(fm, '\n'));
		return full;
	}

	async createChapter(actDir: string, title: string): Promise<string> {
		const slug = slugify(title) || `chapter-${Date.now()}`;
		const existing = await this.fa.listEntries(actDir);
		let max = 0;
		for (const f of existing) {
			const m = f.match(/^(\d+)/);
			if (m) { max = Math.max(max, Number(m[1])); }
		}
		const dirname = `${String(max + 1).padStart(2, '0')}-${slug}`;
		const full = this.fa.join(actDir, dirname);
		await this.fa.mkdir(full);
		return full;
	}

	/**
	 * Resolve the active book's manuscript directory for series projects.
	 * Falls back to the project-root manuscript for single-book layouts.
	 */
	private async resolveActiveManuscriptDir(): Promise<string> {
		const manifest = await this.getManifest();
		if (!manifest.series) { return this.fa.join(this.root, 'manuscript'); }
		const booksRoot = this.fa.join(this.root, 'books');
		if (!(await this.fa.isDirectory(booksRoot))) { return this.fa.join(this.root, 'manuscript'); }
		const activeId = (typeof globalThis !== 'undefined' && typeof localStorage !== 'undefined')
			? (localStorage.getItem('inkwell.activeBook') ?? '') : '';
		const candidates = (await this.fa.listEntries(booksRoot)).sort();
		const id = candidates.includes(activeId) ? activeId : candidates[0];
		return this.fa.join(booksRoot, id, 'manuscript');
	}

	async createAct(title: string): Promise<string> {
		const manuscriptDir = await this.resolveActiveManuscriptDir();
		await this.fa.mkdir(manuscriptDir);
		const slug = slugify(title) || `act-${Date.now()}`;
		const existing = await this.fa.listEntries(manuscriptDir);
		let max = 0;
		for (const f of existing) {
			const m = f.match(/^(\d+)/);
			if (m) { max = Math.max(max, Number(m[1])); }
		}
		const dirname = `${String(max + 1).padStart(2, '0')}-${slug}`;
		const full = this.fa.join(manuscriptDir, dirname);
		await this.fa.mkdir(full);
		return full;
	}

	/**
	 * Convert a single-book project into a series. Moves the existing
	 * `manuscript/` into `books/01-<slug>/manuscript/` and writes the per-book
	 * inkwell.json. The shared codex/ outline/ notes/ stay at the root.
	 *
	 * Idempotent: if the project is already a series, this is a no-op.
	 */
	async promoteToSeries(firstBookTitle: string): Promise<void> {
		const manifest = await this.getManifest();
		if (manifest.series === true) { return; }
		const slug = slugify(firstBookTitle) || 'book-one';
		const bookId = `01-${slug}`;
		const booksRoot = this.fa.join(this.root, 'books');
		const bookDir = this.fa.join(booksRoot, bookId);
		await this.fa.mkdir(bookDir);
		// Move the existing manuscript folder into the new book.
		const oldManuscript = this.fa.join(this.root, 'manuscript');
		const newManuscript = this.fa.join(bookDir, 'manuscript');
		if (await this.fa.isDirectory(oldManuscript)) {
			await this.fa.rename(oldManuscript, newManuscript);
		} else {
			await this.fa.mkdir(newManuscript);
		}
		// Write the per-book manifest with whatever the project knows about itself.
		const bookManifest = {
			title: firstBookTitle,
			subtitle: manifest.subtitle,
			number: 1,
		};
		await this.fa.writeText(this.fa.join(bookDir, 'inkwell.json'), JSON.stringify(bookManifest, null, 2));
		// Flip the series flag on the project manifest.
		await this.saveManifest({ ...manifest, series: true });
		try { localStorage.setItem('inkwell.activeBook', bookId); } catch { /* skip */ }
	}

	/**
	 * Create a new book inside an existing series. Returns the book id.
	 */
	async createBook(title: string): Promise<string> {
		const manifest = await this.getManifest();
		if (!manifest.series) {
			throw new Error('createBook called on a non-series project — call promoteToSeries first.');
		}
		const booksRoot = this.fa.join(this.root, 'books');
		await this.fa.mkdir(booksRoot);
		const slug = slugify(title) || `book-${Date.now()}`;
		const existing = await this.fa.listEntries(booksRoot);
		let max = 0;
		for (const f of existing) {
			const m = f.match(/^(\d+)/);
			if (m) { max = Math.max(max, Number(m[1])); }
		}
		const number = max + 1;
		const id = `${String(number).padStart(2, '0')}-${slug}`;
		const bookDir = this.fa.join(booksRoot, id);
		const manuscriptDir = this.fa.join(bookDir, 'manuscript');
		await this.fa.mkdir(manuscriptDir);
		await this.fa.writeText(this.fa.join(bookDir, 'inkwell.json'), JSON.stringify({ title, number }, null, 2));
		// Flat seed — no enforced act/chapter folders. Authors who want a
		// three-act layout can introduce act folders later from Plan view.
		const stub = '---\ntitle: Opening\nchapter: 1\norder: 1\nstatus: draft\n---\n\nBegin here.\n';
		await this.fa.writeText(this.fa.join(manuscriptDir, '01-opening.md'), stub);
		return id;
	}

	async createCodexEntry(category: keyof Codex, name: string): Promise<string> {
		const folderMap: Record<keyof Codex, string> = {
			characters: 'characters',
			places: 'places',
			items: 'items',
			lore: 'lore',
			factions: 'factions',
			symbols: 'symbols',
			arguments: 'arguments',
		};
		const folder = folderMap[category];
		const dir = this.fa.join(this.root, 'codex', folder);
		await this.fa.mkdir(dir);
		const slug = slugify(name) || `entry-${Date.now()}`;
		const full = this.fa.join(dir, `${slug}.md`);
		if (await this.fa.exists(full)) { return full; }
		const fm: Frontmatter = { name };
		await this.fa.writeText(full, serializeFrontmatter(fm, '\n'));
		return full;
	}

	async deleteFile(absPath: string): Promise<void> {
		await moveToTrash(this.fa, this.root, absPath);
	}

	async renameFile(from: string, to: string): Promise<void> {
		await this.fa.rename(from, to);
	}

	async readRaw(absPath: string): Promise<string> { return this.fa.readText(absPath); }

	// ─── Generic outline files (beats.md, threads.md, arcs.md) ────

	async readOutline(name: string): Promise<{ frontmatter: Frontmatter; body: string }> {
		const full = this.fa.join(this.root, 'outline', name);
		try {
			const raw = await this.fa.readText(full);
			return parseFrontmatter(raw);
		} catch { return { frontmatter: {}, body: '' }; }
	}

	async writeOutline(name: string, frontmatter: Frontmatter, body: string): Promise<void> {
		const dir = this.fa.join(this.root, 'outline');
		await this.fa.mkdir(dir);
		const full = this.fa.join(dir, name);
		await this.fa.writeText(full, serializeFrontmatter(frontmatter, body));
	}

	async appendToInbox(snippet: string): Promise<void> {
		const dir = this.fa.join(this.root, 'notes');
		await this.fa.mkdir(dir);
		const full = this.fa.join(dir, 'inbox.md');
		let existing = '';
		try { existing = await this.fa.readText(full); } catch { existing = '# Inbox\n\n'; }
		const stamp = new Date().toISOString();
		const block = `\n## ${stamp}\n\n${snippet.trim()}\n`;
		await this.fa.writeText(full, existing + block);
	}

	async readInbox(): Promise<Array<{ when: string; text: string }>> {
		const full = this.fa.join(this.root, 'notes', 'inbox.md');
		try {
			const raw = await this.fa.readText(full);
			const items: Array<{ when: string; text: string }> = [];
			const blocks = raw.split(/^##\s+/m);
			for (const block of blocks) {
				const m = block.match(/^(\S+)\s*\n([\s\S]*)/);
				if (!m) { continue; }
				items.push({ when: m[1], text: m[2].trim() });
			}
			return items.reverse();
		} catch { return []; }
	}

	// ─── helpers ─────

	private async listDirs(dir: string): Promise<string[]> {
		const entries = await this.fa.listEntries(dir);
		const dirs: string[] = [];
		for (const e of entries) {
			if (e.startsWith('.')) { continue; }
			const full = this.fa.join(dir, e);
			if (await this.fa.isDirectory(full)) { dirs.push(full); }
		}
		return dirs.sort();
	}
}

// ──────────────────────────── shared helpers ──────────────────────

export function countWords(text: string): number {
	const stripped = text.replace(/[#*_>`~\-]/g, ' ');
	const m = stripped.match(/\b[\p{L}'\-]+\b/gu);
	return m ? m.length : 0;
}

function firstParagraphPreview(body: string): string {
	// Walk paragraph by paragraph, skipping anything that's *just* a heading
	// so the card preview shows actual prose instead of the scene's own
	// heading line. Also strips common inline markdown so the preview reads
	// as plain text rather than literal `**bold**` / `[link](…)` tokens.
	const paragraphs = body
		.split(/\r?\n\r?\n/)
		.map(p => p.trim())
		.filter(p => p.length > 0);
	for (const rawPara of paragraphs) {
		const stripped = stripInlineMarkdown(rawPara);
		// Skip pure-heading paragraphs (e.g. `## 27 — Aphasie`).
		if (/^#+\s+\S/.test(rawPara) && !/\n/.test(rawPara)) { continue; }
		// Strip a leading heading line from a multi-line paragraph.
		const noHead = stripped.replace(/^#+\s+[^\n]*\n+/, '').replace(/\r?\n/g, ' ').trim();
		if (noHead.length === 0) { continue; }
		return noHead.length > 220 ? noHead.substring(0, 217) + '…' : noHead;
	}
	return '';
}

function stripInlineMarkdown(s: string): string {
	return s
		.replace(/`([^`]+)`/g, '$1')           // inline code
		.replace(/\*\*([^*]+)\*\*/g, '$1')      // bold
		.replace(/__([^_]+)__/g, '$1')          // bold
		.replace(/\*([^*]+)\*/g, '$1')          // italic
		.replace(/_([^_]+)_/g, '$1')            // italic
		.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links
		.replace(/<!--[\s\S]*?-->/g, '')        // HTML comments / para ids
		.trim();
}

function extractFirstHeading(body: string): string | undefined {
	// Match any `# …` / `## …` / `### …` heading anywhere in the body. The
	// French manuscript uses `## 27 — Aphasie` at the top of every scene
	// file; that's the cleanest title source when frontmatter.title is unset.
	const m = body.match(/^#{1,6}\s+(.+?)\s*$/m);
	if (!m) { return undefined; }
	return stripInlineMarkdown(m[1]).trim() || undefined;
}

function extractFirstH1(body: string): string | undefined {
	const m = body.match(/^#\s+(.+)$/m);
	return m ? m[1].trim() : undefined;
}

function extractFirstSentence(body: string): string | undefined {
	const para = firstParagraphPreview(body);
	const m = para.match(/^([^.!?]{1,180}[.!?])/);
	return (m ? m[1] : para).trim() || undefined;
}

function humanizeFolderName(s: string): string {
	return s.replace(/^\d+[-_\s]*/, '').replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();
}

function humanizeFileName(s: string): string {
	return humanizeFolderName(s.replace(/\.[^.]+$/, ''));
}

function numberFromFileName(s: string): number | undefined {
	const m = s.match(/^(\d+)/);
	return m ? Number(m[1]) : undefined;
}

function stringOf(v: unknown): string | undefined {
	if (typeof v === 'string' && v.length > 0) { return v; }
	if (typeof v === 'number') { return String(v); }
	return undefined;
}

// Accept either a YAML array (`characters_present: [Maren, Iren]`) or a single
// scalar (`characters_present: Maren`) and promote the scalar to a one-element
// array. Comma-separated scalars are also split. This lets hand-edited
// frontmatter work without forcing users to learn YAML list syntax.
function stringArrayOf(v: unknown): string[] | undefined {
	if (Array.isArray(v)) {
		const arr = v.filter(x => typeof x === 'string' && (x as string).length > 0) as string[];
		return arr.length > 0 ? arr : undefined;
	}
	if (typeof v === 'string') {
		if (v.length === 0) { return undefined; }
		// Split on commas so `characters_present: Maren, Iren` Just Works.
		const parts = v.split(',').map(s => s.trim()).filter(Boolean);
		return parts.length > 0 ? parts : undefined;
	}
	if (typeof v === 'number') { return [String(v)]; }
	return undefined;
}

function sum<T>(arr: T[], fn: (t: T) => number): number {
	return arr.reduce((a, t) => a + fn(t), 0);
}

function slugify(s: string): string {
	return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
		.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
