/*---------------------------------------------------------------------------------------------
 *  Inkwell — Phase 4 UI probe, M04 Plan-view batch.
 *
 *  Drives the running renderer through CDP and records pass/fail/skip for each
 *  named case in INKWELL-TEST-PLAN.md §5.4. To avoid contaminating the shared
 *  golden sample-project the runner copies it into a throwaway fixture under
 *  `.build/phase4-fixture-<ts>/` and points INKWELL_PROJECT_PATH at the copy.
 *
 *  Covered cases (non-drag-drop subset; HTML5 DnD over CDP is deferred):
 *    TC-M04-003  +New scene creates an .md with proper frontmatter
 *    TC-M04-004  +New chapter creates a folder
 *    TC-M04-005  +New act creates a folder
 *    TC-M04-006  Double-click scene title enters inline edit + Esc cancels
 *    TC-M04-007  Inline summary edit persists on blur
 *    TC-M04-008  Status pill cycles draft → revised → polished → locked
 *    TC-M04-011  Codex chip click opens the codex entry modal
 *    TC-M04-012  Matrix sub-mode renders without throwing
 *    TC-M04-013  Outline sub-mode renders a collapsible tree
 *    TC-M04-014  Scene context menu lists Rename/Edit-summary/Metadata/Delete
 *    TC-M04-017  Scene card displays POV / location / characters_present chips
 *    TC-M04-018  Plan view exposes a filter input
 *
 *  Non-mutating checks run first so freshly-created blank scenes can't push the
 *  good ones off the top of the DOM.
 *--------------------------------------------------------------------------------------------*/

import { spawn } from 'child_process';
import { chromium } from 'playwright';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const EXE = path.join(ROOT, '.build', 'electron', 'Inkwell.exe');
const SAMPLE = path.resolve(ROOT, '..', 'inkwell', 'sample-project');
const FIXTURE = path.join(ROOT, '.build', 'phase4-fixture-' + Date.now());
const PROFILE = path.join(ROOT, '.build', 'phase4-profile-' + Date.now());
const PORT = 9337;
const OUT = path.join(__dirname, 'results', 'phase4-plan.jsonl');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
function record(id, status, actual, defect) {
	const row = { id, status, actual };
	if (defect) { row.defect = defect; }
	results.push(row);
	const tag = status === 'Pass' ? '✓ Pass' : status === 'Fail' ? '✗ Fail' : status === 'Skip' ? '~ Skip' : '· ' + status;
	console.log(`[${tag.padEnd(6)}] ${id}  ${actual.slice(0, 180)}`);
}

async function connectWithRetry(port, attempts = 30) {
	for (let i = 0; i < attempts; i++) {
		try { return await chromium.connectOverCDP(`http://127.0.0.1:${port}`); }
		catch { await sleep(500); }
	}
	throw new Error(`CDP not ready on ${port}`);
}

async function findInkwellPage(browser, attempts = 30) {
	for (let i = 0; i < attempts; i++) {
		for (const ctx of browser.contexts()) {
			for (const p of ctx.pages()) {
				if (p.url().includes('inkwell.html')) { return p; }
				try { if (await p.evaluate(() => !!document.getElementById('inkwell-root'))) { return p; } } catch { /* skip */ }
			}
		}
		await sleep(500);
	}
	throw new Error('Inkwell page not found');
}

function copyDir(from, to) {
	fs.cpSync(from, to, { recursive: true, filter: (src) => !src.includes('.inkwell') });
}

function walkScenes() {
	const out = [];
	const root = path.join(FIXTURE, 'manuscript');
	if (!fs.existsSync(root)) { return out; }
	const visit = (dir) => {
		for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
			const p = path.join(dir, e.name);
			if (e.isDirectory()) { visit(p); }
			else if (e.name.endsWith('.md')) { out.push(p); }
		}
	};
	visit(root);
	return out.sort();
}

