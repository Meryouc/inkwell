/*---------------------------------------------------------------------------------------------
 *  Inkwell — Things-That-Need-Fixing list (Brody).
 *
 *  Save the Cat! Writes a Novel keeps a project-level "things-to-fix" list
 *  that surfaces during revision passes. Inkwell stores these two ways:
 *
 *   1. Per-scene: scene frontmatter `fixme: [list, of, todos]` (or single string)
 *   2. Project-level: `<project>/.inkwell/fixme.json` — todos that don't belong
 *      to a single scene (cross-cutting issues, structural notes, etc.)
 *
 *  Both surface in the FixmeDialog as one list, with origin badges.
 *--------------------------------------------------------------------------------------------*/

import type { Project } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';

export interface FixmeItem {
	id: string;
	text: string;
	origin: 'scene' | 'project';
	scenePath?: string;
	sceneTitle?: string;
	createdAt?: string;
	done?: boolean;
}

interface ProjectFixmeFile {
	items: Array<{ id: string; text: string; createdAt: string; done?: boolean }>;
}

function fixmePath(svc: { adapter: InkwellFileAdapter; projectRoot: string }): string {
	return svc.adapter.join(svc.projectRoot, '.inkwell', 'fixme.json');
}

async function readProjectFile(svc: { adapter: InkwellFileAdapter; projectRoot: string }): Promise<ProjectFixmeFile> {
	try {
		const raw = await svc.adapter.readText(fixmePath(svc));
		return JSON.parse(raw) as ProjectFixmeFile;
	} catch { return { items: [] }; }
}

async function writeProjectFile(svc: { adapter: InkwellFileAdapter; projectRoot: string }, data: ProjectFixmeFile): Promise<void> {
	await svc.adapter.mkdir(svc.adapter.join(svc.projectRoot, '.inkwell'));
	await svc.adapter.writeText(fixmePath(svc), JSON.stringify(data, null, 2));
}

export async function listAllFixmes(
	project: Project,
	svc: { adapter: InkwellFileAdapter; projectRoot: string },
): Promise<FixmeItem[]> {
	const items: FixmeItem[] = [];

	// Project-level
	const pf = await readProjectFile(svc);
	for (const i of pf.items) {
		items.push({
			id: 'project:' + i.id, text: i.text, origin: 'project',
			createdAt: i.createdAt, done: i.done,
		});
	}

	// Per-scene from frontmatter
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				try {
					const raw = await svc.adapter.readText(sc.path);
					const { frontmatter } = parseFrontmatter(raw);
					const fm = frontmatter.fixme;
					const list: string[] = Array.isArray(fm)
						? fm.filter((s): s is string => typeof s === 'string')
						: typeof fm === 'string' ? [fm] : [];
					for (let i = 0; i < list.length; i++) {
						items.push({
							id: 'scene:' + sc.path + ':' + i,
							text: list[i], origin: 'scene',
							scenePath: sc.path, sceneTitle: sc.title,
						});
					}
				} catch { /* skip */ }
			}
		}
	}

	return items;
}

export async function addProjectFixme(
	svc: { adapter: InkwellFileAdapter; projectRoot: string },
	text: string,
): Promise<void> {
	const data = await readProjectFile(svc);
	data.items.unshift({
		id: 'fm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
		text, createdAt: new Date().toISOString(),
	});
	await writeProjectFile(svc, data);
}

export async function deleteProjectFixme(
	svc: { adapter: InkwellFileAdapter; projectRoot: string },
	id: string,
): Promise<void> {
	const data = await readProjectFile(svc);
	const localId = id.startsWith('project:') ? id.slice(8) : id;
	data.items = data.items.filter(i => i.id !== localId);
	await writeProjectFile(svc, data);
}

export async function toggleProjectFixme(
	svc: { adapter: InkwellFileAdapter; projectRoot: string },
	id: string,
): Promise<void> {
	const data = await readProjectFile(svc);
	const localId = id.startsWith('project:') ? id.slice(8) : id;
	const it = data.items.find(i => i.id === localId);
	if (!it) { return; }
	it.done = !it.done;
	await writeProjectFile(svc, data);
}
