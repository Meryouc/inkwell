/*---------------------------------------------------------------------------------------------
 *  Inkwell - authoritative project-content inventory and replacement helpers.
 *
 *  History features must agree on what constitutes an author's work. The
 *  inventory includes both the single-book and series manuscript layouts.
 *--------------------------------------------------------------------------------------------*/

import type { InkwellFileAdapter } from './fileAdapter.js';

export const PROJECT_CONTENT_ITEMS = ['manuscript', 'books', 'codex', 'outline', 'notes', 'inkwell.json'] as const;

/**
 * Copy every existing project-content item into a new destination root.
 * A failed copy is a failed snapshot/draft: callers must not index or apply it.
 */
export async function copyProjectContent(
	fa: InkwellFileAdapter,
	sourceRoot: string,
	destinationRoot: string,
): Promise<void> {
	await fa.mkdir(destinationRoot);
	try {
		for (const item of PROJECT_CONTENT_ITEMS) {
			const source = fa.join(sourceRoot, item);
			if (await fa.exists(source)) {
				await fa.copy(source, fa.join(destinationRoot, item));
			}
		}
	} catch (error) {
		try { await fa.remove(destinationRoot); } catch { /* best-effort cleanup */ }
		throw error;
	}
}

interface Replacement {
	destination: string;
	previous: string;
	hadPrevious: boolean;
	installed: boolean;
}

/**
 * Install already staged project content. Live paths are first moved into a
 * rollback directory, then replaced by staged paths. If any installation
 * fails, all paths touched by this transaction are restored before rethrowing.
 */
export async function installStagedProjectContent(
	fa: InkwellFileAdapter,
	projectRoot: string,
	stagedRoot: string,
	rollbackRoot: string,
): Promise<void> {
	await fa.mkdir(rollbackRoot);
	const replacements: Replacement[] = [];
	try {
		for (const item of PROJECT_CONTENT_ITEMS) {
			const incoming = fa.join(stagedRoot, item);
			if (!(await fa.exists(incoming))) { continue; }
			const destination = fa.join(projectRoot, item);
			const previous = fa.join(rollbackRoot, item);
			const hadPrevious = await fa.exists(destination);
			if (hadPrevious) {
				await fa.rename(destination, previous);
			}
			const replacement: Replacement = { destination, previous, hadPrevious, installed: false };
			replacements.push(replacement);
			await fa.rename(incoming, destination);
			replacement.installed = true;
		}
	} catch (error) {
		let rollbackError: unknown = null;
		for (const replacement of replacements.reverse()) {
			try {
				if (replacement.installed && await fa.exists(replacement.destination)) {
					await fa.remove(replacement.destination);
				}
				if (replacement.hadPrevious && await fa.exists(replacement.previous)) {
					await fa.rename(replacement.previous, replacement.destination);
				}
			} catch (e) {
				rollbackError ??= e;
			}
		}
		if (rollbackError) {
			throw new Error(`Project restore failed and rollback was incomplete: ${String(rollbackError)}`);
		}
		throw error;
	}
}

export function contentTransactionId(prefix: string): string {
	return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
