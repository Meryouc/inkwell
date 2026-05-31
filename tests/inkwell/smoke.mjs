/*---------------------------------------------------------------------------------------------
 *  Inkwell smoke test runner.
 *
 *  Launches Inkwell.exe with --remote-debugging-port, connects via Playwright
 *  over CDP, walks through the three modes, and captures every console error
 *  + uncaught exception + failed network request + missing IPC handler.
 *
 *  Usage:
 *    node tests/inkwell/smoke.mjs                     (uses bundled sample-project)
 *    node tests/inkwell/smoke.mjs --project <path>    (open a specific manuscript)
 *    node tests/inkwell/smoke.mjs --exe <path>        (test a packaged/installed executable)
 *    node tests/inkwell/smoke.mjs --artifacts <path>  (store report/screenshots outside the repo)
 *    node tests/inkwell/smoke.mjs --keep              (don't quit at end)
 *--------------------------------------------------------------------------------------------*/

import { spawn } from 'child_process';
import { chromium } from 'playwright';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const CDP_PORT = 9222;
const PROFILE = path.join(ROOT, '.build', 'smoke-profile-' + Date.now());

const args = process.argv.slice(2);
const KEEP = args.includes('--keep');
function valueAfter(flag) {
	const index = args.indexOf(flag);
	return index >= 0 ? args[index + 1] : undefined;
}
const exeArg = valueAfter('--exe');
const artifactsArg = valueAfter('--artifacts');
const INKWELL_EXE = exeArg ? path.resolve(exeArg) : path.join(ROOT, '.build', 'electron', 'Inkwell.exe');
const ARTIFACTS_ROOT = artifactsArg ? path.resolve(artifactsArg) : path.join(ROOT, 'tests', 'inkwell');
const projectArg = args.indexOf('--project');
const PROJECT = projectArg >= 0 ? args[projectArg + 1] : path.join(ROOT, '..', 'inkwell', 'sample-project');

if (!fs.existsSync(INKWELL_EXE)) {
	console.error(`✗ Inkwell.exe not found at ${INKWELL_EXE}`);
	process.exit(2);
}

const errors = [];
const warnings = [];
const actions = [];
const info = [];
let proc;

function record(kind, msg, extra) {
	const entry = { kind, msg: String(msg).slice(0, 800), extra: extra ? String(extra).slice(0, 400) : undefined };
	if (kind === 'error' || kind === 'crash' || kind === 'ipc-missing') { errors.push(entry); }
	else if (kind === 'warn') { warnings.push(entry); }
	else if (kind === 'action') { actions.push(entry); }
	else { info.push(entry); }
	const stamp = new Date().toISOString().slice(11, 19);
	console.log(`[${stamp}] ${kind.padEnd(13)} ${entry.msg}${entry.extra ? '\n              ' + entry.extra : ''}`);
}

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function connectWithRetry(port, attempts = 30) {
	for (let i = 0; i < attempts; i++) {
		try { return await chromium.connectOverCDP(`http://127.0.0.1:${port}`); }
		catch { await sleep(500); }
	}
	throw new Error(`Could not connect to CDP on port ${port} after ${attempts * 500}ms`);
}

async function findInkwellPage(browser, attempts = 30) {
	for (let i = 0; i < attempts; i++) {
		const contexts = browser.contexts();
		for (const ctx of contexts) {
			for (const page of ctx.pages()) {
				const url = page.url();
				if (url.includes('inkwell.html') || url.includes('inkwell-root')) { return page; }
				try {
					const found = await page.evaluate(() => !!document.getElementById('inkwell-root'));
					if (found) { return page; }
				} catch { /* skip */ }
			}
		}
		await sleep(500);
	}
	throw new Error('Could not find Inkwell renderer page');
}

async function clickIfPresent(page, selector, label) {
	try {
		const el = await page.$(selector);
		if (el) { await el.click(); record('action', `clicked ${label} (${selector})`); return true; }
	} catch (e) { record('warn', `click ${label} failed: ${e.message}`); }
	return false;
}

