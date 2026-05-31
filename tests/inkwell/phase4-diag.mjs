/* Quick diagnostic — connect to a running Inkwell and dump scene-card structure. */
import { spawn } from 'child_process';
import { chromium } from 'playwright';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const EXE = path.join(ROOT, '.build', 'electron', 'Inkwell.exe');
const SAMPLE = path.resolve(ROOT, '..', 'inkwell', 'sample-project');
const FIXTURE = path.join(ROOT, '.build', 'phase4-diag-' + Date.now());
const PORT = 9338;

const sleep = ms => new Promise(r => setTimeout(r, ms));

fs.cpSync(SAMPLE, FIXTURE, { recursive: true, filter: s => !s.includes('.inkwell') });

const env = { ...process.env, INKWELL_SHELL: '1', INKWELL_PROJECT_PATH: FIXTURE };
delete env.ELECTRON_RUN_AS_NODE;
const proc = spawn(EXE, [ROOT, `--remote-debugging-port=${PORT}`], { env, stdio: ['ignore', 'pipe', 'pipe'], cwd: ROOT });

try {
    let browser;
    for (let i = 0; i < 30; i++) {
        try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`); break; }
        catch { await sleep(500); }
    }
    let page;
    for (let i = 0; i < 30; i++) {
        for (const ctx of browser.contexts()) {
            for (const p of ctx.pages()) {
                if (p.url().includes('inkwell.html')) { page = p; break; }
            }
            if (page) { break; }
        }
        if (page) { break; }
        await sleep(500);
    }
    await page.waitForFunction(() => document.getElementById('inkwell-root')?.children.length > 0, { timeout: 15000 });
    await sleep(2500);
    const tourSkip = await page.$('.tour-skip');
    if (tourSkip) { await tourSkip.click(); }
    await page.click('button.tb-mode:has-text("Plan")').catch(() => null);
    await sleep(1500);

    const dump = await page.evaluate(() => {
        const scenes = Array.from(document.querySelectorAll('.scene'));
        return scenes.slice(0, 5).map((s, i) => ({
            i,
            title: s.querySelector('.title')?.textContent || '',
            chips: s.querySelector('.scene-codex')?.textContent || '(no scene-codex div)',
            pov: s.querySelector('.pill.pov')?.textContent || '',
            status: s.querySelector('.pill.status')?.textContent || '',
            summary: s.querySelector('.scene-summary')?.textContent?.slice(0, 60) || '',
        }));
    });
    console.log('scenes seen by DOM:');
    console.log(JSON.stringify(dump, null, 2));

    const fmDump = await page.evaluate(async () => {
        try {
            const env = await window.inkwellNative.ipc.invoke('inkwell:get-env');
            return { ok: true, env };
        } catch (e) { return { ok: false, err: e.message }; }
    });
    console.log('env:', JSON.stringify(fmDump));
} finally {
    try { proc.kill('SIGTERM'); } catch {}
    await sleep(500);
    try { proc.kill('SIGKILL'); } catch {}
    fs.rmSync(FIXTURE, { recursive: true, force: true });
}
process.exit(0);
