/*---------------------------------------------------------------------------------------------
 *  Inkwell — automated visual regression + bug sweeper.
 *
 *  Drives the running app through every view, dialog, and theme via Playwright/CDP
 *  and surfaces:
 *
 *    - pageerror / console.error / unhandled promise rejections (functional bugs)
 *    - low-contrast text (text-on-background luminance < WCAG-AA 4.5:1)
 *    - visible junk strings in the DOM ("undefined", "null", "[object Object]",
 *      "NLS MISSING", percent-key placeholders, JSON dumps, error stack traces)
 *    - missing icons / 404 image loads
 *    - layout overflow (horizontal scroll on prose-width content)
 *
 *  Captures one screenshot per visited view under tests/inkwell/results/sweep-<ts>/
 *  so visual issues are reviewable after the fact.
 *
 *  Usage:
 *      node tests/inkwell/visual-sweep.mjs                 (cream theme, default)
 *      node tests/inkwell/visual-sweep.mjs --all-themes    (all 4 themes)
 *      node tests/inkwell/visual-sweep.mjs --fast          (skip dialogs)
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
const FIXTURE = path.join(ROOT, '.build', 'visual-sweep-fixture-' + Date.now());
const PORT = 9340;
const STAMP = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const SHOT_DIR = path.join(__dirname, 'results', `sweep-${STAMP}`);
const REPORT = path.join(__dirname, 'results', `sweep-${STAMP}.md`);

const ARGS = new Set(process.argv.slice(2));
const ALL_THEMES = ARGS.has('--all-themes');
const FAST = ARGS.has('--fast');
const THEMES = ALL_THEMES ? ['cream', 'white', 'dark', 'amoled'] : ['cream'];

const sleep = ms => new Promise(r => setTimeout(r, ms));

const findings = [];
function add(severity, area, message, extra = {}) {
	findings.push({ severity, area, message, ...extra });
	const tag = severity === 'error' ? '✗' : severity === 'warn' ? '!' : '·';
	console.log(`[${tag}] ${area.padEnd(28)} ${message}${extra.detail ? ' — ' + extra.detail : ''}`);
}

// ─── Contrast helpers (WCAG 2.1) ─────────────────────────────────────────
const CONTRAST_AA_NORMAL = 4.5;
const CONTRAST_AA_LARGE = 3.0;

function parseRgb(str) {
	const m = str.match(/rgba?\(([^)]+)\)/);
	if (!m) { return null; }
	const parts = m[1].split(',').map(s => parseFloat(s.trim()));
	const [r, g, b, a = 1] = parts;
	return { r, g, b, a };
}
function srgbToLinear(c) { const cn = c / 255; return cn <= 0.03928 ? cn / 12.92 : Math.pow((cn + 0.055) / 1.055, 2.4); }
function relLum({ r, g, b }) { return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b); }
function blend(fg, bg) {
	const a = fg.a ?? 1;
	return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
}
function contrastRatio(fg, bg) {
	const fL = relLum(fg), bL = relLum(bg);
	const lighter = Math.max(fL, bL), darker = Math.min(fL, bL);
	return (lighter + 0.05) / (darker + 0.05);
}

// ─── Inkwell launcher ───────────────────────────────────────────────────
function copyFixture() {
	fs.cpSync(SAMPLE, FIXTURE, { recursive: true, filter: s => !s.includes('.inkwell') });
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

// ─── In-page checks ──────────────────────────────────────────────────────
const JUNK_PATTERNS = [
	{ re: /\bundefined\b/, name: 'literal "undefined"' },
	{ re: /\bnull\b/, name: 'literal "null"' },
	{ re: /\[object Object\]/, name: '[object Object]' },
	{ re: /NLS MISSING/, name: 'NLS MISSING' },
	{ re: /%[A-Z_][A-Z0-9_]*%/, name: 'unresolved %KEY% placeholder' },
	{ re: /\{\{\s*\w+\s*\}\}/, name: 'unresolved {{template}} placeholder' },
	{ re: /Error:\s+[A-Z]\w+Error/, name: 'visible error stack' },
	{ re: /at \w+\s+\(/, name: 'visible JS stack frame' },
];

async function checkVisibleJunk(page, area) {
	const text = await page.evaluate(() => {
		// Grab the *rendered* text of the visible UI, skipping <script> / <style>.
		const blacklist = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
		function walk(el) {
			if (!el || blacklist.has(el.tagName)) { return ''; }
			const style = el.nodeType === 1 ? getComputedStyle(el) : null;
			if (style && (style.display === 'none' || style.visibility === 'hidden')) { return ''; }
			let out = '';
			for (const n of el.childNodes) {
				if (n.nodeType === 3) { out += n.textContent + ' '; }
				else if (n.nodeType === 1) { out += walk(n) + ' '; }
			}
			return out;
		}
		return walk(document.body);
	});
	for (const p of JUNK_PATTERNS) {
		const m = text.match(p.re);
		if (m) {
			const ctx = text.substring(Math.max(0, m.index - 30), m.index + m[0].length + 30).replace(/\s+/g, ' ').trim();
			add('warn', area, p.name, { detail: `…${ctx}…` });
		}
	}
}

async function checkContrast(page, area) {
	// Sample every text-bearing element and compute its effective contrast.
	const hits = await page.evaluate((thresholds) => {
		const flagged = [];
		const els = document.body.querySelectorAll('*');
		// Some text elements visually float over an absolutely-positioned
		// "indicator" sibling (e.g. .tb-mode.active sits above .tb-mode-indicator
		// inside .tb-modes). Walking up the tree for a backing color finds the
		// wrong layer in those cases. Hard-skip the known classes.
		const SKIP_CLASS_PREFIXES = ['tb-mode'];
		const isFalsePositive = (el) =>
			SKIP_CLASS_PREFIXES.some(p => typeof el.className === 'string' && el.className.split(/\s+/).some(c => c.startsWith(p)));
		let scanned = 0;
		for (const el of els) {
			if (scanned > 1500) { break; } // bound the cost
			if (!el.childNodes || !el.childNodes.length) { continue; }
			if (isFalsePositive(el)) { continue; }
			let hasOwnText = false;
			for (const n of el.childNodes) {
				if (n.nodeType === 3 && n.textContent.trim().length >= 2) { hasOwnText = true; break; }
			}
			if (!hasOwnText) { continue; }
			scanned++;
			const cs = getComputedStyle(el);
			if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.5) { continue; }
			// Walk up the tree and ACCUMULATE backgrounds so a very-translucent
			// pill (e.g. rgba(0,0,0,0.03)) blends with its parent's actual color.
			// This matches what the user actually sees on screen.
			const parseRgb = (s) => {
				const m = s && s.match(/rgba?\(([^)]+)\)/);
				if (!m) { return null; }
				const p = m[1].split(',').map(x => parseFloat(x.trim()));
				return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] };
			};
			const blendInPage = (fg, bg) => {
				const a = fg.a;
				return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
			};
			let bgEl = el;
			let acc = { r: 251, g: 248, b: 241, a: 1 }; // cream paper fallback
			while (bgEl) {
				const layer = parseRgb(getComputedStyle(bgEl).backgroundColor);
				if (layer && layer.a > 0) {
					acc = blendInPage(layer, acc);
					if (layer.a >= 0.95) { break; } // opaque enough — stop walking up
				}
				bgEl = bgEl.parentElement;
			}
			const bg = `rgb(${Math.round(acc.r)}, ${Math.round(acc.g)}, ${Math.round(acc.b)})`;
			const fontSize = parseFloat(cs.fontSize);
			const fontWeight = parseFloat(cs.fontWeight) || 400;
			const large = (fontSize >= 18) || (fontSize >= 14 && fontWeight >= 700);
			flagged.push({
				fg: cs.color, bg,
				fontSize, fontWeight, large,
				text: (el.textContent || '').trim().slice(0, 80),
				tag: el.tagName.toLowerCase(),
				cls: typeof el.className === 'string' ? el.className.slice(0, 60) : '',
			});
		}
		return flagged;
	}, { CONTRAST_AA_NORMAL, CONTRAST_AA_LARGE });

	for (const h of hits) {
		const fg = parseRgb(h.fg), bg = parseRgb(h.bg);
		if (!fg || !bg) { continue; }
		const blended = blend(fg, bg);
		const ratio = contrastRatio(blended, bg);
		const limit = h.large ? CONTRAST_AA_LARGE : CONTRAST_AA_NORMAL;
		if (ratio < limit) {
			add('warn', `${area} contrast`,
				`${ratio.toFixed(2)}:1 (needs ${limit}:1) — "${h.text.replace(/\s+/g, ' ').slice(0, 60)}"`,
				{ detail: `<${h.tag}${h.cls ? ' class="' + h.cls + '"' : ''}> ${h.fg} on ${h.bg}` });
		}
	}
}

async function checkOverflow(page, area) {
	const wide = await page.evaluate(() => {
		const root = document.querySelector('.main') ?? document.body;
		return { sw: root.scrollWidth, cw: root.clientWidth };
	});
	if (wide.sw > wide.cw + 4) {
		add('warn', area, `main pane horizontally overflows (${wide.sw}px content vs ${wide.cw}px viewport)`);
	}
}

async function snap(page, area, label) {
	const file = path.join(SHOT_DIR, `${area.replace(/[^\w]+/g, '_')}__${label}.png`);
	try { await page.screenshot({ path: file, fullPage: false }); }
	catch (e) { add('warn', area, `screenshot failed: ${e.message}`); }
}

async function sweepView(page, area, label) {
	await sleep(500);
	await snap(page, area, label);
	await checkVisibleJunk(page, area);
	await checkOverflow(page, area);
	await checkContrast(page, area);
}

// ─── Navigation helpers ─────────────────────────────────────────────────
async function setTheme(page, name) {
	await page.evaluate((n) => {
		try {
			localStorage.setItem('inkwell.theme', JSON.stringify({ name: n, dyslexic: false, colorblind: false }));
		} catch { /* skip */ }
		document.documentElement.dataset.theme = n;
	}, name);
	await sleep(300);
}

