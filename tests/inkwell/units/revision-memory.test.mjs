import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import * as ts from 'typescript';
import { pathToFileURL } from 'node:url';

async function loadModules(t) {
	const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'inkwell-revision-memory-'));
	t.after(() => fsp.rm(dir, { recursive: true, force: true }));
	await fsp.writeFile(path.join(dir, 'package.json'), '{"type":"module"}', 'utf8');
	for (const name of ['frontmatter', 'proseRiskPatterns', 'proseRisksService', 'echoFinder']) {
		const source = fs.readFileSync(path.resolve(`src/vs/inkwell/browser/services/${name}.ts`), 'utf8');
		const js = ts.transpileModule(source, { compilerOptions: { module: 'esnext', target: 'es2022' } }).outputText;
		await fsp.writeFile(path.join(dir, `${name}.js`), js, 'utf8');
	}
	return Promise.all([
		import(`${pathToFileURL(path.join(dir, 'proseRisksService.js')).href}?${Date.now()}`),
		import(`${pathToFileURL(path.join(dir, 'echoFinder.js')).href}?${Date.now()}`),
	]);
}

function projectWithScene(scenePath) {
	const scene = {
		path: scenePath,
		title: 'Salt Room',
		chapter: 1,
		order: 1,
		wordCount: 22,
		summary: '',
		status: 'draft',
		charactersPresent: [],
		protectedRegister: 'A formal deposition that must remain mannered.',
		protectedMotifs: ['salt'],
		intentionalRepetitions: ['cependant', 'salt'],
	};
	return {
		title: 'Revision Memory',
		language: 'fr',
		codex: { characters: [], places: [], items: [], lore: [], factions: [], symbols: [], arguments: [] },
		manuscript: [{
			id: 'a', dir: '', title: 'Act', wordCount: 22,
			chapters: [{ id: 'c', dir: '', title: 'Chapter', wordCount: 22, scenes: [scene] }],
		}],
	};
}

test('TC-REV-001 - protected scene annotations contextualize pattern and echo observations', async t => {
	const [{ analyzeProseRisks }, { findEchoes }] = await loadModules(t);
	const scenePath = 'scene.md';
	const project = projectWithScene(scenePath);
	const raw = '---\ntitle: Salt Room\n---\n\nCependant le sel reste. salt salt salt.\n\nCependant le sel revient.\n';
	const fa = { async readText() { return raw; } };

	const model = await analyzeProseRisks(project, fa);
	const however = model.scenes[0].findings.find(finding => finding.patternId === 'fr-cependant');
	assert.ok(however?.authorProtection?.includes('intentional repetition: cependant'));
	assert.ok(model.totals.contextualized >= 2);
	assert.ok(!model.totals.topPatterns.some(pattern => pattern.patternId === 'fr-cependant'));

	const echoes = await findEchoes(project, fa);
	const salt = echoes.find(hit => hit.word === 'salt');
	assert.ok(salt?.authorProtection?.includes('protected motif: salt'));
});
