import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

function read(relative) {
    return fs.readFileSync(path.resolve(relative), 'utf8');
}

test('TC-DATA-004 - Monaco autosave uses captured document text and detects disk divergence', () => {
    const writeView = read('src/vs/inkwell/browser/ui/modes/WriteViewMonaco.tsx');
    const monaco = read('src/vs/inkwell/browser/ui/MonacoEditor.tsx');
    assert.ok(/interface PendingSceneSave/.test(writeView));
    assert.ok(/let currentText = pending\.text/.test(writeView), 'save must consume captured text');
    assert.ok(/diskRaw !== expectedRaw/.test(writeView), 'save must prevent external overwrite');
    assert.ok(!/editorHandleRef\.current\.getValue\(\)/.test(writeView), 'delayed save must not read the newly displayed editor');
    assert.ok(/onChangeRef\.current\?\.\(editor\.getValue\(\)\)/.test(monaco), 'Monaco must call the latest React callback');
});

test('TC-DATA-005 - persisted language and primary encrypted API key are restored', () => {
    const manuscript = read('src/vs/inkwell/browser/services/manuscriptService.ts');
    const secrets = read('src/vs/inkwell/browser/services/secretStore.ts');
    assert.ok((manuscript.match(/language: manifest\.language/g) ?? []).length >= 2,
        'both series and single-book project load must retain language');
    assert.ok(/const keys = \[SECRET_KEYS\.aiApiKey/.test(secrets),
        'primary provider secret must warm on application startup');
});

test('TC-DATA-006 - author deletions and stored drafts use recoverable trash', () => {
    const manuscript = read('src/vs/inkwell/browser/services/manuscriptService.ts');
    const drafts = read('src/vs/inkwell/browser/services/draftsService.ts');
    const importers = read('src/vs/inkwell/browser/services/importers.ts');
    assert.ok(/moveToTrash\(this\.fa, this\.root, absPath\)/.test(manuscript));
    assert.ok(/moveToTrash\(fa, svc\.projectRoot, draftPath,/.test(drafts));
    assert.ok(/moveToTrash\(fa, srcFolder, full\)/.test(importers), 'imported source files must remain recoverable');
});

test('TC-DATA-010 - revision restores and alternatives preserve the version they replace', () => {
    const sidebar = read('src/vs/inkwell/browser/ui/Sidebar.tsx');
    const variants = read('src/vs/inkwell/browser/services/variantService.ts');
    const timeMachine = read('src/vs/inkwell/browser/services/timeMachineService.ts');
    const draftsUi = read('src/vs/inkwell/browser/ui/DraftsDialog.tsx');
    const snapshots = read('src/vs/inkwell/browser/services/snapshotService.ts');
    const freezer = read('src/vs/inkwell/browser/ui/CutSceneGallery.tsx');
    assert.ok(/Cannot move/.test(sidebar) && /fa\.exists\(target\)/.test(sidebar),
        'sidebar cross-chapter moves must refuse file collisions');
    assert.ok(/moveToTrash\(fa, projectRoot, variantPath\)/.test(variants),
        'variant deletion must be recoverable');
    assert.ok(/await fa\.copy\(scenePath, backup\)/.test(variants) && !/try \{ await fa\.copy\(scenePath, backup\)/.test(variants),
        'variant promotion must require a preserved previous main scene');
    assert.ok(/takeSnapshot\(service, `before-paragraph-restore-/.test(timeMachine),
        'time-machine replacement must snapshot current prose first');
    assert.ok(/takeSnapshot\(svc, `before-draft-promote-/.test(draftsUi),
        'draft paragraph promotion must snapshot live prose first');
    assert.ok(/storedName = `\$\{requestedName\}-\$\{suffix\+\+\}`/.test(snapshots) && /while \(await fa\.exists\(dest\)\)/.test(snapshots),
        'duplicate snapshot names must be versioned rather than overwritten');
    assert.ok(/while \(await fa\.exists\(variantPath\)\)/.test(freezer),
        'restored cut passages must not overwrite an existing variant');
});

test('TC-UX-001 - status visibility and editorial decisions are persisted author preferences', () => {
    const footer = read('src/vs/inkwell/browser/ui/StatusFooter.tsx');
    const review = read('src/vs/inkwell/browser/ui/modes/ReviewView.tsx');
    const insights = read('src/vs/inkwell/browser/ui/InsightsView.tsx');
    const prosePatterns = read('src/vs/inkwell/browser/services/proseRisksService.ts');
    const stats = read('src/vs/inkwell/browser/ui/StatsDashboard.tsx');
    assert.ok(/inkwell\.statusFooter\.visible\.v1/.test(footer));
    assert.ok(/onContextMenu/.test(footer));
    assert.ok(/saveEditorialDecision/.test(review));
    assert.ok(/source: 'continuity'/.test(review));
    assert.ok(/saveEditorialDecision/.test(insights));
    assert.ok(/summarizeEditorialDecisions/.test(stats));
    assert.ok(!/surfaceScore/.test(prosePatterns), 'pattern observations must not become a quality score');
});

test('TC-AI-001 - advisory reading is default and prose drafting is explicit', () => {
    const toolbar = read('src/vs/inkwell/browser/ui/SelectionToolbar.tsx');
    const provider = read('src/vs/inkwell/browser/services/aiProvider.ts');
    const write = read('src/vs/inkwell/browser/ui/modes/WriteViewMonaco.tsx');
    const review = read('src/vs/inkwell/browser/ui/modes/ReviewView.tsx');
    const providers = read('src/vs/inkwell/browser/services/aiProviders.ts');
    assert.ok(/run\('assess'\)/.test(toolbar));
    assert.ok(/draftToolsOpen/.test(toolbar));
    assert.ok(/includeSceneContext/.test(toolbar) && /Scene notes off/.test(toolbar) && /authorContext: sharesSceneContext/.test(toolbar),
        'inline AI must share only explicitly selected scene context');
    assert.ok(/authorContext\?: string/.test(provider) && /Author-provided revision context/.test(provider),
        'provider request contract must keep author context explicit');
    assert.ok(/pass !== 'assess'/.test(toolbar), 'assessment output must not present a prose replacement action');
    assert.ok(/Do not draft replacement prose unless explicitly requested/.test(provider));
    assert.ok(/isDraftingPass\(pass\) \? toneStanza\(\) : ''/.test(provider));
    assert.ok(/Draft continuation\.\.\./.test(write));
    assert.ok(!/KeyCode\.Tab/.test(write), 'ordinary typing must not invoke AI drafting');
    assert.ok(/includeContinuationContext/.test(write) && /Continuation notes off/.test(write) && /authorContext: sharesContext/.test(write),
        'explicit continuation must require an author choice before sharing active-scene notes');
    assert.ok(/onDidChangeCursorSelection/.test(write) && /selection=\{toolbarSelection\}/.test(write),
        'Monaco selections must expose the advisory toolbar in the production editor');
    assert.ok(/When invoked, sends up to 16,000 characters of scene prose/.test(review),
        'AI review must disclose transmitted manuscript context before invocation');
    assert.ok(/Local advisory fallback/.test(providers) && /surface signals only/.test(providers),
        'no-provider AI reviews must state and honor their local diagnostic limitation');
});

test('TC-REV-002 - revision memory is local, selectable, and led by author decisions', () => {
    const model = read('src/vs/inkwell/browser/state/projectTypes.ts');
    const loader = read('src/vs/inkwell/browser/services/manuscriptService.ts');
    const metadata = read('src/vs/inkwell/browser/ui/SceneMetadataModal.tsx');
    const plan = read('src/vs/inkwell/browser/ui/modes/PlanView.tsx');
    const aiPasses = read('src/vs/inkwell/browser/ui/ReviewPassPanel.tsx');
    const stats = read('src/vs/inkwell/browser/ui/StatsDashboard.tsx');
    const patterns = read('src/vs/inkwell/browser/services/proseRisksService.ts');
    const echoes = read('src/vs/inkwell/browser/services/echoFinder.ts');
    const draftDiff = read('src/vs/inkwell/browser/services/draftDiff.ts');
    const reviewPasses = read('src/vs/inkwell/browser/services/reviewPasses.ts');
    assert.ok(/revisionMustChange/.test(model) && /protectedMotifs/.test(model) && /intentionalRepetitions/.test(model));
    assert.ok(/revision_must_change/.test(loader) && /protected_motifs/.test(loader) && /intentional_repetitions/.test(loader));
    assert.ok(/Revision intent/.test(metadata) && /Protected voice/.test(metadata));
    assert.ok(/pill intent/.test(plan) && /pill protected/.test(plan));
    assert.ok(/captureExcerpt/.test(aiPasses) && /source: 'ai-review'/.test(aiPasses) && /Selected observation/.test(aiPasses));
    assert.ok(/includeAuthorContext/.test(aiPasses) && /Off by default/.test(aiPasses),
        'AI reviews must require a visible author choice before protected notes are included');
    assert.ok(/buildAuthorRevisionContext/.test(reviewPasses) && /buildSceneRevisionContext/.test(reviewPasses) && /not included by author choice/.test(reviewPasses),
        'saved AI reports must record whether protected context was included');
    assert.ok(/Revision desk/.test(stats) && /Unresolved decisions/.test(stats) && /protectedScenes/.test(stats) && /Protected scene notes/.test(stats) && /selectedAiObservations/.test(stats) && /previewExcerpt/.test(stats));
    assert.ok(/diffDrafts/.test(stats) && /Scenes changed from draft/.test(stats) && /revisionBaselineStorageKey/.test(stats),
        'revision desk must draw changed-scene evidence from a selected named draft');
    assert.ok(/export async function diffDrafts/.test(draftDiff));
    assert.ok(/authorProtectionFor/.test(patterns) && /contextualized/.test(patterns));
    assert.ok(/echoProtection/.test(echoes));
});