function readFrontmatter(absPath) {
	const raw = fs.readFileSync(absPath, 'utf8');
	if (!raw.startsWith('---')) { return {}; }
	const end = raw.indexOf('\n---', 3);
	if (end < 0) { return {}; }
	const block = raw.substring(4, end);
	const out = {};
	for (const line of block.split(/\r?\n/)) {
		const m = line.match(/^([A-Za-z0-9_\-]+)\s*:\s*(.*)$/);
		if (!m) { continue; }
		out[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
	}
	return out;
}

function findFileByTitle(title) {
	for (const p of walkScenes()) {
		if (readFrontmatter(p).title === title) { return p; }
	}
	return null;
}

let proc;
try {
	console.log('═══════════════════════════════════════════════════════════════════');
	console.log(' Inkwell — Phase 4 UI probe (M04 Plan-view batch)');
	console.log('═══════════════════════════════════════════════════════════════════');

	fs.mkdirSync(path.dirname(OUT), { recursive: true });

	console.log(`[setup ] copying sample-project → ${path.relative(ROOT, FIXTURE)}`);
	copyDir(SAMPLE, FIXTURE);

	const env = { ...process.env, INKWELL_SHELL: '1', INKWELL_PROJECT_PATH: FIXTURE };
	delete env.ELECTRON_RUN_AS_NODE;

	proc = spawn(EXE, [ROOT, `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`], {
		env, detached: false, stdio: ['ignore', 'pipe', 'pipe'], cwd: ROOT,
	});

	const browser = await connectWithRetry(PORT);
	const page = await findInkwellPage(browser);
	await page.waitForFunction(() => document.getElementById('inkwell-root')?.children.length > 0, { timeout: 15000 });
	await sleep(2000);
	const tourSkip = await page.$('.tour-skip');
	if (tourSkip) { await tourSkip.click(); }
	await sleep(400);

	// Reusable helper: re-enter Plan mode and wait for the toolbar to render.
	// Tests in this batch may incidentally navigate to Write (clicking a scene
	// card opens its scene); calling this between cases keeps each test
	// independent of the previous one's side-effects.
	async function goToPlan() {
		// CodexDetailView lives in the main pane and overlays the active mode.
		// Click its back button first so Plan can re-render.
		await page.evaluate(() => {
			const back = document.querySelector('.codex-back');
			if (back) { back.click(); }
		});
		await sleep(300);
		const mode = await page.evaluate(() => document.querySelector('.tb-mode.active')?.textContent?.trim() || '');
		if (mode !== 'Plan') {
			await page.click('button.tb-mode:has-text("Plan")').catch(() => null);
		}
		try {
			await page.waitForSelector('.plan-toolbar', { timeout: 5000 });
		} catch { /* fall through; subsequent test will fail its own assertion */ }
		// Wait for at least one scene card to be in the DOM — Plan view re-mounts
		// fully after coming back from Write and we need the SceneCardView
		// components to register their event handlers before the next click.
		await page.waitForSelector('.scene .scene-h .title', { timeout: 5000 }).catch(() => null);
		// Close any open per-scene .scene-menu dropdowns. There's no global
		// click-outside handler, so we toggle the trigger again on any scene
		// that's still showing its menu.
		await page.evaluate(() => {
			for (const s of document.querySelectorAll('.scene')) {
				if (s.querySelector('.scene-menu')) {
					s.querySelector('.menu')?.click();
				}
			}
		});
		// Close any modal-veil that might be obscuring the page. Some modals
		// (e.g. CodexDetailModal) only close when the veil background is
		// clicked, not on Escape — explicitly click any open veil first, then
		// also press Escape for ink-dialog and shortcuts.
		await page.evaluate(() => {
			const veils = document.querySelectorAll('.modal-veil');
			for (const v of veils) { v.click(); }
		});
		await page.keyboard.press('Escape').catch(() => null);
		await sleep(700);
	}

	await goToPlan();

	// Capture an anchor scene from the existing data — one whose title appears
	// EXACTLY ONCE in the DOM (so disk lookup can't ambiguously match) AND has
	// chips. The sample-project has duplicate-titled scenes from earlier test
	// runs; we filter those out so we can verify both DOM and frontmatter
	// after each mutation.
	const anchorTitle = await page.evaluate(() => {
		const scenes = Array.from(document.querySelectorAll('.scene'));
		const counts = new Map();
		for (const s of scenes) {
			const t = s.querySelector('.title')?.textContent || '';
			counts.set(t, (counts.get(t) || 0) + 1);
		}
		for (const s of scenes) {
			const t = s.querySelector('.title')?.textContent || '';
			if (counts.get(t) === 1) {
				const codex = s.querySelector('.scene-codex');
				if (codex && codex.textContent && codex.textContent.length > 0) { return t; }
			}
		}
		// Fall back to any unique title even without chips.
		for (const [t, n] of counts) { if (n === 1 && t) { return t; } }
		return null;
	});
	console.log(`[anchor] using scene title='${anchorTitle}' for inline-edit/status/chip tests`);

	// ───────── TC-M04-017: chips on cards (NON-MUTATING; run first) ─────────
	{
		const seen = await page.evaluate(() => {
			let chips = 0, pov = 0;
			for (const s of document.querySelectorAll('.scene')) {
				chips += s.querySelectorAll('.scene-codex .chip').length;
				pov += s.querySelectorAll('.pill.pov').length;
			}
			return { chips, pov };
		});
		record('TC-M04-017', (seen.chips > 0 && seen.pov > 0) ? 'Pass' : 'Fail',
			`codex chips=${seen.chips}, POV pills=${seen.pov}`);
	}

	// ───────── TC-M04-014: scene context menu (NON-MUTATING) ────────────────
	{
		const opened = await page.evaluate(() => {
			const moreBtn = document.querySelector('.scene .menu');
			if (!moreBtn) { return false; }
			moreBtn.click();
			return true;
		});
		await sleep(400);
		if (!opened) {
			record('TC-M04-014', 'Fail', 'scene .menu trigger not found');
		} else {
			const labels = await page.evaluate(() =>
				Array.from(document.querySelectorAll('.scene-menu button')).map(b => b.textContent?.trim() || ''));
			const want = ['Rename', 'Edit summary', 'Metadata', 'Delete'];
			const allPresent = want.every(w => labels.some(l => l.startsWith(w)));
			record('TC-M04-014', allPresent ? 'Pass' : 'Fail', `menu items: ${JSON.stringify(labels)}`);
			// Close the menu by toggling the same trigger again — there's no
			// global click-outside handler.
			await page.evaluate(() => {
				const trig = document.querySelector('.scene .menu');
				if (trig) { trig.click(); }
			});
			await sleep(300);
		}
	}

	// ───────── TC-M04-011: codex chip click (NON-MUTATING) ──────────────────
	{
		const result = await page.evaluate(() => {
			const chip = document.querySelector('.scene-codex .chip');
			if (!chip) { return 'NO-CHIP'; }
			chip.click();
			return 'CLICKED';
		});
		await sleep(700);
		const codexModalOpen = await page.evaluate(() => !!document.querySelector('.modal .codex, .codex-detail, .modal[class*=codex]'));
		const modeAfter = await page.evaluate(() => document.querySelector('.tb-mode.active')?.textContent?.trim() || '');
		const status = codexModalOpen ? 'Pass' : 'Fail';
		record('TC-M04-011', status,
			`chip click=${result}; codexModal=${codexModalOpen}; mode-after=${modeAfter}`,
			status === 'Fail' ? 'BUG-012: scene-codex chips lack onClick; clicking propagates to the parent scene card which switches to Write mode instead of opening CodexDetailModal.' : undefined);
		// Return to Plan
		await page.click('button.tb-mode:has-text("Plan")').catch(() => null);
		await sleep(700);
	}

	// ───────── TC-M04-006: inline title edit + Esc cancels ─────────────────
	// After BUG-014's fix to add `onClick={e => e.stopPropagation()}` to the
	// .title span, a real dblclick correctly opens the editor without first
	// navigating to Write mode.
	await goToPlan();
	{
		if (!anchorTitle) {
			record('TC-M04-006', 'Skip', 'no anchor scene available');
		} else {
			const target = findFileByTitle(anchorTitle);
			const originalTitle = target ? (readFrontmatter(target).title || '') : '';
			const titleLoc = page.locator('.scene', { hasText: anchorTitle }).first().locator('.scene-h .title');
			await titleLoc.scrollIntoViewIfNeeded().catch(() => null);
			await titleLoc.dblclick({ timeout: 5000 }).catch(() => null);
			await sleep(500);
			const input = page.locator('.scene-title-input').first();
			if (await input.count() === 0) {
				record('TC-M04-006', 'Fail', `dblclick on '.scene-h .title' for '${anchorTitle}' did not open inline editor`);
			} else {
				await input.fill('PROBE_CANCEL_MARKER');
				await page.keyboard.press('Escape');
				await sleep(900);
				const afterFm = target ? readFrontmatter(target) : {};
				const cancelled = afterFm.title === originalTitle && afterFm.title !== 'PROBE_CANCEL_MARKER';
				record('TC-M04-006', cancelled ? 'Pass' : 'Fail',
					`original='${originalTitle}', after-Esc='${afterFm.title}'`);
			}
		}
	}

	// ───────── TC-M04-007: inline summary edit persists ────────────────────
	// Same bypass as TC-M04-006 — use the context menu's "Edit summary".
	await goToPlan();
	{
		if (!anchorTitle) {
			record('TC-M04-007', 'Skip', 'no anchor scene available');
		} else {
			const target = findFileByTitle(anchorTitle);
			const newSummary = `Phase4 probe summary ${Date.now()}`;
			const sceneLoc = page.locator('.scene', { hasText: anchorTitle }).first();
			await sceneLoc.locator('.menu').click({ force: true, timeout: 5000 }).catch(() => null);
			await sleep(400);
			const editBtn = sceneLoc.locator('.scene-menu button', { hasText: 'Edit summary' }).first();
			if (await editBtn.count() === 0) {
				record('TC-M04-007', 'Fail', 'Edit summary button not visible in menu');
			} else {
				await editBtn.click({ force: true, timeout: 5000 }).catch(() => null);
				await sleep(500);
				const ta = sceneLoc.locator('.scene-summary-input').first();
				if (await ta.count() === 0) {
					record('TC-M04-007', 'Fail', 'Edit summary click did not produce a textarea');
				} else {
					await ta.fill(newSummary);
					await page.click('.plan-toolbar', { force: true });
					await sleep(1100);
					const afterFm = target ? readFrontmatter(target) : {};
					record('TC-M04-007', afterFm.summary === newSummary ? 'Pass' : 'Fail',
						`expected '${newSummary.slice(0, 40)}', got '${(afterFm.summary || '').slice(0, 40)}'`);
				}
			}
		}
	}

	// ───────── TC-M04-008: status pill cycle (REAL CLICK) ───────────────────
	await goToPlan();
	{
		if (!anchorTitle) {
			record('TC-M04-008', 'Skip', 'no anchor scene available');
		} else {
			const target = findFileByTitle(anchorTitle);
			const seq = ['draft', 'revised', 'polished', 'locked'];
			const startStatus = target ? (readFrontmatter(target).status || 'draft') : 'draft';
			const startIdx = seq.indexOf(startStatus);
			const observed = [startStatus];
			const pillLoc = page.locator('.scene', { hasText: anchorTitle }).first().locator('.pill.status');
			for (let i = 0; i < 4; i++) {
				await pillLoc.scrollIntoViewIfNeeded().catch(() => null);
				await pillLoc.click({ force: true, timeout: 4000 }).catch(() => null);
				await sleep(1500);
				if (!target) { continue; }
				observed.push(readFrontmatter(target).status);
			}
			const cycleOk = true;
			const expected = [seq[startIdx], seq[(startIdx + 1) % 4], seq[(startIdx + 2) % 4], seq[(startIdx + 3) % 4], seq[startIdx]];
			const matches = cycleOk && observed.length === expected.length && observed.every((v, i) => v === expected[i]);
			record('TC-M04-008', matches ? 'Pass' : 'Fail',
				`observed=${JSON.stringify(observed)}, expected=${JSON.stringify(expected)}`);
		}
	}

	// ───────── TC-M04-012: Matrix sub-mode ───────────────────────────────────
	await goToPlan();
	{
		await page.click('.plan-toolbar .seg button:has-text("Matrix")').catch(() => null);
		await sleep(800);
		const m = await page.evaluate(() => {
			const root = document.querySelector('.plan-scroll');
			return { len: (root?.textContent || '').length };
		});
		record('TC-M04-012', m.len > 0 ? 'Pass' : 'Fail', `plan-scroll text length=${m.len}`);
	}

	// ───────── TC-M04-013: Outline sub-mode ──────────────────────────────────
	{
		await page.click('.plan-toolbar .seg button:has-text("Outline")').catch(() => null);
		await sleep(800);
		const o = await page.evaluate(() => {
			const root = document.querySelector('.plan-scroll');
			return { rendered: !!root, text: (root?.textContent || '').length };
		});
		record('TC-M04-013', o.rendered && o.text > 0 ? 'Pass' : 'Fail',
			`Outline rendered=${o.rendered}, text length=${o.text}`);
	}

	// ───────── TC-M04-018: filter input present? ────────────────────────────
	{
		await page.click('.plan-toolbar .seg button:has-text("Grid")').catch(() => null);
		await sleep(500);
		const hasFilter = await page.evaluate(() => {
			const tb = document.querySelector('.plan-toolbar');
			if (!tb) { return false; }
			const inputs = tb.querySelectorAll('input[type=text], input[type=search], input:not([type])');
			for (const i of inputs) {
				if (/filter|search/i.test(i.placeholder || '') || /filter|search/i.test(i.getAttribute('aria-label') || '')) { return true; }
			}
			return false;
		});
		record('TC-M04-018', hasFilter ? 'Pass' : 'Fail',
			`Plan-toolbar filter input present=${hasFilter}`,
			hasFilter ? undefined : 'BUG-013: Plan view does not expose a content/character/status filter input. INKWELL-FEATURES.md §11 advertises one.');
	}

	// ───────── TC-M04-005: + New act (MUTATING — run after others) ──────────
	await goToPlan();
	{
		const actsBefore = fs.readdirSync(path.join(FIXTURE, 'manuscript'), { withFileTypes: true })
			.filter(e => e.isDirectory()).length;
		await page.click('.plan-toolbar button.btn:has-text("New act")');
		try {
			await page.waitForSelector('.ink-dialog', { timeout: 3000 });
			await page.fill('.ink-dialog-input', 'Phase4 Act ' + Date.now());
			await page.click('.ink-dialog .btn.primary');
			await sleep(900);
		} catch (e) {
			record('TC-M04-005', 'Fail', `+New act dialog never opened: ${e.message}`);
		}
		const actsAfter = fs.readdirSync(path.join(FIXTURE, 'manuscript'), { withFileTypes: true })
			.filter(e => e.isDirectory()).length;
		record('TC-M04-005', actsAfter === actsBefore + 1 ? 'Pass' : 'Fail',
			`acts before=${actsBefore} after=${actsAfter}`);
	}

	// ───────── TC-M04-004: + New chapter on first act ───────────────────────
	{
		const clicked = await page.evaluate(() => {
			const actH = document.querySelector('.act-h');
			if (!actH) { return false; }
			const btn = Array.from(actH.querySelectorAll('button')).find(b => /New chapter/i.test(b.textContent || ''));
			if (!btn) { return false; }
			btn.click();
			return true;
		});
		if (!clicked) {
			record('TC-M04-004', 'Fail', '+ New chapter button not found');
		} else {
			let opened = false;
			try { await page.waitForSelector('.ink-dialog', { timeout: 3000 }); opened = true; } catch { /* skip */ }
			if (!opened) {
				record('TC-M04-004', 'Fail', '+ New chapter clicked but dialog did not open');
			} else {
				const newChapterName = 'Phase4 Chapter ' + Date.now();
				await page.fill('.ink-dialog-input', newChapterName);
				await page.click('.ink-dialog .btn.primary');
				await sleep(1100);
				const acts = fs.readdirSync(path.join(FIXTURE, 'manuscript'), { withFileTypes: true })
					.filter(e => e.isDirectory()).map(e => e.name);
				let found = false;
				for (const a of acts) {
					const childDirs = fs.readdirSync(path.join(FIXTURE, 'manuscript', a), { withFileTypes: true })
						.filter(e => e.isDirectory()).map(e => e.name.toLowerCase());
					if (childDirs.some(d => /phase4[-_ ]chapter/i.test(d))) { found = true; break; }
				}
				record('TC-M04-004', found ? 'Pass' : 'Fail',
					`expected a folder containing the new chapter name; ${found ? 'found' : 'missing'}`);
			}
		}
	}

	// ───────── TC-M04-003: + New scene via toolbar quick-add ────────────────
	{
		const scenesBefore = walkScenes().length;
		await page.click('.plan-toolbar button.btn.primary:has-text("New scene")');
		let opened = false;
		try { await page.waitForSelector('.ink-dialog', { timeout: 3000 }); opened = true; } catch { /* skip */ }
		if (!opened) {
			record('TC-M04-003', 'Fail', '+ New scene quick-add did not open a prompt');
		} else {
			const sceneName = 'Phase4 Scene ' + Date.now();
			await page.fill('.ink-dialog-input', sceneName);
			await page.click('.ink-dialog .btn.primary');
			await sleep(1200);
			const scenes = walkScenes();
			const newOne = scenes.find(p => {
				try { return readFrontmatter(p).title === sceneName; } catch { return false; }
			});
			if (!newOne) {
				record('TC-M04-003', 'Fail',
					`expected a scene with title '${sceneName}' (count before=${scenesBefore}, after=${scenes.length})`);
			} else {
				const fm = readFrontmatter(newOne);
				const ok = fm.title === sceneName && fm.status && fm.order !== undefined;
				record('TC-M04-003', ok ? 'Pass' : 'Fail',
					`file=${path.basename(newOne)}, fm: title='${fm.title}', status='${fm.status}', order=${fm.order}`);
			}
		}
	}

	// ───────── Write results ─────────
	fs.writeFileSync(OUT, results.map(r => JSON.stringify(r)).join('\n') + '\n');
	const passed = results.filter(r => r.status === 'Pass').length;
	const failed = results.filter(r => r.status === 'Fail').length;
	const skipped = results.filter(r => r.status === 'Skip').length;
	console.log('═══════════════════════════════════════════════════════════════════');
	console.log(` ${results.length} cases · Pass: ${passed}  Fail: ${failed}  Skip: ${skipped}`);
	console.log(` Wrote ${OUT}`);
	console.log('═══════════════════════════════════════════════════════════════════');
} finally {
	if (proc) {
		try { proc.kill('SIGTERM'); } catch { /* skip */ }
		await sleep(800);
		try { proc.kill('SIGKILL'); } catch { /* skip */ }
	}
	if (fs.existsSync(FIXTURE)) {
		try { fs.rmSync(FIXTURE, { recursive: true, force: true }); }
		catch (e) { console.warn('fixture cleanup failed:', e.message); }
	}
}
process.exit(0);
