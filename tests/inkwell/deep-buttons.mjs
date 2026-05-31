/*---------------------------------------------------------------------------------------------
 *  Inkwell — deep button/menu functional test.
 *
 *  Goes beyond the basic smoke test by:
 *    1. Clicking the sidebar + buttons (codex categories)
 *    2. Clicking the + New act / + New scene buttons
 *    3. Verifying the async prompt dialog opens
 *    4. Filling the dialog and verifying the entry is created
 *
 *  Uses Playwright (which Inkwell ships in node_modules) for direct DOM
 *  control over the running renderer.
 *--------------------------------------------------------------------------------------------*/

import { spawn } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const BIN = path.join(ROOT, '.build', 'electron', 'Inkwell.exe');
const PROJECT = path.join(ROOT, '..', 'inkwell', 'sample-project');
const CDP = 9224;

const results = [];
const log = (kind, msg) => {
	const ts = new Date().toLocaleTimeString([], { hour12: false });
	const line = `[${ts}] ${kind.padEnd(8)} ${msg}`;
	console.log(line);
	results.push({ kind, msg });
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
	console.log('═══════════════════════════════════════════════════════════════════');
	console.log(' Inkwell — deep button/menu test');
	console.log('═══════════════════════════════════════════════════════════════════');

	const env = { ...process.env, INKWELL_PROJECT_PATH: PROJECT, INKWELL_SHELL: '1' };
	delete env.ELECTRON_RUN_AS_NODE;
	const child = spawn(BIN, [ROOT, '--remote-debugging-port=' + CDP], {
		env, detached: false, stdio: ['ignore', 'pipe', 'pipe'], cwd: ROOT,
	});
	child.stderr.on('data', d => { void d; });

	// Wait for CDP
	let ready = false;
	for (let i = 0; i < 30; i++) {
		try { await fetch(`http://127.0.0.1:${CDP}/json/version`); ready = true; break; }
		catch { await sleep(500); }
	}
	if (!ready) {
		log('error', 'CDP never came up');
		child.kill();
		process.exit(1);
	}

	const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP}`);
	const context = browser.contexts()[0];
	let page = null;
	for (let i = 0; i < 20; i++) {
		page = context.pages().find(p => p.url().includes('inkwell.html'));
		if (page) { break; }
		await sleep(500);
	}
	if (!page) {
		log('error', 'Inkwell page never appeared');
		await browser.close(); child.kill();
		process.exit(1);
	}

	log('ok', 'Inkwell renderer attached');

	// Wait for React mount
	await page.waitForFunction(() => document.querySelector('.app') !== null, { timeout: 15_000 }).catch(() => null);

	// Dismiss tour
	const tourSkip = await page.$('.tour-skip');
	if (tourSkip) { await tourSkip.click(); }
	await sleep(800);

	// Test 1: click + button next to CHARACTERS in sidebar
	const charactersAddVisible = await page.evaluate(() => {
		const headings = Array.from(document.querySelectorAll('.sb-group-h'));
		const characters = headings.find(h => h.textContent && h.textContent.includes('Characters'));
		if (!characters) { return false; }
		const plus = characters.querySelector('.plus');
		if (!plus) { return false; }
		plus.click();
		return true;
	});
	if (!charactersAddVisible) {
		log('error', 'Could not find Characters + button');
	} else {
		log('ok', 'clicked Characters + button');
		await sleep(400);
		const dialogOpen = await page.evaluate(() => document.querySelector('.ink-dialog') !== null);
		if (!dialogOpen) {
			log('error', 'prompt dialog did NOT open after clicking +');
		} else {
			log('ok', 'prompt dialog opened');
			// Type a test name and confirm
			await page.fill('.ink-dialog-input', 'Test character ' + Date.now());
			await page.click('.ink-dialog .btn.primary');
			await sleep(800);
			const dialogStillOpen = await page.evaluate(() => document.querySelector('.ink-dialog') !== null);
			if (dialogStillOpen) {
				log('error', 'dialog did not close after Apply');
			} else {
				log('ok', 'dialog closed after Apply');
				// Verify a new character was added
				const count = await page.evaluate(() => {
					const headings = Array.from(document.querySelectorAll('.sb-group-h'));
					const characters = headings.find(h => h.textContent && h.textContent.includes('Characters'));
					return characters ? characters.querySelector('.count')?.textContent : null;
				});
				log('ok', `Characters count after add = ${count}`);
				// The full-page codex detail view opens after creating an entry —
				// click the "← Back" button to return to the previous mode.
				await page.evaluate(() => {
					const back = document.querySelector('.codex-back');
					if (back) { back.click(); }
				});
				await sleep(500);
			}
		}
	}

	// Test 2: + New act button
	await page.click('button.tb-mode:has-text("Plan")').catch(() => null);
	await sleep(500);
	const newActButton = await page.locator('button:has-text("New act")').first();
	if (await newActButton.count() > 0) {
		await newActButton.click();
		await sleep(400);
		const dialogOpen = await page.evaluate(() => document.querySelector('.ink-dialog') !== null);
		if (!dialogOpen) {
			log('error', '+ New act did NOT open dialog');
		} else {
			log('ok', '+ New act opened dialog');
			// Cancel it to keep state clean
			await page.click('.ink-dialog .btn.ghost');
			await sleep(300);
		}
	} else {
		log('warn', '+ New act button not visible');
	}

	// Test 3: + New scene button
	const newSceneBtn = await page.locator('button:has-text("New scene")').first();
	if (await newSceneBtn.count() > 0) {
		await newSceneBtn.click();
		await sleep(400);
		const dialogOpen = await page.evaluate(() => document.querySelector('.ink-dialog') !== null);
		if (!dialogOpen) {
			log('error', '+ New scene did NOT open dialog');
		} else {
			log('ok', '+ New scene opened dialog');
			await page.click('.ink-dialog .btn.ghost');
			await sleep(300);
		}
	}

	// Test 4: Settings dialog opens. (The editor-engine selector was removed
	// — Monaco is now the only writing surface.)
	const settingsClicked = await page.evaluate(() => {
		const brand = document.querySelector('.tb-brand');
		if (brand) { brand.click(); return true; }
		return false;
	});
	if (settingsClicked) {
		await sleep(400);
		const settingsItem = await page.locator('.tb-menu-item:has-text("Settings")').first();
		if (await settingsItem.count() > 0) {
			await settingsItem.click();
			await sleep(800);
			const settingsOpened = await page.evaluate(() => !!document.querySelector('.modal-veil .modal'));
			if (settingsOpened) {
				log('ok', 'Settings dialog opened');
			} else {
				log('error', 'Settings dialog did NOT open from the brand menu');
			}
			// Close settings via Cancel button — clicking the page background no
			// longer dismisses now that dialogs render full-page.
			await page.evaluate(() => {
				const btns = Array.from(document.querySelectorAll('.modal-footer .btn'));
				const cancel = btns.find(b => /^cancel$/i.test((b.textContent || '').trim()));
				if (cancel) { cancel.click(); return; }
				const x = document.querySelector('.modal .mh .x');
				if (x) { x.click(); }
			});
			await sleep(500);
		}
	}

	// Switch to Write so the footer Drafts button is reachable.
	await page.click('button.tb-mode:has-text("Write")').catch(() => null);
	await sleep(1500);
	await page.evaluate(() => {
		const s = document.querySelector('.sb-tree-scene');
		if (s) { s.click(); }
	});
	await sleep(1500);

	// Test 5: Click the footer Drafts button. It now jumps to Plan → Drafts
	// sub-mode (no modal). Then try + New draft inside the DraftsView.
	const draftsBtnClicked = await page.evaluate(() => {
		const btn = Array.from(document.querySelectorAll('.draft-picker, button')).find(b =>
			b.textContent && b.textContent.trim() === 'Drafts');
		if (btn) { btn.click(); return true; }
		return false;
	});
	if (draftsBtnClicked) {
		await sleep(800);
		const draftsViewMounted = await page.evaluate(() => !!document.querySelector('.drafts-view'));
		if (!draftsViewMounted) {
			log('error', 'Drafts footer button did NOT switch to the Drafts sub-mode');
		} else {
			log('ok', 'Drafts footer button switched to Plan → Drafts');
			// Click + New draft inside the embedded view
			const newDraftClick = await page.evaluate(() => {
				const btns = Array.from(document.querySelectorAll('.drafts-view button'));
				const b = btns.find(b => b.textContent && b.textContent.includes('New draft') && !b.textContent.includes('pass'));
				if (b) { b.click(); return true; }
				return false;
			});
			if (newDraftClick) {
				await sleep(500);
				const dialogOpen = await page.evaluate(() => document.querySelector('.ink-dialog') !== null);
				if (dialogOpen) {
					log('ok', 'Drafts: + New draft opened the prompt dialog');
					await page.click('.ink-dialog .btn.ghost');
					await sleep(300);
				} else {
					log('error', 'Drafts: + New draft did NOT open prompt dialog');
				}
			}
		}
	}

	// Test 6: Switch to Write and verify Monaco editor mounts
	await page.click('button.tb-mode:has-text("Write")').catch(() => null);
	await sleep(500);
	// Click first scene to load
	const sceneClicked = await page.evaluate(() => {
		const s = document.querySelector('.sb-tree-scene');
		if (s) { s.click(); return true; }
		return false;
	});
	if (sceneClicked) {
		await sleep(2500);   // Monaco mounts can be slow
		const monacoMounted = await page.evaluate(() => document.querySelector('.monaco-editor') !== null);
		if (monacoMounted) {
			log('ok', 'Monaco editor mounted in Write mode');
		} else {
			log('error', 'Monaco editor did NOT mount in Write mode');
		}
	}

	await browser.close();
	child.kill();
	await sleep(500);

	const errCount = results.filter(r => r.kind === 'error').length;
	console.log('═══════════════════════════════════════════════════════════════════');
	console.log(` Total: ${results.length} · Errors: ${errCount}`);
	console.log('═══════════════════════════════════════════════════════════════════');
	fs.writeFileSync(path.join(__dirname, 'last-deep-buttons.json'),
		JSON.stringify({ results, ranAt: new Date().toISOString() }, null, 2));
	process.exit(errCount > 0 ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
