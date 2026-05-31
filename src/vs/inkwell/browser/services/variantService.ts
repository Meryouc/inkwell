/*---------------------------------------------------------------------------------------------
 *  Inkwell — per-scene variants (M12).
 *
 *  Each scene file `XX-foo.md` can have alternates living in a sibling
 *  `_variants/XX-foo/<variant-name>.md`. The Write view shows a dropdown to
 *  switch between "main" and any named variant. Variants are independent
 *  files, so they round-trip with frontmatter intact.
 *--------------------------------------------------------------------------------------------*/

import type { InkwellFileAdapter } from './fileAdapter.js';
import { moveToTrash } from './trashService.js';

export interface Variant { name: string; path: string }

function variantsDirFor(fa: InkwellFileAdapter, scenePath: string): string {
	const dir = fa.dirname(scenePath);
	const base = fa.basename(scenePath).replace(/\.[^.]+$/, '');
	return fa.join(dir, '_variants', base);
}

export async function listVariants(fa: InkwellFileAdapter, scenePath: string): Promise<Variant[]> {
	const dir = variantsDirFor(fa, scenePath);
	if (!(await fa.isDirectory(dir))) { return []; }
	const entries = await fa.listEntries(dir);
	return entries
		.filter((e: string) => /\.(md|markdown|txt)$/i.test(e))
		.map((e: string) => ({ name: e.replace(/\.[^.]+$/, ''), path: fa.join(dir, e) }))
		.sort((a: Variant, b: Variant) => a.name.localeCompare(b.name));
}

export async function createVariantFromCurrent(
	fa: InkwellFileAdapter, scenePath: string, name: string,
): Promise<string> {
	const dir = variantsDirFor(fa, scenePath);
	await fa.mkdir(dir);
	const safe = name.replace(/[^a-zA-Z0-9_-]+/g, '-');
	const dest = fa.join(dir, `${safe}.md`);
	if (await fa.exists(dest)) { throw new Error(`Variant "${safe}" already exists`); }
	await fa.copy(scenePath, dest);
	return dest;
}

export async function deleteVariant(fa: InkwellFileAdapter, projectRoot: string, variantPath: string): Promise<void> {
	await moveToTrash(fa, projectRoot, variantPath);
}

export async function promoteVariantToMain(
	fa: InkwellFileAdapter, scenePath: string, variantPath: string,
): Promise<void> {
	// Save current scene as a "previous-main-<ts>" variant first.
	const dir = variantsDirFor(fa, scenePath);
	await fa.mkdir(dir);
	const stamp = new Date().toISOString().replace(/[^a-zA-Z0-9]+/g, '-');
	const backup = fa.join(dir, `previous-main-${stamp}.md`);
	await fa.copy(scenePath, backup);
	// Overwrite scene with variant content.
	const text = await fa.readText(variantPath);
	await fa.writeText(scenePath, text);
}
