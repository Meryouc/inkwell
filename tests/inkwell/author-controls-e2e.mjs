/*---------------------------------------------------------------------------------------------
 * Inkwell author-first controls probe.
 *
 * Uses a disposable project/profile through the real Electron renderer.
 * Verifies configurable status visibility, advisory-first Monaco selection
 * controls, and rendered Trash restoration.
 *--------------------------------------------------------------------------------------------*/

import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const stamp = Date.now();
const FIXTURE = path.join(ROOT, '.build', `author-controls-fixture-${stamp}`);
const PROFILE = path.join(ROOT, '.build', `author-controls-profile-${stamp}`);
const EXE = path.join(ROOT, '.build', 'electron', 'Inkwell.exe');
const PORT = 9343;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

let proc;
let browser;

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

function seedFixture() {
	const sceneDir = path.join(FIXTURE, 'manuscript', '01-act-one');
	const trashRoot = path.join(FIXTURE, '.inkwell', 'trash', 'ui-restore-note');
	const original = path.join(FIXTURE, 'notes', 'restored-note.md');
	const stored = path.join(trashRoot, 'restored-note.md');
	const collisionRoot = path.join(FIXTURE, '.inkwell', 'trash', 'ui-collision-note');
	const collisionOriginal = path.join(FIXTURE, 'notes', 'existing-note.md');
	const collisionStored = path.join(collisionRoot, 'existing-note.md');
	const draftRoot = path.join(FIXTURE, '.inkwell', 'trash', 'ui-restore-draft');
	const draftOriginal = path.join(FIXTURE, '.inkwell', 'drafts', 'd2');
	const draftStored = path.join(draftRoot, 'd2');
	const draftIndex = path.join(FIXTURE, '.inkwell', 'drafts', 'index.json');
	const baselineRoot = path.join(FIXTURE, '.inkwell', 'drafts', 'd1', 'manuscript', '01-act-one');
	fs.mkdirSync(sceneDir, { recursive: true });
	fs.mkdirSync(trashRoot, { recursive: true });
	fs.mkdirSync(collisionRoot, { recursive: true });
	fs.mkdirSync(draftStored, { recursive: true });
	fs.mkdirSync(baselineRoot, { recursive: true });
	fs.mkdirSync(path.dirname(collisionOriginal), { recursive: true });
	fs.mkdirSync(path.dirname(draftIndex), { recursive: true });
	fs.writeFileSync(path.join(FIXTURE, 'inkwell.json'), JSON.stringify({ title: 'Author Controls Probe', wordGoal: 50000 }, null, 2), 'utf8');
	fs.writeFileSync(
		path.join(sceneDir, '01-opening.md'),
		'---\ntitle: Opening\nchapter: 1\norder: 1\nstatus: draft\n---\n\nA quiet sentence waits for the writer to judge it on its own terms. Salt gathers at the sill.\n\nSalt whitens the table. Salt remains after everyone leaves.\n',
		'utf8',
	);
	fs.writeFileSync(
		path.join(baselineRoot, '01-opening.md'),
		'---\ntitle: Opening\nchapter: 1\norder: 1\nstatus: draft\n---\n\nA quiet sentence waits for the writer to judge it on its own terms.\n',
		'utf8',
	);
	fs.writeFileSync(stored, 'A restored working note.\n', 'utf8');
	fs.writeFileSync(path.join(trashRoot, 'trash.json'), JSON.stringify({
		id: 'ui-restore-note',
		originalPath: original,
		storedPath: stored,
		deletedAt: new Date().toISOString(),
		kind: 'author-content',
	}, null, 2), 'utf8');
	fs.writeFileSync(collisionOriginal, 'Current note must survive.\n', 'utf8');
	fs.writeFileSync(collisionStored, 'Discarded note remains recoverable.\n', 'utf8');
	fs.writeFileSync(path.join(collisionRoot, 'trash.json'), JSON.stringify({
		id: 'ui-collision-note',
		originalPath: collisionOriginal,
		storedPath: collisionStored,
		deletedAt: new Date(Date.now() - 1000).toISOString(),
		kind: 'author-content',
	}, null, 2), 'utf8');
	fs.writeFileSync(path.join(draftStored, 'draft-scene.md'), 'Preserved second draft.\n', 'utf8');
	fs.writeFileSync(path.join(draftRoot, 'trash.json'), JSON.stringify({
		id: 'ui-restore-draft',
		originalPath: draftOriginal,
		storedPath: draftStored,
		deletedAt: new Date(Date.now() - 2000).toISOString(),
		kind: 'draft',
		draft: {
			id: 'd2',
			number: 2,
			label: 'Second pass',
			createdAt: new Date(Date.now() - 3000).toISOString(),
			wordCount: 1400,
			pass: 'micro',
		},
	}, null, 2), 'utf8');
	fs.writeFileSync(draftIndex, JSON.stringify({
		currentDraft: 'live',
		drafts: [{
			id: 'd1',
			number: 1,
			label: 'Baseline before revision',
			createdAt: new Date(Date.now() - 5000).toISOString(),
			wordCount: 12,
			pass: 'macro',
		}],
	}, null, 2), 'utf8');
	fs.writeFileSync(path.join(FIXTURE, 'notes', 'editorial-decisions.json'), JSON.stringify([{
		findingKey: 'ai-review|saved-review|opening-pressure',
		decision: 'revise',
		source: 'ai-review',
		ruleId: 'last-line-test',
		ruleLabel: 'Ending Pressure Audit',
		excerpt: 'The opening may surrender its pressure too early.',
		updatedAt: new Date().toISOString(),
	}], null, 2), 'utf8');
	return { restoredPath: original, collisionOriginal, collisionStored, draftOriginal, draftIndex };
}