async function goToPlanSub(page, sub) {
	await page.click('button.tb-mode:has-text("Plan")').catch(() => null);
	await sleep(400);
	await page.evaluate(() => { document.querySelector('.modal-veil .modal .mh .x')?.click(); });
	await sleep(200);
	await page.click(`.plan-toolbar .seg button:has-text("${sub}")`).catch(() => null);
	await sleep(500);
}

async function openDialogViaMenu(page, label) {
	// Open the project menu (brand) then click the matching item
	await page.click('.tb-brand').catch(() => null);
	await sleep(300);
	const ok = await page.evaluate((lbl) => {
		const items = Array.from(document.querySelectorAll('.tb-menu-item'));
		const item = items.find(i => i.textContent && i.textContent.trim().toLowerCase().startsWith(lbl.toLowerCase()));
		if (item) { item.click(); return true; }
		// menu may close itself; fall back to closing it
		return false;
	}, label);
	if (!ok) {
		// Close menu by clicking elsewhere
		await page.click('.topbar', { force: true }).catch(() => null);
	}
	await sleep(600);
}

async function closeAnyOpenDialog(page) {
	// The full-page dialogs close on X button; codex view closes on Back button.
	await page.evaluate(() => {
		document.querySelector('.codex-back')?.click();
		document.querySelector('.modal .mh .x')?.click();
	});
	await sleep(400);
}

