/*---------------------------------------------------------------------------------------------
 *  Inkwell - author decision ledger for editorial findings.
 *
 *  Diagnostics are evidence, not verdicts. Decisions are stored with project
 *  notes so snapshots and exports of working materials can preserve them.
 *--------------------------------------------------------------------------------------------*/

import type { InkwellFileAdapter } from './fileAdapter.js';

export type EditorialDecisionKind = 'keep' | 'revise' | 'cut' | 'no-action' | 'protect';

export interface EditorialDecision {
	findingKey: string;
	decision: EditorialDecisionKind;
	source: 'line-clinic' | 'pattern-review' | 'continuity' | 'ai-review';
	ruleId?: string;
	ruleLabel?: string;
	scenePath?: string;
	paragraphIdx?: number;
	excerpt?: string;
	reason?: string;
	updatedAt: string;
}

const LEDGER_FILE = 'editorial-decisions.json';

function ledgerPath(fa: InkwellFileAdapter, projectRoot: string): string {
	return fa.join(projectRoot, 'notes', LEDGER_FILE);
}

export async function readEditorialDecisions(
	fa: InkwellFileAdapter,
	projectRoot: string,
): Promise<EditorialDecision[]> {
	try {
		const parsed = JSON.parse(await fa.readText(ledgerPath(fa, projectRoot))) as unknown;
		return Array.isArray(parsed)
			? parsed.filter((item): item is EditorialDecision =>
				!!item && typeof item === 'object' && typeof (item as EditorialDecision).findingKey === 'string')
			: [];
	} catch {
		return [];
	}
}

export async function saveEditorialDecision(
	fa: InkwellFileAdapter,
	projectRoot: string,
	decision: Omit<EditorialDecision, 'updatedAt'>,
): Promise<EditorialDecision[]> {
	const current = await readEditorialDecisions(fa, projectRoot);
	const nextDecision: EditorialDecision = { ...decision, updatedAt: new Date().toISOString() };
	const next = current.filter(item => item.findingKey !== decision.findingKey);
	next.push(nextDecision);
	await fa.mkdir(fa.join(projectRoot, 'notes'));
	await fa.writeText(ledgerPath(fa, projectRoot), JSON.stringify(next, null, 2));
	return next;
}

export function summarizeEditorialDecisions(decisions: EditorialDecision[]): Record<EditorialDecisionKind, number> {
	const result: Record<EditorialDecisionKind, number> = {
		keep: 0, revise: 0, cut: 0, 'no-action': 0, protect: 0,
	};
	for (const item of decisions) { result[item.decision]++; }
	return result;
}
