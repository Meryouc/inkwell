/*---------------------------------------------------------------------------------------------
 *  Inkwell — Gate 6 smoke test #5: theme catalogue and native title-bar wiring.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

const themeTs = fs.readFileSync(path.resolve('src/vs/inkwell/browser/state/Theme.ts'), 'utf8');
const settingsTsx = fs.readFileSync(path.resolve('src/vs/inkwell/browser/ui/SettingsDialog.tsx'), 'utf8');
const ipcTs = fs.readFileSync(path.resolve('src/vs/inkwell/electron-main/inkwellIpc.ts'), 'utf8');

test('TC-M21-002 — Theme.ts ships exactly four named themes', () => {
    const m = themeTs.match(/export type ThemeName\s*=\s*([^;]+);/);
    assert.ok(m, 'ThemeName union must be declared');
    const names = m[1].split('|').map(s => s.trim().replace(/['"]/g, ''));
    assert.deepEqual(names.sort(), ['amoled', 'cream', 'dark', 'white']);
});

test('TC-M21-002 — SettingsDialog exposes the same four themes to the user', () => {
    for (const id of ["id: 'cream'", "id: 'white'", "id: 'dark'", "id: 'amoled'"]) {
        assert.ok(settingsTsx.includes(id), `Settings must offer ${id}`);
    }
});

test('TC-M21-013 — no "VS Code" leaks in user-visible strings', () => {
    const settingsTsx = fs.readFileSync(path.resolve('src/vs/inkwell/browser/ui/SettingsDialog.tsx'), 'utf8');
    const aboutTsx = fs.readFileSync(path.resolve('src/vs/inkwell/browser/ui/AboutDialog.tsx'), 'utf8');
    assert.ok(!/VS Code/.test(settingsTsx), 'SettingsDialog must not mention "VS Code"');
    assert.ok(!/VS Code/.test(aboutTsx), 'AboutDialog must not mention "VS Code"');
});

test('TC-M21-002 — title-bar overlay IPC handler exists for theme sync', () => {
    assert.ok(/inkwell:set-titlebar-theme/.test(ipcTs),
        'inkwell:set-titlebar-theme handler must be registered in main');
    assert.ok(/setTitleBarOverlay/.test(ipcTs),
        'handler must call setTitleBarOverlay so Windows mins/max/close re-skin');
});