async function main() {
	if (!fs.existsSync(EXE)) { throw new Error(`Missing application binary: ${EXE}`); }
	const { restoredPath, collisionOriginal, collisionStored, draftOriginal, draftIndex } = seedFixture();
	const errors = [];
	const env = { ...process.env, INKWELL_SHELL: '1', INKWELL_PROJECT_PATH: FIXTURE };
	delete env.ELECTRON_RUN_AS_NODE;
	proc = spawn(EXE, [ROOT, `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`], {
		env, detached: false, stdio: 'ignore', cwd: ROOT,
	});
	browser = await connect();
	const page = await findPage();
	page.on('pageerror', error => errors.push(error.message));
	page.on('console', message => { if (message.type() === 'error') { errors.push(message.text()); } });
	await page.waitForFunction(() => document.getElementById('inkwell-root')?.children.length > 0, { timeout: 15_000 });
	await sleep(1000);
	const skip = page.locator('.tour-skip');
	if (await skip.count()) { await skip.click(); }
	const deniedIpc = await page.evaluate(async () => {
		try {
			await window.inkwellNative.ipc.invoke('inkwell:future-unreviewed-capability');
			return 'allowed';
		} catch (error) {
			return String(error.message || error);
		}
	});
	if (!deniedIpc.includes('IPC capability is not allowed')) {
		throw new Error(`Preload allowed an undeclared IPC capability: ${deniedIpc}`);
	}
	console.log('PASS: preload rejects undeclared privileged capabilities');
	const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
	for (const directive of [`base-uri 'none'`, `object-src 'none'`, `frame-src 'none'`, `connect-src 'self'`]) {
		if (!csp?.includes(directive)) { throw new Error(`Renderer CSP is missing ${directive}`); }
	}
	console.log('PASS: renderer CSP declares restrictive embed and network boundaries');
	const pdfPath = path.join(FIXTURE, 'exports', 'proof.pdf');
	fs.mkdirSync(path.dirname(pdfPath), { recursive: true });
	const pdfResult = await page.evaluate(async outPath => window.inkwellNative.ipc.invoke('inkwell:print-to-pdf', {
		html: '<!DOCTYPE html><html><body><h1>Proof</h1><p>Submission pagination check.</p></body></html>',
		outPath,
	}), pdfPath);
	if (!pdfResult.ok || !fs.existsSync(pdfPath) || !fs.readFileSync(pdfPath).subarray(0, 4).equals(Buffer.from('%PDF'))) {
		throw new Error(`PDF delivery probe failed: ${JSON.stringify(pdfResult)}`);
	}
	console.log('PASS: PDF delivery path emits a readable PDF container');

	await page.locator('button.tb-mode', { hasText: 'Plan' }).click();
	const openingCard = page.locator('.scene').filter({ hasText: 'Opening' }).first();
	await openingCard.locator('.menu').click();
	await openingCard.getByRole('button', { name: /Metadata/ }).click();
	const metadata = page.locator('.scene-meta-modal');
	await metadata.getByText('Revision intent').waitFor({ state: 'visible' });
	await metadata.locator('.meta-row').filter({ hasText: 'Must change' }).locator('input').fill('Strengthen the final pressure.');
	await metadata.locator('.meta-row').filter({ hasText: 'Must survive' }).locator('input').fill('The salt image and restraint.');
	await metadata.locator('.meta-row').filter({ hasText: 'This earns' }).locator('input').fill('A residue the next scene must answer.');
	await metadata.locator('.meta-row').filter({ hasText: 'Register' }).locator('input').fill('Deliberately spare witness voice.');
	await metadata.locator('.meta-row').filter({ hasText: 'Motifs' }).locator('input').fill('salt');
	await metadata.locator('.meta-row').filter({ hasText: 'Intentional repeats' }).locator('input').fill('salt');
	await metadata.getByRole('button', { name: 'Save', exact: true }).click();
	await openingCard.locator('.pill.intent', { hasText: 'Revision intent' }).waitFor({ state: 'visible' });
	await openingCard.locator('.pill.protected', { hasText: 'Protected' }).waitFor({ state: 'visible' });
	const sceneSource = fs.readFileSync(path.join(FIXTURE, 'manuscript', '01-act-one', '01-opening.md'), 'utf8');
	if (!sceneSource.includes('revision_must_change:') || !sceneSource.includes('intentional_repetitions:')) {
		throw new Error('Scene revision intent and protection metadata were not persisted');
	}
	await page.locator('button.tb-brand').click();
	await page.getByRole('button', { name: /Revision desk & writing record/ }).click();
	await page.getByRole('heading', { name: 'Revision desk' }).waitFor({ state: 'visible' });
	await page.getByText('Strengthen the final pressure.').waitFor({ state: 'visible' });
	await page.getByText('The opening may surrender its pressure too early.').waitFor({ state: 'visible' });
	await page.locator('.stats-record').filter({ hasText: 'Protected scene notes' }).filter({ hasText: '1' }).waitFor({ state: 'visible' });
	await page.locator('.revision-baseline', { hasText: 'Baseline before revision' }).waitFor({ state: 'visible' });
	await page.locator('.revision-diff-summary', { hasText: '1 changed scene' }).waitFor({ state: 'visible' });
	await page.locator('.revision-change', { hasText: 'Opening' }).waitFor({ state: 'visible' });
	await page.locator('.stats-modal button.x').click();
	console.log('PASS: scene revision intent and named-draft change evidence lead the revision desk');

	await page.locator('.scene .title', { hasText: 'Opening' }).click();
	await page.locator('.monaco-editor').waitFor({ state: 'visible', timeout: 15_000 });
	await page.locator('.write-toolbar .scene-name', { hasText: 'Opening' }).waitFor({ state: 'visible' });
	const openedView = page.locator('.monaco-editor .view-lines', { hasText: 'A quiet sentence waits for the writer' }).first();
	await openedView.waitFor({ state: 'visible' });
	const openedText = (await openedView.textContent() ?? '').replace(/\s+/g, ' ');
	if (!openedText.includes('A quiet sentence waits for the writer')) {
		throw new Error(`Clicking a scene title did not open its manuscript prose: ${JSON.stringify(openedText)}`);
	}
	console.log('PASS: visible scene title opens manuscript prose');
	await page.getByRole('button', { name: 'Continuation notes off', exact: true }).click();
	await page.getByRole('button', { name: 'Continuation notes shared', exact: true }).waitFor({ state: 'visible' });
	await page.getByRole('button', { name: 'Draft continuation...', exact: true }).click();
	await page.locator('.continuation-context-note', { hasText: 'scene notes included' }).waitFor({ state: 'visible', timeout: 5000 });
	await page.locator('.continuation-ghost').getByRole('button', { name: 'Dismiss', exact: true }).click();
	console.log('PASS: explicit continuation shares active-scene notes only after author choice');
	await page.locator('.footer').click({ button: 'right' });
	await page.locator('.footer-context-menu').waitFor({ state: 'visible' });
	const streakItem = page.locator('.footer-context-item').filter({ hasText: 'Writing streak' });
	await streakItem.locator('input').uncheck();
	const storedVisibility = await page.evaluate(() => localStorage.getItem('inkwell.statusFooter.visible.v1'));
	if (!storedVisibility || JSON.parse(storedVisibility).streak !== false) {
		throw new Error('Status visibility preference was not persisted');
	}
	if ((await page.locator('.footer').innerText()).includes('0-day streak')) {
		throw new Error('Hidden status-bar item is still rendered');
	}
	console.log('PASS: right-click status-bar visibility persists');
	await page.keyboard.press('Escape');

	const input = page.locator('.monaco-editor textarea').first();
	await input.click({ force: true });
	await page.keyboard.press('Control+A');
	await page.locator('.ink-sel-toolbar').waitFor({ state: 'visible', timeout: 5000 });
	await page.getByRole('button', { name: 'Scene notes off', exact: true }).click();
	await page.getByRole('button', { name: 'Scene notes shared', exact: true }).waitFor({ state: 'visible' });
	await page.getByRole('button', { name: 'Assess', exact: true }).click();
	await page.locator('.ink-sel-popover').waitFor({ state: 'visible', timeout: 5000 });
	await page.locator('.ink-sel-context-disclosure', { hasText: 'Included this scene' }).waitFor({ state: 'visible', timeout: 5000 });
	await page.getByRole('button', { name: 'Close', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
	if (await page.getByRole('button', { name: /Use alternative|Replace selection/ }).count()) {
		throw new Error('Advisory assessment exposed a prose-replacement action');
	}
	await page.getByRole('button', { name: 'Close', exact: true }).click();
	await page.getByRole('button', { name: 'Draft alternative...', exact: true }).click();
	await page.getByRole('button', { name: 'Tighten', exact: true }).waitFor({ state: 'visible' });
	console.log('PASS: Monaco selection exposes advisory-first AI controls with opt-in scene context');

	await page.locator('button.tb-mode', { hasText: 'Edit' }).click();
	await page.locator('button.review-tab', { hasText: 'Line' }).click();
	await page.locator('.echo-protection', { hasText: 'protected motif: salt' }).waitFor({ state: 'visible', timeout: 15_000 });
	console.log('PASS: repeat diagnostics retain author-protected motif context');

	await page.locator('button.review-tab', { hasText: 'AI Passes' }).click();
	await page.getByLabel('Include revision intent and protected voice notes in this AI context').check();
	await page.getByRole('button', { name: /Five-Perspective Panel/ }).click();
	await page.locator('.rp-output-body', { hasText: 'Local advisory fallback' }).waitFor({ state: 'visible', timeout: 15_000 });
	await page.locator('.rp-saved', { hasText: 'Saved' }).waitFor({ state: 'visible' });
	await page.locator('.rp-context-result', { hasText: 'Protected revision context shared for 1 annotated scene.' }).waitFor({ state: 'visible' });
	const reviewFiles = fs.readdirSync(path.join(FIXTURE, '.inkwell', 'reviews'));
	const savedReview = fs.readFileSync(path.join(FIXTURE, '.inkwell', 'reviews', reviewFiles[0]), 'utf8');
	if (!savedReview.includes('Revision intent and protected-voice notes: included for 1 annotated scene')) {
		throw new Error('Saved AI report did not disclose the inclusion of author-protected context');
	}
	await page.locator('.rp-output-body').evaluate(node => {
		const selection = window.getSelection();
		const range = document.createRange();
		const observation = [...node.querySelectorAll('p')].find(paragraph => paragraph.textContent?.includes('Recommendation')) ?? node;
		range.selectNodeContents(observation);
		selection.removeAllRanges();
		selection.addRange(range);
		node.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
	});
	await page.locator('.rp-selection', { hasText: 'Selected observation' }).waitFor({ state: 'visible' });
	await page.locator('.rp-selection').getByRole('button', { name: 'Revise', exact: true }).click();
	await page.locator('.rp-decisions', { hasText: 'NO ACTION until the author reads' }).waitFor({ state: 'visible' });
	const revisionLedger = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'notes', 'editorial-decisions.json'), 'utf8'));
	if (!revisionLedger.some(decision => decision.source === 'ai-review' && decision.decision === 'revise' && decision.findingKey.includes('.inkwell'))) {
		throw new Error('Selected AI review observation did not enter the editorial decision ledger');
	}
	console.log('PASS: selected AI advisory excerpts become explicit decisions with disclosed protected context');

	await page.locator('button.tb-brand').click();
	await page.getByRole('button', { name: /Trash & restore/ }).click();
	await page.getByRole('heading', { name: /Trash & restore/ }).waitFor({ state: 'visible' });
	const noteRow = page.locator('.trash-list li').filter({ hasText: 'restored-note.md' });
	await noteRow.getByRole('button', { name: 'Restore', exact: true }).click();
	await page.locator('.ink-dialog').getByRole('button', { name: 'Restore', exact: true }).click();
	for (let i = 0; i < 20 && !fs.existsSync(restoredPath); i++) { await sleep(100); }
	if (!fs.existsSync(restoredPath) || fs.readFileSync(restoredPath, 'utf8') !== 'A restored working note.\n') {
		throw new Error('Trash UI did not restore the author note');
	}
	console.log('PASS: Trash UI restores author content conservatively');

	const collisionRow = page.locator('.trash-list li').filter({ hasText: 'existing-note.md' });
	await collisionRow.getByRole('button', { name: 'Restore', exact: true }).click();
	await page.locator('.ink-dialog').getByRole('button', { name: 'Restore', exact: true }).click();
	await page.locator('.ai-error', { hasText: 'already exists' }).waitFor({ state: 'visible' });
	if (fs.readFileSync(collisionOriginal, 'utf8') !== 'Current note must survive.\n' || !fs.existsSync(collisionStored)) {
		throw new Error('Trash collision handling overwrote or discarded content');
	}
	console.log('PASS: Trash restore collision preserves both copies and reports the refusal');

	const draftRow = page.locator('.trash-list li').filter({ hasText: 'd2' });
	await draftRow.getByRole('button', { name: 'Restore', exact: true }).click();
	await page.locator('.ink-dialog').getByRole('button', { name: 'Restore', exact: true }).click();
	let restoredDraft = false;
	for (let i = 0; i < 20 && !restoredDraft; i++) {
		const index = JSON.parse(fs.readFileSync(draftIndex, 'utf8'));
		restoredDraft = fs.existsSync(path.join(draftOriginal, 'draft-scene.md'))
			&& index.drafts.some(draft => draft.id === 'd2');
		if (!restoredDraft) { await sleep(100); }
	}
	if (!restoredDraft) {
		throw new Error('Trash draft restoration did not restore content and its draft record');
	}
	console.log('PASS: Trash restores deleted drafts and re-registers them in Drafts');

	if (errors.length) { throw new Error(`Renderer errors: ${errors.join(' | ')}`); }
}

try {
	await main();
} finally {
	if (browser) { await browser.close().catch(() => undefined); }
	if (proc) { proc.kill(); }
}