async function dismissOnboardingIfShown(page) {
	const skip = page.locator('.tour-skip').first();
	try {
		await skip.waitFor({ state: 'visible', timeout: 5000 });
		await skip.click({ timeout: 5000 });
		record('action', 'clicked onboarding skip (.tour-skip)');
	} catch {
		// A returning user has no tour to dismiss.
	}
}

async function main() {
	console.log('═══════════════════════════════════════════════════════════════════');
	console.log(' Inkwell smoke test');
	console.log(`   binary  : ${INKWELL_EXE}`);
	console.log(`   project : ${PROJECT}`);
	console.log(`   CDP port: ${CDP_PORT}`);
	console.log(`   profile : ${PROFILE}`);
	console.log('═══════════════════════════════════════════════════════════════════');

	const env = {
		...process.env,
		INKWELL_SHELL: '1',
		INKWELL_PROJECT_PATH: PROJECT,
	};
	delete env.ELECTRON_RUN_AS_NODE;

	const workspaceArg = path.join(ROOT, '.'); // path.join collapses .. and avoids the trailing-backslash quoting bug
	console.log(`   spawn   : ${INKWELL_EXE}`);
	console.log(`   args    : ${workspaceArg} --remote-debugging-port=${CDP_PORT}`);
	proc = spawn(INKWELL_EXE, [
		workspaceArg,
		`--remote-debugging-port=${CDP_PORT}`,
		`--user-data-dir=${PROFILE}`,
	], {
		env, detached: false, stdio: ['ignore', 'pipe', 'pipe'], cwd: ROOT,
	});
	proc.stdout.on('data', d => {
		const s = d.toString();
		for (const line of s.split(/\r?\n/)) {
			if (!line.trim()) { continue; }
			console.log(`  [stdout] ${line}`);
			if (/error|fail/i.test(line)) { record('warn', line.trim()); }
		}
	});
	proc.stderr.on('data', d => {
		const s = d.toString();
		for (const line of s.split(/\r?\n/)) {
			if (!line.trim()) { continue; }
			console.log(`  [stderr] ${line}`);
			if (/^DevTools listening on /.test(line.trim())) { record('info', line.trim()); }
			else { record('warn', line.trim()); }
		}
	});
	proc.on('exit', (code, sig) => record('warn', `process exited: code=${code} sig=${sig}`));

	const browser = await connectWithRetry(CDP_PORT);
	console.log(`✓ connected to CDP`);

	const page = await findInkwellPage(browser);
	console.log(`✓ found Inkwell page: ${page.url()}`);

	// Wire console + error capture BEFORE we drive UI
	page.on('console', msg => {
		const type = msg.type();
		if (type === 'error') { record('error', msg.text()); }
		else if (type === 'warning') { record('warn', msg.text()); }
	});
	page.on('pageerror', err => record('crash', err.message, err.stack));
	page.on('requestfailed', req => {
		const url = req.url();
		if (url.startsWith('devtools://') || url.startsWith('chrome-extension://')) { return; }
		record('warn', `request failed: ${url}`, req.failure()?.errorText);
	});

	// Wait for React mount + first auto-load
	await page.waitForFunction(
		() => document.getElementById('inkwell-root')?.children.length > 0,
		{ timeout: 15_000 },
	).catch(() => record('error', 'React never mounted'));
	await sleep(2000);

	// Dismiss onboarding through React so its tree remains internally coherent.
	// First-launch project loading can surface the tour after the renderer mounts.
	await dismissOnboardingIfShown(page);
	await sleep(500);

	// Detect bridge presence
	const bridgeOk = await page.evaluate(() => typeof window.inkwellNative === 'object');
	if (!bridgeOk) { record('error', 'window.inkwellNative bridge not exposed'); }
	else { record('action', 'bridge exposed'); }

	// Probe IPC handler list by calling get-env directly
	const envProbe = await page.evaluate(async () => {
		try { return { ok: true, value: await window.inkwellNative.ipc.invoke('inkwell:get-env') }; }
		catch (e) { return { ok: false, error: String(e) }; }
	});
	if (!envProbe.ok) { record('ipc-missing', 'inkwell:get-env failed', envProbe.error); }
	else { record('action', `inkwell:get-env OK (platform=${envProbe.value.PLATFORM})`); }

	// Walk modes
	for (const mode of ['Plan', 'Write', 'Edit']) {
		await clickIfPresent(page, `button.tb-mode:has-text("${mode}")`, `mode ${mode}`);
		await sleep(800);
	}

	// Try opening command palette — dispatch a real KeyboardEvent because Playwright's
	// `Control+P` doesn't always reach the renderer in Electron windows.
	await page.evaluate(() => {
		const ev = new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', ctrlKey: true, bubbles: true });
		window.dispatchEvent(ev);
	});
	await sleep(400);
	const cmdOpen = await page.evaluate(() => !!document.querySelector('.cmd'));
	if (!cmdOpen) { record('warn', 'command palette did not open on Ctrl+P'); }
	else {
		record('action', 'command palette opened');
		await page.evaluate(() => {
			const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
			window.dispatchEvent(ev);
		});
		await sleep(300);
	}

	// Try opening shortcuts dialog
	await page.evaluate(() => {
		const ev = new KeyboardEvent('keydown', { key: '?', bubbles: true });
		window.dispatchEvent(ev);
	});
	await sleep(400);
	const helpOpen = await page.evaluate(() => !!document.querySelector('.shortcut-group'));
	if (!helpOpen) { record('warn', 'shortcuts (?) did not open'); }
	else {
		record('action', 'shortcuts dialog opened');
		// Dismiss by clicking the veil (no Escape handler yet on dialogs).
		await page.evaluate(() => document.querySelector('.modal-veil')?.click());
		await sleep(300);
	}

	// Click first scene if Plan mode is showing it
	await clickIfPresent(page, 'button.tb-mode:has-text("Plan")', 'Plan again');
	await sleep(500);
	const opened = await clickIfPresent(page, '.scene', 'first scene card');
	if (opened) {
		await sleep(1500);
		const editorReady = await page.evaluate(() =>
			!!document.querySelector('.editor') || !!document.querySelector('.monaco-editor'));
		if (!editorReady) { record('error', 'Write editor did not mount after clicking a scene'); }
		else { record('action', 'Write editor mounted'); }
	}

	// Switch to Edit (was Review) and wait for compute
	await clickIfPresent(page, 'button.tb-mode:has-text("Edit")', 'Edit');
	await sleep(3000);
	const reviewReady = await page.evaluate(() => !!document.querySelector('.diag-card'));
	if (!reviewReady) { record('error', 'Review panels did not render'); }
	else { record('action', 'Review panels rendered'); }

	// Screenshot for visual review
	const shotsDir = path.join(ARTIFACTS_ROOT, 'screenshots', new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16));
	fs.mkdirSync(shotsDir, { recursive: true });
	for (const mode of ['Plan', 'Write', 'Edit']) {
		await clickIfPresent(page, `button.tb-mode:has-text("${mode}")`, `mode ${mode}`);
		await sleep(1500);
		await page.screenshot({ path: path.join(shotsDir, `${mode.toLowerCase()}.png`), fullPage: false }).catch(() => { });
	}

	// Final report
	console.log('═══════════════════════════════════════════════════════════════════');
	console.log(` Errors:   ${errors.length}`);
	console.log(` Warnings: ${warnings.length}`);
	console.log(` Actions:  ${actions.length}`);
	console.log(` Screenshots: ${shotsDir}`);
	console.log('═══════════════════════════════════════════════════════════════════');

	const report = { errors, warnings, actions, info, screenshotsDir: shotsDir, ranAt: new Date().toISOString() };
	fs.writeFileSync(path.join(ARTIFACTS_ROOT, 'last-run.json'), JSON.stringify(report, null, 2));

	if (!KEEP) {
		await browser.close().catch(() => { });
		proc.kill();
	}
	process.exit(errors.length > 0 ? 1 : 0);
}

main().catch(err => {
	console.error('Smoke test crashed:', err);
	if (proc) { try { proc.kill(); } catch { /* skip */ } }
	process.exit(2);
});
