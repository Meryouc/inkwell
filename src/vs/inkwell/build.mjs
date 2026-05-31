/*---------------------------------------------------------------------------------------------
 *  Inkwell — esbuild bundler.
 *
 *  Bundles the React app (main.tsx + dependencies) into a single JS file
 *  the inkwell.html loads. Also bundles all CSS into a single file.
 *
 *  Output: out/vs/inkwell/browser/{inkwell.bundle.js, inkwell.bundle.css, inkwell.html}
 *
 *  Run via:
 *    node src/vs/inkwell/build.mjs           # one-shot build
 *    node src/vs/inkwell/build.mjs --watch   # rebuild on change
 *--------------------------------------------------------------------------------------------*/

import * as esbuild from 'esbuild';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const SRC_BROWSER = path.join(REPO_ROOT, 'src', 'vs', 'inkwell', 'browser');
const SRC_PRELOAD = path.join(REPO_ROOT, 'src', 'vs', 'inkwell', 'electron-browser');
const OUT_BROWSER = path.join(REPO_ROOT, 'out', 'vs', 'inkwell', 'browser');
const OUT_PRELOAD = path.join(REPO_ROOT, 'out', 'vs', 'inkwell', 'electron-browser');

const watch = process.argv.includes('--watch');

function ensureOut() {
	fs.mkdirSync(OUT_BROWSER, { recursive: true });
	fs.mkdirSync(OUT_PRELOAD, { recursive: true });
}

async function buildJS() {
	const ctx = await esbuild.context({
		entryPoints: [path.join(SRC_BROWSER, 'main.tsx')],
		bundle: true,
		outfile: path.join(OUT_BROWSER, 'inkwell.bundle.js'),
		format: 'iife',
		target: ['chrome120'],
		platform: 'browser',
		jsx: 'automatic',
		loader: { '.ts': 'tsx', '.tsx': 'tsx' },
		minify: false,
		sourcemap: true,
		logLevel: 'info',
		// Renderer has NO direct Node access. It only sees window.inkwellNative
		// (exposed by the preload script). All these modules are forbidden in
		// the bundle and any accidental import would be a coding error caught
		// here. We still mark them external so esbuild doesn't try to polyfill.
		external: ['fs', 'fs/promises', 'path', 'os', 'crypto', 'child_process', 'electron', 'url', 'util'],
	});
	if (watch) {
		await ctx.watch();
		console.log('[inkwell] esbuild watching for changes…');
	} else {
		await ctx.rebuild();
		await ctx.dispose();
	}
}

function copyStatic() {
	// inkwell.html
	fs.copyFileSync(path.join(SRC_BROWSER, 'inkwell.html'), path.join(OUT_BROWSER, 'inkwell.html'));
	// Preload (.cjs is loaded by Electron main, runs in renderer preload context).
	fs.copyFileSync(path.join(SRC_PRELOAD, 'inkwell-preload.cjs'), path.join(OUT_PRELOAD, 'inkwell-preload.cjs'));

	// Bundle Hunspell dictionaries (EN / FR / ES by default).
	// Each language is ~1 MB raw — copied as plain files served via vscode-file://
	const dictOut = path.join(OUT_BROWSER, 'dictionaries');
	fs.mkdirSync(dictOut, { recursive: true });
	const NODE_MODULES = path.join(REPO_ROOT, 'node_modules');
	for (const lang of ['en', 'fr', 'es']) {
		const src = path.join(NODE_MODULES, `dictionary-${lang}`);
		if (!fs.existsSync(src)) {
			console.log(`[inkwell] dictionary-${lang} not installed; skipping bundle`);
			continue;
		}
		const dst = path.join(dictOut, lang);
		fs.mkdirSync(dst, { recursive: true });
		for (const file of ['index.aff', 'index.dic', 'license']) {
			const srcFile = path.join(src, file);
			if (fs.existsSync(srcFile)) {
				fs.copyFileSync(srcFile, path.join(dst, file));
			}
		}
	}
}

async function main() {
	ensureOut();
	copyStatic();
	await buildJS();
	console.log(`[inkwell] bundle written to ${OUT_BROWSER}`);
	console.log(`[inkwell] preload copied to ${OUT_PRELOAD}`);
}

main().catch(err => {
	console.error(err);
	process.exit(1);
});
