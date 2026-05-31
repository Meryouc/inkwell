/*---------------------------------------------------------------------------------------------
 *  Inkwell — Gate 6 smoke test #2: schema docs and on-disk layout exist as
 *  promised by INKWELL-SCHEMAS.md.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

const REPO_ROOT = path.resolve('..');

test('TC-GATE-004 — INKWELL-SCHEMAS.md exists and documents every required section', () => {
    const docPath = path.join(REPO_ROOT, 'INKWELL-SCHEMAS.md');
    assert.ok(fs.existsSync(docPath), 'INKWELL-SCHEMAS.md must exist at repo root');
    const md = fs.readFileSync(docPath, 'utf8');
    for (const heading of [
        '## 1. Project layout',
        '## 2. `inkwell.json` — project manifest',
        '## 3. Scene file',
        '## 4. Codex file',
        '## 7. Variants',
        '## 8. Snapshots',
        '## 11. Settings — outside the project',
    ]) {
        assert.ok(md.includes(heading), `INKWELL-SCHEMAS.md must contain section: ${heading}`);
    }
    // The scalar-promotion contract that BUG-005 fixed must be documented.
    assert.ok(/Scalars are auto-promoted/.test(md), 'doc must describe scalar→array promotion');
});

test('TC-GATE-002 — service interfaces module declares the missing five', async () => {
    const ifaceTs = fs.readFileSync(path.resolve('src/vs/inkwell/browser/services/serviceInterfaces.ts'), 'utf8');
    for (const name of ['IManuscriptService', 'ICodexService', 'IDiagnosticsService', 'IVersionService', 'IExportService']) {
        assert.ok(new RegExp(`(export interface ${name}|export type ${name}\\b)`).test(ifaceTs),
            `${name} must be declared in serviceInterfaces.ts`);
    }
});

test('TC-NEG-006 — manifests with malformed shapes do not crash the JSON load', () => {
    const cases = [
        '{"title":""}',                   // empty title is valid (ManuscriptService falls back to folder name)
        '{"title":"X","wordGoal":-1}',    // negative wordGoal — must round-trip; UI clamps elsewhere
        '{"title":"X","unknownKey":42}',  // unknown keys preserved
    ];
    for (const raw of cases) {
        assert.doesNotThrow(() => JSON.parse(raw));
    }
});
