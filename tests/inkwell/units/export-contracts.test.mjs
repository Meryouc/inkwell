import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import * as ts from 'typescript';
import { pathToFileURL } from 'node:url';

async function loadExportService(t) {
	const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'inkwell-export-modules-'));
	t.after(() => fsp.rm(dir, { recursive: true, force: true }));
	await fsp.writeFile(path.join(dir, 'package.json'), '{"type":"module"}', 'utf8');
	for (const name of ['frontmatter', 'miniZip', 'inkwellBridge', 'exportService']) {
		const source = fs.readFileSync(path.resolve(`src/vs/inkwell/browser/services/${name}.ts`), 'utf8');
		const js = ts.transpileModule(source, { compilerOptions: { module: 'esnext', target: 'es2022' } }).outputText;
		await fsp.writeFile(path.join(dir, `${name}.js`), js, 'utf8');
	}
	return import(`${pathToFileURL(path.join(dir, 'exportService.js')).href}?${Date.now()}`);
}

function nodeAdapter() {
	return {
		async readText(p) { return fsp.readFile(p, 'utf8'); },
		async writeText(p, content) { await fsp.mkdir(path.dirname(p), { recursive: true }); await fsp.writeFile(p, content, 'utf8'); },
		async writeBinary(p, base64) { await fsp.mkdir(path.dirname(p), { recursive: true }); await fsp.writeFile(p, Buffer.from(base64, 'base64')); },
		async exists(p) { try { await fsp.access(p); return true; } catch { return false; } },
		async isDirectory(p) { try { return (await fsp.stat(p)).isDirectory(); } catch { return false; } },
		async listEntries(p) { return fsp.readdir(p); },
		async stat(p) { const s = await fsp.stat(p); return { mtimeMs: s.mtimeMs, size: s.size, isDir: s.isDirectory() }; },
		async mkdir(p) { await fsp.mkdir(p, { recursive: true }); },
		async rename(from, to) { await fsp.rename(from, to); },
		async remove(p) { await fsp.rm(p, { recursive: true, force: true }); },
		async copy(from, to) { await fsp.cp(from, to, { recursive: true }); },
		join: path.join,
		basename: path.basename,
		dirname: path.dirname,
		extname: path.extname,
		homedir: os.homedir,
	};
}

async function fixture(t) {
	const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'inkwell-export-project-'));
	t.after(() => fsp.rm(root, { recursive: true, force: true }));
	const scenes = [];
	const chapterScenes = [];
	for (let i = 1; i <= 32; i++) {
		const file = path.join(root, 'manuscript', `scene-${i}.md`);
		const leading = i === 1 ? ('alpha '.repeat(600) + 'TAILMARKER ') : '';
		const body = leading + ('sentence cadence image memory consequence '.repeat(460));
		await fsp.mkdir(path.dirname(file), { recursive: true });
		await fsp.writeFile(file, `---\ntitle: Scene ${i}\n---\n\n${body}\n`, 'utf8');
		chapterScenes.push({ path: file, title: `Scene ${i}`, wordCount: 2300, summary: '' });
	}
	scenes.push({
		id: 'act-1',
		title: 'Act One',
		wordCount: 75000,
		chapters: [{ id: 'chapter-1', title: 'Chapter One', wordCount: 75000, scenes: chapterScenes }],
	});
	return {
		root,
		project: { title: 'A Serious Novel', subtitle: 'A Draft', genre: 'literary', manuscript: scenes },
	};
}

test('TC-EXPORT-001 - novel-sized Shunn RTF includes professional manuscript structures', async t => {
	const { exportProject } = await loadExportService(t);
	const { root, project } = await fixture(t);
	const out = path.join(root, 'exports', 'submission.rtf');
	await exportProject(project, nodeAdapter(), out, {
		format: 'rtf',
		includeFrontMatter: false,
		manuscriptFormat: true,
		contestPreset: 'sfwa',
		authorHeader: ['Jane Author', '123 Writing Lane', 'jane@example.com'],
	});
	const rtf = await fsp.readFile(out, 'utf8');
	assert.match(rtf, /Author \/ A SERIOUS NOVEL \//);
	assert.match(rtf, /\\chpgn/);
	assert.match(rtf, /about [\d,]+ words/);
	assert.match(rtf, /Jane Author/);
	assert.match(rtf, /Chapter 1/);
});

test('TC-EXPORT-002 - novel-sized HTML, EPUB, and agent package preserve content while bounding the sample', async t => {
	const { exportProject } = await loadExportService(t);
	const { root, project } = await fixture(t);
	const fa = nodeAdapter();
	const htmlOut = path.join(root, 'exports', 'book.html');
	const epubOut = path.join(root, 'exports', 'book.epub');
	const zipOut = path.join(root, 'exports', 'agent.zip');
	await exportProject(project, fa, htmlOut, { format: 'html', includeFrontMatter: false, manuscriptFormat: true });
	await exportProject(project, fa, epubOut, { format: 'epub', includeFrontMatter: false, manuscriptFormat: false });
	await exportProject(project, fa, zipOut, { format: 'agent-package', includeFrontMatter: false, manuscriptFormat: true, firstNPages: 2 });

	const html = await fsp.readFile(htmlOut, 'utf8');
	assert.match(html, /A Serious Novel/);
	assert.match(html, /Scene 32/);
	const epub = (await fsp.readFile(epubOut)).toString('utf8');
	assert.match(epub, /application\/epub\+zip/);
	assert.match(epub, /OEBPS\/content\.opf/);
	const pkg = (await fsp.readFile(zipOut)).toString('utf8');
	assert.match(pkg, /review every file before submitting/i);
	assert.match(pkg, /Excerpt ends at the requested page limit/);
	assert.doesNotMatch(pkg, /TAILMARKER/);
});

test('TC-EXPORT-003 - export UI exposes implemented proof-oriented delivery choices only', () => {
	const dialog = fs.readFileSync(path.resolve('src/vs/inkwell/browser/ui/ExportDialog.tsx'), 'utf8');
	const service = fs.readFileSync(path.resolve('src/vs/inkwell/browser/services/exportService.ts'), 'utf8');
	assert.match(dialog, /Agent preparation ZIP/);
	assert.match(dialog, /Confirm the recipient\\'s current requirements before submitting/);
	assert.doesNotMatch(dialog, /agent-ready|glimmer-train|one-story|pushcart/i);
	assert.doesNotMatch(service, /kelly-link|glimmer-train|one-story|pushcart/);
});
