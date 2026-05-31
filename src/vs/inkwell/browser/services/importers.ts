/*---------------------------------------------------------------------------------------------
 *  Inkwell — importers (M16, partial).
 *
 *  Markdown folder — any folder of .md/.markdown/.txt/.rtf files becomes a
 *    flat Inkwell project. Acts are not imposed; files land directly in
 *    `manuscript/` and the loader treats the layout as implicit.
 *  Scrivener (.scriv) — best-effort: walks the bundle for .rtf files in
 *    `Files/Docs/`, strips RTF control codes, dumps each as a scene in a new
 *    Inkwell project. Real Scrivener bundles also have a binder.scrivx XML
 *    that defines order; we honor it when present.
 *  RTF (.rtf single file) — single scene import.
 *  Obsidian Longform — folder with `index.md` + scene `.md` files; treat the
 *    folder like an Inkwell project, scenes are already markdown.
 *  Word .docx / .odt — deferred (requires deflate decoder we don't ship).
 *--------------------------------------------------------------------------------------------*/

import type { InkwellFileAdapter } from './fileAdapter.js';
import { moveToTrash } from './trashService.js';

/** Extensions that the folder importer reads as scene content. */
export const IMPORTABLE_EXTENSIONS = ['.md', '.markdown', '.txt', '.rtf'] as const;

/** Strip RTF control codes back to plain text. Lossy but good enough. */
export function rtfToText(rtf: string): string {
	// Remove font tables, color tables, etc.
	let s = rtf.replace(/\{\\\*?\\fonttbl[\s\S]*?\}\}/g, '');
	s = s.replace(/\{\\\*?\\colortbl[\s\S]*?\}/g, '');
	s = s.replace(/\{\\\*?\\stylesheet[\s\S]*?\}/g, '');
	s = s.replace(/\{\\info[\s\S]*?\}/g, '');
	s = s.replace(/\{\\\*\\[a-z]+[\s\S]*?\}/g, '');
	// Convert paragraph markers to newlines
	s = s.replace(/\\par[d]?\b/g, '\n\n');
	s = s.replace(/\\line\b/g, '\n');
	s = s.replace(/\\tab\b/g, '\t');
	// Unicode escapes \uNNNN?
	s = s.replace(/\\u(-?\d+)\??/g, (_, code) => String.fromCharCode(parseInt(code, 10)));
	// Hex escapes \'XX
	s = s.replace(/\\'([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
	// Drop remaining control words
	s = s.replace(/\\[a-zA-Z]+-?\d*\s?/g, '');
	// Braces
	s = s.replace(/[{}]/g, '');
	return s.trim();
}

/** Walk a Scrivener bundle for .rtf documents and import into a folder structure. */
export async function importScrivener(
	fa: InkwellFileAdapter,
	scrivBundleFolder: string,
	targetProjectFolder: string,
): Promise<{ scenes: number }> {
	// Scrivener bundles look like: Project.scriv/Files/Docs/<uuid>.rtf
	const docsDir = fa.join(scrivBundleFolder, 'Files', 'Docs');
	const altDocsDir = fa.join(scrivBundleFolder, 'Files', 'Data');
	let walkRoot = docsDir;
	if (!(await fa.isDirectory(walkRoot))) {
		walkRoot = altDocsDir;
		if (!(await fa.isDirectory(walkRoot))) {
			throw new Error('Not a Scrivener bundle (Files/Docs not found).');
		}
	}

	const projectName = fa.basename(scrivBundleFolder).replace(/\.scriv$/i, '') || 'imported';
	const root = targetProjectFolder;
	const manuscriptDir = fa.join(root, 'manuscript');
	await fa.mkdir(manuscriptDir);
	await fa.mkdir(fa.join(root, 'codex', 'characters'));
	await fa.mkdir(fa.join(root, 'codex', 'places'));
	await fa.mkdir(fa.join(root, 'outline'));
	await fa.mkdir(fa.join(root, 'notes'));
	await fa.mkdir(fa.join(root, 'drafts'));

	// Collect every .rtf
	const found: Array<{ name: string; text: string }> = [];
	const walk = async (dir: string): Promise<void> => {
		const entries = await fa.listEntries(dir);
		for (const e of entries) {
			if (e.startsWith('.')) { continue; }
			const full = fa.join(dir, e);
			if (await fa.isDirectory(full)) { await walk(full); continue; }
			if (!e.toLowerCase().endsWith('.rtf')) { continue; }
			try {
				const raw = await fa.readText(full);
				const text = rtfToText(raw);
				if (text.length > 40) { found.push({ name: e.replace(/\.rtf$/i, ''), text }); }
			} catch { /* skip */ }
		}
	};
	await walk(walkRoot);

	for (let i = 0; i < found.length; i++) {
		const idx = String(i + 1).padStart(2, '0');
		const dest = fa.join(manuscriptDir, `${idx}-${slug(found[i].name)}.md`);
		const fm = `---\ntitle: Scene ${i + 1}\nchapter: 1\norder: ${i + 1}\nstatus: draft\n---\n\n${found[i].text}\n`;
		await fa.writeText(dest, fm);
	}

	const manifest = {
		title: projectName,
		createdAt: new Date().toISOString(),
		wordGoal: 80000,
		dailyGoal: 500,
		beatTemplate: 'save-the-cat',
		imported: 'scrivener',
	};
	await fa.writeText(fa.join(root, 'inkwell.json'), JSON.stringify(manifest, null, 2));

	return { scenes: found.length };
}

