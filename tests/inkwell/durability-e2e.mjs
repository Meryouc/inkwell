/*---------------------------------------------------------------------------------------------
 * Inkwell durability probe.
 *
 * Runs only against a disposable project and browser profile. It exercises
 * two manuscript-safety guarantees through the real Electron renderer:
 *   - switching scenes while autosave is pending never crosses document text
 *   - an external edit prevents autosave overwrite and surfaces a conflict
 *--------------------------------------------------------------------------------------------*/

import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const FIXTURE = path.join(ROOT, '.build', `durability-fixture-${Date.now()}`);
const PROFILE = path.join(ROOT, '.build', `durability-profile-${Date.now()}`);
const EXE = path.join(ROOT, '.build', 'electron', 'Inkwell.exe');
const PORT = 9341;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

let proc;
let browser;

function listScenes(dir) {
	const out = [];
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) { out.push(...listScenes(full)); }
		else if (entry.name.endsWith('.md')) { out.push(full); }
	}
	return out.sort();
}

async function connect() {
	for (let i = 0; i < 30; i++) {
		try { return await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`); }
		catch { await sleep(500); }
	}
	throw new Error('Electron debugging endpoint did not open');
}

async function findPage() {
	for (let i = 0; i < 30; i++) {
		for (const context of browser.contexts()) {
			for (const page of context.pages()) {
				if (page.url().includes('inkwell.html')) { return page; }
			}
		}
		await sleep(500);
	}
	throw new Error('Inkwell renderer page not found');
}

async function openScene(page, index) {
	await page.locator('button.tb-mode', { hasText: 'Plan' }).click();
	await page.evaluate(i => {
		const scene = document.querySelectorAll('.scene')[i];
		if (!(scene instanceof HTMLElement)) { throw new Error(`Scene card ${i} not found`); }
		scene.click();
	}, index);
	await page.locator('.monaco-editor').waitFor({ state: 'visible', timeout: 15_000 });
}

async function replaceText(page, text) {
	const input = page.locator('.monaco-editor textarea').first();
	await input.click({ force: true });
	await page.keyboard.press('Control+A');
	await page.keyboard.insertText(text);
}

async function main() {
	if (!fs.existsSync(EXE)) { throw new Error(`Missing application binary: ${EXE}`); }
	fs.mkdirSync(path.join(FIXTURE, 'manuscript', '01-act-one'), { recursive: true });
	fs.writeFileSync(path.join(FIXTURE, 'inkwell.json'), JSON.stringify({ title: 'Durability Probe' }, null, 2), 'utf8');
	fs.writeFileSync(
		path.join(FIXTURE, 'manuscript', '01-act-one', '01-alpha.md'),
		'---\ntitle: Alpha\nchapter: 1\norder: 1\nstatus: draft\n---\n\nAlpha original paragraph.\n',
		'utf8',
	);
	fs.writeFileSync(
		path.join(FIXTURE, 'manuscript', '01-act-one', '02-beta.md'),
		'---\ntitle: Beta\nchapter: 1\norder: 2\nstatus: draft\n---\n\nBeta original paragraph.\n',
		'utf8',
	);
	const scenes = listScenes(path.join(FIXTURE, 'manuscript'));
	if (scenes.length < 2) { throw new Error('Durability fixture needs at least two scenes'); }
	const [sceneA, sceneB] = scenes;
	const originalB = fs.readFileSync(sceneB, 'utf8');

	const env = { ...process.env, INKWELL_SHELL: '1', INKWELL_PROJECT_PATH: FIXTURE };
	delete env.ELECTRON_RUN_AS_NODE;
	proc = spawn(EXE, [ROOT, `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`], {
		env, detached: false, stdio: 'ignore', cwd: ROOT,
	});
	browser = await connect();
	const page = await findPage();
	await page.waitForFunction(() => document.getElementById('inkwell-root')?.children.length > 0, { timeout: 15_000 });
	await sleep(2000);
	const skip = page.locator('.tour-skip');
	if (await skip.count()) { await skip.click(); await sleep(300); }

	await openScene(page, 0);
	await replaceText(page, 'SCENE_A_AUTOSAVE_MARKER\n\nOnly scene A may contain this paragraph.');
	await openScene(page, 1);
	await sleep(1600);
	const savedA = fs.readFileSync(sceneA, 'utf8');
	const savedB = fs.readFileSync(sceneB, 'utf8');
	if (!savedA.includes('SCENE_A_AUTOSAVE_MARKER')) {
		throw new Error('Pending save did not commit scene A text');
	}
	if (savedB !== originalB) {
		throw new Error('Switching scenes changed scene B unexpectedly');
	}

	await openScene(page, 0);
	await replaceText(page, 'LOCAL_UNSAVED_MARKER\n\nThis must not overwrite an external edit.');
	const external = '---\ntitle: External version\n---\n\nEXTERNAL_DISK_MARKER\n';
	fs.writeFileSync(sceneA, external, 'utf8');
	await sleep(1600);
	if (fs.readFileSync(sceneA, 'utf8') !== external) {
		throw new Error('Autosave overwrote content changed outside Inkwell');
	}
	await page.getByText('Changed outside Inkwell - reopen or resolve before saving').waitFor({ timeout: 5000 });
	const recoverDir = path.join(FIXTURE, '.inkwell', 'recover');
	const recoveryBodies = fs.readdirSync(recoverDir)
		.filter(name => name.endsWith('.md'))
		.map(name => fs.readFileSync(path.join(recoverDir, name), 'utf8'));
	if (!recoveryBodies.some(body => body.includes('LOCAL_UNSAVED_MARKER'))) {
		throw new Error('Conflict did not create a recovery copy of local unsaved prose');
	}

	console.log('PASS: scene-switch autosave preserves document identity');
	console.log('PASS: external scene changes are not overwritten');
	console.log('PASS: conflict preserves local unsaved prose in recovery storage');
}

try {
	await main();
} finally {
	if (browser) { await browser.close().catch(() => undefined); }
	if (proc) { proc.kill(); }
}
