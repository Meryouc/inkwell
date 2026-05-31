/*---------------------------------------------------------------------------------------------
 *  Inkwell — Gate 6 smoke test #4: top-bar modes stay Plan / Write / Edit.
 *
 *  BUG-009 was that the App.tsx Mode type drifted from Header.tsx's three-tab
 *  layout. This test pins both files to the same single source of truth.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

const appTsx = fs.readFileSync(path.resolve('src/vs/inkwell/browser/ui/App.tsx'), 'utf8');
const headerTsx = fs.readFileSync(path.resolve('src/vs/inkwell/browser/ui/Header.tsx'), 'utf8');
const paletteTsx = fs.readFileSync(path.resolve('src/vs/inkwell/browser/ui/CommandPalette.tsx'), 'utf8');

test('TC-UI-008 — App Mode type is Plan/Write/Edit (exactly three)', () => {
    assert.ok(/export type Mode\s*=\s*'Plan'\s*\|\s*'Write'\s*\|\s*'Edit'/.test(appTsx),
        'App.tsx must export the canonical three-mode union');
});

test('TC-UI-008 — Header MODES list is Plan/Write/Edit', () => {
    const match = headerTsx.match(/MODES[^=]*=\s*\[([^\]]+)\]/);
    assert.ok(match, 'Header.tsx must declare a MODES array');
    const arr = match[1];
    for (const m of ['Plan', 'Write', 'Edit']) {
        assert.ok(arr.includes(m), `Header MODES must include ${m}`);
    }
    assert.ok(!arr.includes('Chat'), 'Chat is a side panel, not a top-bar mode');
    assert.ok(!arr.includes('Review'), 'Review was renamed to Edit');
});

test('TC-UI-008 — Command palette offers the same three modes', () => {
    assert.ok(/const modes: Mode\[\]\s*=\s*\['Plan',\s*'Write',\s*'Edit'\]/.test(paletteTsx),
        'CommandPalette must enumerate the same three modes');
});

test('TC-UI-008 — chat-as-side-panel is wired', () => {
    assert.ok(/<ChatPanel/.test(appTsx), 'App.tsx must mount the ChatPanel');
    assert.ok(/chatOpen/.test(appTsx), 'App.tsx must keep chat as toggleable state');
});
