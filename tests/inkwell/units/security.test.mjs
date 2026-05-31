/*---------------------------------------------------------------------------------------------
 *  Inkwell — Gate 6 smoke test #3: preload allow-list + secret-storage contract.
 *
 *  Static-source checks only. The runtime allow-list is exercised by probe.mjs;
 *  this test guards the contract at the file level so a careless edit can't
 *  silently widen the IPC surface.
 *--------------------------------------------------------------------------------------------*/

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

const preloadJs = fs.readFileSync(path.resolve('src/vs/inkwell/electron-browser/inkwell-preload.cjs'), 'utf8');
const ipcTs = fs.readFileSync(path.resolve('src/vs/inkwell/electron-main/inkwellIpc.ts'), 'utf8');
const html = fs.readFileSync(path.resolve('src/vs/inkwell/browser/inkwell.html'), 'utf8');

test('TC-SEC-001 — preload exposes explicit IPC and event capabilities only', () => {
    assert.ok(/const INVOKE_CHANNELS = new Set/.test(preloadJs),
        'preload must declare an explicit invoke capability set');
    assert.ok(/const EVENT_CHANNELS = new Set/.test(preloadJs),
        'preload must declare an explicit event capability set');
    assert.ok(/!INVOKE_CHANNELS\.has\(channel\)/.test(preloadJs),
        'preload invoke must reject handlers not named in the capability set');
    assert.ok(/IPC capability is not allowed\./.test(preloadJs),
        'preload must keep a deterministic rejection message');
    assert.ok(!/startsWith\('inkwell:'\)/.test(preloadJs),
        'a prefix alone must never authorize privileged IPC');
});

test('TC-SEC-002 — preload still uses atomic-rename writes', () => {
    assert.ok(/\.inkwell-tmp/.test(preloadJs), 'preload writeText must use .inkwell-tmp');
    assert.ok(/fs\.rename/.test(preloadJs), 'preload must rename the tmp file over the target');
});

test('TC-M06-003 — secret storage uses electron safeStorage, not localStorage plaintext', () => {
    // The main-process handler must encrypt with safeStorage.
    assert.ok(/safeStorage\.encryptString/.test(ipcTs),
        'inkwell:secret-set handler must call safeStorage.encryptString');
    assert.ok(/safeStorage\.decryptString/.test(ipcTs),
        'inkwell:secret-get handler must call safeStorage.decryptString');
    // The preload must expose the bridge as `secrets.*` over IPC.
    assert.ok(/inkwell:secret-get/.test(preloadJs), 'preload must wire inkwell:secret-get');
    assert.ok(/inkwell:secret-set/.test(preloadJs), 'preload must wire inkwell:secret-set');
});

test('TC-SEC-003 — no eval / new Function in renderer source', () => {
    const services = fs.readdirSync(path.resolve('src/vs/inkwell/browser/services'))
        .filter(f => f.endsWith('.ts'))
        .map(f => path.resolve('src/vs/inkwell/browser/services', f));
    for (const f of services) {
        const src = fs.readFileSync(f, 'utf8');
        assert.ok(!/\beval\s*\(/.test(src), `${path.basename(f)} must not use eval()`);
        assert.ok(!/new\s+Function\s*\(/.test(src), `${path.basename(f)} must not use new Function()`);
    }
});

test('TC-SEC-004 - cloud AI endpoints require HTTPS and external URLs are scheme-limited', () => {
    assert.ok(/AI_HOST_ALLOW\.has\(u\.hostname\)\) \{ return u\.protocol === 'https:'; \}/.test(ipcTs),
        'cloud AI allow-list must require HTTPS');
    assert.ok(/parsed\.protocol !== 'https:' && parsed\.protocol !== 'mailto:'/.test(ipcTs),
        'openExternal must limit navigable URL schemes');
});

test('TC-SEC-005 - renderer CSP blocks remote/network embedding and privileged document bases', () => {
    assert.ok(/base-uri 'none'/.test(html), 'renderer CSP must block base URL injection');
    assert.ok(/object-src 'none'/.test(html), 'renderer CSP must block object embedding');
    assert.ok(/frame-src 'none'/.test(html), 'renderer CSP must block embedded remote frames');
    assert.ok(/connect-src 'self'/.test(html), 'renderer may load bundled same-origin resources but not direct external connections');
});
