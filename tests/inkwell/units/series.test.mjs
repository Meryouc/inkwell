/*---------------------------------------------------------------------------------------------
 *  Inkwell — series-mode schema pinning.
 *
 *  Source-level checks that the series support remains wired through the
 *  loader, the ProjectContext, the Header UI, and INKWELL-SCHEMAS.md.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

const types = fs.readFileSync(path.resolve('src/vs/inkwell/browser/state/projectTypes.ts'), 'utf8');
const ms = fs.readFileSync(path.resolve('src/vs/inkwell/browser/services/manuscriptService.ts'), 'utf8');
const ctx = fs.readFileSync(path.resolve('src/vs/inkwell/browser/state/ProjectContext.tsx'), 'utf8');
const header = fs.readFileSync(path.resolve('src/vs/inkwell/browser/ui/Header.tsx'), 'utf8');
const schemas = fs.readFileSync(path.resolve('../INKWELL-SCHEMAS.md'), 'utf8');

test('TC-SERIES-001 — Project type declares series fields', () => {
	assert.ok(/export interface BookEntry/.test(types), 'BookEntry interface must be exported');
	assert.ok(/series\?: boolean/.test(types), 'Project.series flag must be optional boolean');
	assert.ok(/books\?: BookEntry\[\]/.test(types), 'Project.books must be optional BookEntry array');
	assert.ok(/activeBookId\?: string/.test(types), 'Project.activeBookId must be tracked');
});

test('TC-SERIES-002 — CodexEntry declares canon + bookScope', () => {
	assert.ok(/canon\?: boolean/.test(types), 'CodexEntry.canon flag must be present');
	assert.ok(/bookScope\?: string\[\]/.test(types), 'CodexEntry.bookScope must be present');
});

test('TC-SERIES-003 — manuscriptService implements series loader + actions', () => {
	assert.ok(/private async loadBooks/.test(ms), 'loadBooks must exist');
	assert.ok(/async promoteToSeries/.test(ms), 'promoteToSeries must be exposed');
	assert.ok(/async createBook/.test(ms), 'createBook must be exposed');
	assert.ok(/resolveActiveManuscriptDir/.test(ms), 'createAct must route via the active-book resolver');
});

test('TC-SERIES-004 — ProjectContext exposes series actions', () => {
	for (const name of ['promoteToSeries', 'createBook', 'switchActiveBook']) {
		assert.ok(new RegExp(`${name}:`).test(ctx), `ProjectContext must declare ${name}`);
	}
});

test('TC-SERIES-005 — Header mounts the BookSwitcher', () => {
	assert.ok(/<BookSwitcher/.test(header), 'Header must mount <BookSwitcher />');
	assert.ok(/function BookSwitcher/.test(header), 'BookSwitcher component must be defined');
	assert.ok(/Promote to series/.test(header), 'Project menu must offer Promote to series action');
	assert.ok(/New book in series/.test(header), 'Project menu must offer + New book in series action');
});

test('TC-GATE-004 — INKWELL-SCHEMAS.md documents the series layout', () => {
	for (const section of [
		'## 12. Series projects',
		'### 12.1 Promoting a single-book project to a series',
		'### 12.2 Switching between books',
		'### 12.3 Canon vs WIP codex entries',
	]) {
		assert.ok(schemas.includes(section), `INKWELL-SCHEMAS.md must contain "${section}"`);
	}
	assert.ok(/canon: true/.test(schemas), 'Schemas doc must show the canon frontmatter example');
	assert.ok(/book_scope/.test(schemas), 'Schemas doc must document book_scope');
});
