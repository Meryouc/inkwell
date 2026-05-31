/*---------------------------------------------------------------------------------------------
 *  Inkwell — declared service interfaces.
 *
 *  Gate 2 of INKWELL-TEST-PLAN.md requires every Inkwell service to expose a
 *  TypeScript `interface` describing its public surface, so that callers depend
 *  on the contract rather than the implementation. Three services already do
 *  this directly (IAssistantProvider, InkwellFileAdapter, InkwellFileWatcher).
 *  This file declares the remaining five, derived from the actual exports of
 *  each module so the interface and the implementation can never drift.
 *
 *  These are *structural* interfaces — they document the contract for static
 *  analysis and for new code that wants a typed handle. Existing call sites
 *  already pass the modules around by their concrete types.
 *--------------------------------------------------------------------------------------------*/

import type { Project, SceneCard, Codex, CodexEntry } from '../state/projectTypes.js';
import type {
	SceneMetrics, ProjectMetrics,
} from './diagnostics.js';
import { computeSceneMetrics, computeProjectMetrics, countWords, splitSentences } from './diagnostics.js';
import { ManuscriptService } from './manuscriptService.js';
import { proposeCodexUpdates, type CodexProposal } from './codexSync.js';
import { listVariants, createVariantFromCurrent, type Variant } from './variantService.js';
import { listSnapshots, takeSnapshot, restoreSnapshot } from './snapshotService.js';
import { exportProject, type ExportFormat, type ExportOptions } from './exportService.js';

// ─── IManuscriptService ────────────────────────────────────────────────
// Reads and writes a writing-project tree. The implementation is the
// `ManuscriptService` class — this alias gives consumers an interface they
// can depend on without importing the class type directly.
export type IManuscriptService = ManuscriptService;

// ─── ICodexService ─────────────────────────────────────────────────────
// Codex syncing — proposes adds/edits to character/place/item entries based
// on prose changes. Module-of-functions; the interface bundles them.
export interface ICodexService {
	proposeCodexUpdates(
		project: Project,
		fa: import('./fileAdapter.js').InkwellFileAdapter,
		options?: { minMentions?: number; maxProposals?: number },
	): Promise<CodexProposal[]>;
}
export const codexService: ICodexService = { proposeCodexUpdates };

// ─── IDiagnosticsService ──────────────────────────────────────────────
// Pure-function diagnostics layer.
export interface IDiagnosticsService {
	countWords(text: string): number;
	splitSentences(text: string): string[];
	computeSceneMetrics(scene: SceneCard, rawBody: string): SceneMetrics;
	computeProjectMetrics(project: Project): Promise<ProjectMetrics>;
}
export const diagnosticsService: IDiagnosticsService = {
	countWords, splitSentences, computeSceneMetrics, computeProjectMetrics,
};

// ─── IVersionService ──────────────────────────────────────────────────
// Both per-scene variants and whole-project snapshots live under this
// umbrella — they're the two ways a writer keeps alternate versions around.
export interface IVersionService {
	listVariants(fa: import('./fileAdapter.js').InkwellFileAdapter, scenePath: string): Promise<Variant[]>;
	createVariantFromCurrent(fa: import('./fileAdapter.js').InkwellFileAdapter, scenePath: string, name: string): Promise<string>;
	listSnapshots(service: ManuscriptService): Promise<Array<{ name: string; createdAt: string }>>;
	takeSnapshot(service: ManuscriptService, name: string): Promise<void>;
	restoreSnapshot(service: ManuscriptService, name: string): Promise<void>;
}
export const versionService: IVersionService = {
	listVariants, createVariantFromCurrent, listSnapshots, takeSnapshot, restoreSnapshot,
};

// ─── IExportService ───────────────────────────────────────────────────
// Multi-format export pipeline (txt, md, html, rtf, pdf, epub, agent-package).
export interface IExportService {
	exportProject(
		project: Project,
		fa: import('./fileAdapter.js').InkwellFileAdapter,
		outPath: string,
		opts: ExportOptions,
	): Promise<void>;
}
export const exportService: IExportService = { exportProject };

// Re-export the codex shape so consumers of ICodexService can introspect.
export type { CodexProposal, Codex, CodexEntry, Variant, SceneMetrics, ProjectMetrics, ExportFormat, ExportOptions };
