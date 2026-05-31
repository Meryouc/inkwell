/*---------------------------------------------------------------------------------------------
 *  Inkwell — foreshadow / payoff tracker.
 *
 *  Builds a graph of every promise tagged in scene frontmatter
 *  (`promises: [bridge-collapse]`) and every matching payoff
 *  (`payoffs: [bridge-collapse]`). Surfaces orphan promises ("Chekhov's gun:
 *  set up at scene 12, never fires"), late payoffs (>30 scenes from setup),
 *  and payoffs that fire before their promise (logical impossibilities).
 *--------------------------------------------------------------------------------------------*/

import type { Project, SceneCard } from '../state/projectTypes.js';

export interface ThreadHit {
	tag: string;
	promises: Array<{ scenePath: string; sceneTitle: string; sceneIdx: number }>;
	payoffs: Array<{ scenePath: string; sceneTitle: string; sceneIdx: number }>;
	status: 'paid' | 'unpaid' | 'inverted' | 'late';
	gap?: number;       // for late: scenes between setup and first payoff
}

export function trackForeshadows(project: Project): ThreadHit[] {
	// Build a single ordered list of scenes so we can compute gaps and ordering.
	const ordered: Array<{ scene: SceneCard; idx: number }> = [];
	let i = 0;
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				ordered.push({ scene: sc, idx: i++ });
			}
		}
	}

	const byTag = new Map<string, ThreadHit>();
	const get = (tag: string): ThreadHit => {
		let h = byTag.get(tag);
		if (!h) {
			h = { tag, promises: [], payoffs: [], status: 'unpaid' };
			byTag.set(tag, h);
		}
		return h;
	};

	for (const { scene, idx } of ordered) {
		for (const p of scene.promises ?? []) {
			get(p).promises.push({ scenePath: scene.path, sceneTitle: scene.title, sceneIdx: idx });
		}
		for (const p of scene.payoffs ?? []) {
			get(p).payoffs.push({ scenePath: scene.path, sceneTitle: scene.title, sceneIdx: idx });
		}
	}

	const out: ThreadHit[] = [];
	for (const h of byTag.values()) {
		if (h.promises.length === 0 && h.payoffs.length === 0) { continue; }
		if (h.payoffs.length === 0) { h.status = 'unpaid'; }
		else if (h.promises.length === 0) {
			// Payoff with no setup — also a problem (reader confusion)
			h.status = 'inverted';
		} else {
			const firstPromise = h.promises[0].sceneIdx;
			const firstPayoff = h.payoffs[0].sceneIdx;
			if (firstPayoff < firstPromise) {
				h.status = 'inverted';   // payoff before setup
			} else {
				const gap = firstPayoff - firstPromise;
				h.gap = gap;
				h.status = gap > 30 ? 'late' : 'paid';
			}
		}
		out.push(h);
	}

	// Sort: unpaid first, then inverted, then late, then paid
	const rank = (s: ThreadHit['status']): number => {
		switch (s) {
			case 'unpaid': return 0;
			case 'inverted': return 1;
			case 'late': return 2;
			default: return 3;
		}
	};
	out.sort((a, b) => rank(a.status) - rank(b.status) || a.tag.localeCompare(b.tag));
	return out;
}