// ─── Main ─────────────────────────────────────────────────────────────────
let proc;
try {
	console.log('═══════════════════════════════════════════════════════════════════');
	console.log(' Inkwell — visual + functional bug sweep');
	console.log('═══════════════════════════════════════════════════════════════════');
	fs.mkdirSync(SHOT_DIR, { recursive: true });
	copyFixture();

	const env = { ...process.env, INKWELL_SHELL: '1', INKWELL_PROJECT_PATH: FIXTURE };
	delete env.ELECTRON_RUN_AS_NODE;
	proc = spawn(EXE, [ROOT, `--remote-debugging-port=${PORT}`], { env, detached: false, stdio: ['ignore', 'pipe', 'pipe'], cwd: ROOT });

	const browser = await connectWithRetry(PORT);
	const page = await findInkwellPage(browser);

	const pageErrors = [];
	const consoleErrors = [];
	page.on('pageerror', e => { pageErrors.push(e.message); add('error', 'runtime', `pageerror: ${e.message.slice(0, 200)}`); });
	page.on('console', m => {
		if (m.type() === 'error') {
			const t = m.text();
			if (/Autofill\.|favicon\.ico|Failed to load resource:/.test(t)) { return; } // browser noise
			consoleErrors.push(t);
			add('error', 'runtime', `console.error: ${t.slice(0, 200)}`);
		}
	});
	page.on('response', r => {
		if (r.status() >= 400 && !r.url().startsWith('chrome-')) {
			add('warn', 'network', `HTTP ${r.status()} ${r.url().slice(0, 120)}`);
		}
	});

	await page.waitForFunction(() => document.getElementById('inkwell-root')?.children.length > 0, { timeout: 15000 });
	await sleep(2000);
	const tourSkip = await page.$('.tour-skip');
	if (tourSkip) { await tourSkip.click(); }
	await sleep(400);

	for (const theme of THEMES) {
		console.log(`\n══ theme: ${theme}\n`);
		await setTheme(page, theme);

		// 1. Plan sub-modes
		for (const sub of ['Grid', 'Corkboard', 'Outline', 'Beats', 'Relations', 'Drafts']) {
			await goToPlanSub(page, sub);
			await sweepView(page, `${theme}-plan-${sub.toLowerCase()}`, sub);
		}

		// 2. Write mode (with current scene)
		await page.click('button.tb-mode:has-text("Write")').catch(() => null);
		await sleep(700);
		await page.evaluate(() => { document.querySelector('.sb-tree-scene')?.click(); });
		await sleep(2500); // Monaco mount
		await sweepView(page, `${theme}-write`, 'scene-open');

		// 3. Edit mode (review)
		await page.click('button.tb-mode:has-text("Edit")').catch(() => null);
		await sleep(800);
		await sweepView(page, `${theme}-edit`, 'review');

		// 4. Codex detail — click a character chip whose name matches an actual
		// codex entry. We were on the Drafts sub-mode at the end of the loop
		// above, which doesn't render scene cards — explicitly switch back to
		// the Grid sub-mode so chips exist in the DOM. Wait for chips to render.
		await goToPlanSub(page, 'Grid');
		try {
			await page.waitForFunction(() => document.querySelectorAll('.scene .scene-codex .chip').length > 0, { timeout: 6000 });
		} catch { /* fixture may not have chips at all */ }
		await sleep(400);
		const chipResult = await page.evaluate(() => {
			// Build the set of names we KNOW exist in the codex from the sidebar.
			const known = new Set();
			document.querySelectorAll('.sb-group .sb-entry').forEach(e => {
				const t = (e.querySelector('.name')?.textContent || e.textContent || '').trim();
				if (t) { known.add(t.toLowerCase()); }
			});
			const allChips = Array.from(document.querySelectorAll('.scene .scene-codex .chip'))
				.map(c => (c.textContent || '').replace(/^[◇•·\s]+/, '').trim())
				.filter(Boolean);
			// First try the targeted match: a chip text that matches a sidebar entry.
			for (const c of document.querySelectorAll('.scene .scene-codex .chip')) {
				const raw = (c.textContent || '').replace(/^[◇•·\s]+/, '').trim();
				if (known.has(raw.toLowerCase())) { c.click(); return { clicked: raw, mode: 'matched', chips: allChips, candidates: known.size }; }
			}
			// Fallback: click the first chip whatever it says. If the wiring works
			// at all, the codex detail view should open.
			const first = document.querySelector('.scene .scene-codex .chip');
			if (first) { first.click(); return { clicked: first.textContent?.trim(), mode: 'first', chips: allChips, candidates: known.size }; }
			return { clicked: null, mode: 'no-chips', chips: [], candidates: known.size };
		});
		await sleep(900);
		const codexOpen = await page.evaluate(() => !!document.querySelector('.codex-detail'));
		if (codexOpen) {
			await sweepView(page, `${theme}-codex-detail`, 'identity');
			await page.click('.codex-detail .btn.ghost:has-text("Customize")').catch(() => null);
			await sleep(500);
			await sweepView(page, `${theme}-codex-template-editor`, 'open');
			await page.click('.modal-footer .btn:has-text("Cancel")').catch(() => null);
			await sleep(300);
		} else if (chipResult.mode === 'no-chips') {
			// Skip — fixture didn't render any codex chips, can't exercise the path.
			add('info', `${theme}-codex-detail`, 'skipped — no scene-codex chips visible in the loaded fixture');
		} else {
			add('warn', `${theme}-codex-detail`,
				`chip click did not open codex view (mode=${chipResult.mode}, clicked='${chipResult.clicked}', chips=${JSON.stringify(chipResult.chips.slice(0, 5))}, sidebar=${chipResult.candidates})`);
		}
		await closeAnyOpenDialog(page);

		// 5. Chat panel
		await page.click('.tb-chat-toggle').catch(() => null);
		await sleep(500);
		await sweepView(page, `${theme}-chat-panel`, 'open');
		await page.click('.tb-chat-toggle').catch(() => null); // close
		await sleep(300);

		if (FAST) { continue; }

		// 6. Every top-level dialog (Settings, About, Shortcuts, Spine, Argument, Stats, Fixme, Codex Sync, Beta-reader, Cuts, Submissions, Export)
		for (const d of [
			{ menu: 'Settings', area: 'settings' },
			{ menu: 'Story spine', area: 'spine' },
			{ menu: 'Story argument', area: 'argument' },
			{ menu: 'Revision desk & writing record', area: 'stats' },
			{ menu: 'Things to fix', area: 'fixme' },
			{ menu: 'Codex sync', area: 'codex-sync' },
			{ menu: 'Cut-scene', area: 'cuts' },
			{ menu: 'Beta-reader', area: 'beta-reader' },
			{ menu: 'Querying log', area: 'submissions' },
			{ menu: 'Export', area: 'export' },
			{ menu: 'About Inkwell', area: 'about' },
			{ menu: 'Keyboard shortcuts', area: 'shortcuts' },
		]) {
			await openDialogViaMenu(page, d.menu);
			const opened = await page.evaluate(() => !!document.querySelector('.main > .modal-veil .modal'));
			if (!opened) {
				add('warn', `${theme}-${d.area}`, `dialog "${d.menu}" did not open from the menu`);
				continue;
			}
			await sweepView(page, `${theme}-dialog-${d.area}`, 'open');
			await page.evaluate(() => document.querySelector('.modal .mh .x')?.click());
			await sleep(400);
		}
	}

	// ─── Summary ─────
	const totals = findings.reduce((m, f) => (m[f.severity] = (m[f.severity] || 0) + 1, m), {});
	console.log('\n═══════════════════════════════════════════════════════════════════');
	console.log(` ${findings.length} findings · errors: ${totals.error || 0}  warnings: ${totals.warn || 0}  info: ${totals.info || 0}`);
	console.log(` Screenshots: ${SHOT_DIR}`);
	console.log(` Report: ${REPORT}`);
	console.log('═══════════════════════════════════════════════════════════════════');

	// Write markdown report
	const groupedByArea = findings.reduce((m, f) => ((m[f.area] = m[f.area] || []).push(f), m), {});
	const lines = [
		`# Inkwell visual sweep — ${STAMP}`, '',
		`Themes scanned: **${THEMES.join(', ')}**`,
		`Screenshots: \`${path.relative(ROOT, SHOT_DIR)}\``, '',
		`## Summary`,
		`| Severity | Count |`,
		`|---|---:|`,
		`| Error (functional) | ${totals.error || 0} |`,
		`| Warning (visual / behavioural) | ${totals.warn || 0} |`,
		`| Info | ${totals.info || 0} |`,
		'',
		`## Page errors / console errors`,
		pageErrors.length === 0 && consoleErrors.length === 0
			? '_None — boot was clean._'
			: '',
		...pageErrors.map(e => `- **pageerror**: ${e}`),
		...consoleErrors.map(e => `- **console.error**: ${e}`),
		'',
		`## Findings by area`,
	];
	for (const area of Object.keys(groupedByArea).sort()) {
		const f = groupedByArea[area];
		lines.push(`### ${area} (${f.length})`);
		for (const x of f) {
			lines.push(`- _${x.severity}_ — ${x.message}${x.detail ? '<br>  &nbsp;&nbsp;`' + x.detail + '`' : ''}`);
		}
		lines.push('');
	}
	fs.writeFileSync(REPORT, lines.join('\n'), 'utf8');
} finally {
	if (proc) {
		try { proc.kill('SIGTERM'); } catch { /* skip */ }
		await sleep(800);
		try { proc.kill('SIGKILL'); } catch { /* skip */ }
	}
	if (fs.existsSync(FIXTURE)) {
		try { fs.rmSync(FIXTURE, { recursive: true, force: true }); } catch { /* skip */ }
	}
}
process.exit(0);