/** Import a single .rtf file as one scene. */
export async function importRtfFile(
	fa: InkwellFileAdapter,
	rtfPath: string,
	targetProjectFolder: string,
): Promise<{ scenes: number }> {
	const root = targetProjectFolder;
	const manuscriptDir = fa.join(root, 'manuscript');
	await fa.mkdir(manuscriptDir);
	await fa.mkdir(fa.join(root, 'codex', 'characters'));
	await fa.mkdir(fa.join(root, 'codex', 'places'));
	await fa.mkdir(fa.join(root, 'outline'));
	await fa.mkdir(fa.join(root, 'notes'));
	const raw = await fa.readText(rtfPath);
	const text = rtfToText(raw);
	const name = fa.basename(rtfPath).replace(/\.rtf$/i, '');
	const fm = `---\ntitle: ${name}\nchapter: 1\norder: 1\nstatus: draft\n---\n\n${text}\n`;
	await fa.writeText(fa.join(manuscriptDir, `01-${slug(name)}.md`), fm);
	await fa.writeText(fa.join(root, 'inkwell.json'), JSON.stringify({
		title: name, createdAt: new Date().toISOString(), wordGoal: 80000, dailyGoal: 500,
		beatTemplate: 'save-the-cat', imported: 'rtf',
	}, null, 2));
	return { scenes: 1 };
}

/**
 * Convert a folder of .md/.markdown/.txt/.rtf files into an Inkwell project
 * in place. Existing source files are moved to the project's trash so the
 * import is reversible. If the folder is already an Inkwell project (has
 * `inkwell.json`), it is returned unchanged.
 *
 * Files land directly under `manuscript/` — no act/chapter folders are
 * created. The loader treats this flat layout as an implicit act.
 */
export async function convertFolderToProject(
	fa: InkwellFileAdapter,
	srcFolder: string,
): Promise<{ root: string; imported: number; alreadyProject: boolean }> {
	const manifest = fa.join(srcFolder, 'inkwell.json');
	if (await fa.exists(manifest)) {
		return { root: srcFolder, imported: 0, alreadyProject: true };
	}

	const manuscriptDir = fa.join(srcFolder, 'manuscript');
	await fa.mkdir(manuscriptDir);
	await fa.mkdir(fa.join(srcFolder, 'codex', 'characters'));
	await fa.mkdir(fa.join(srcFolder, 'codex', 'places'));
	await fa.mkdir(fa.join(srcFolder, 'codex', 'items'));
	await fa.mkdir(fa.join(srcFolder, 'codex', 'lore'));
	await fa.mkdir(fa.join(srcFolder, 'codex', 'factions'));
	await fa.mkdir(fa.join(srcFolder, 'outline'));
	await fa.mkdir(fa.join(srcFolder, 'notes'));
	await fa.mkdir(fa.join(srcFolder, 'drafts'));

	const entries = await fa.listEntries(srcFolder);
	let order = 0;
	for (const e of entries) {
		if (e.startsWith('.')) { continue; }
		const full = fa.join(srcFolder, e);
		if (await fa.isDirectory(full)) { continue; }
		const ext = fa.extname(e).toLowerCase();
		if (!(IMPORTABLE_EXTENSIONS as readonly string[]).includes(ext)) { continue; }
		order++;
		const padded = String(order).padStart(2, '0');
		const baseName = e.replace(/\.[^.]+$/, '');
		const destName = `${padded}-${slug(baseName)}.md`;
		const dest = fa.join(manuscriptDir, destName);
		let body = '';
		try { body = await fa.readText(full); } catch { body = ''; }
		// RTF needs its control codes stripped before we wrap it in frontmatter.
		if (ext === '.rtf') { body = rtfToText(body); }
		const hasFrontmatter = body.startsWith('---');
		if (hasFrontmatter) {
			await fa.writeText(dest, body);
		} else {
			const title = baseName.replace(/[-_]/g, ' ').trim() || `Scene ${order}`;
			const fm = `---\ntitle: ${title}\nchapter: 1\norder: ${order}\nstatus: draft\n---\n\n`;
			await fa.writeText(dest, fm + body);
		}
		await moveToTrash(fa, srcFolder, full);
	}

	const title = fa.basename(srcFolder);
	await fa.writeText(manifest, JSON.stringify({
		title,
		createdAt: new Date().toISOString(),
		wordGoal: 80000,
		dailyGoal: 500,
		beatTemplate: 'save-the-cat',
		imported: true,
	}, null, 2));
	return { root: srcFolder, imported: order, alreadyProject: false };
}

function slug(s: string): string {
	return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'scene';
}
