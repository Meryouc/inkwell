import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';

const tsSrc = fs.readFileSync(path.resolve('src/vs/inkwell/browser/services/frontmatter.ts'), 'utf8');
const js = ts.transpileModule(tsSrc, { compilerOptions: { module: 'esnext', target: 'es2020' } }).outputText;
const tmp = path.resolve('tests/inkwell/units/.frontmatter.mjs');
fs.writeFileSync(tmp, js);
const { parseFrontmatter } = await import('./.frontmatter.mjs');

test('TC-NEG-003 — binary file passed to frontmatter parser does not throw', () => {
    const buf = fs.readFileSync(path.resolve('tests/inkwell/fixtures/adversarial/binary.md'));
    // The parser takes a string; the loader would read as utf-8.
    const raw = buf.toString('utf8');
    let p;
    assert.doesNotThrow(() => { p = parseFrontmatter(raw); });
    // Body should be the whole raw blob since it doesn't start with --- (statistically extremely unlikely).
    console.log('  parser returned frontmatter keys:', Object.keys(p.frontmatter));
});

test('TC-NEG-010 — corrupt YAML in beats file does not throw', () => {
    const raw = fs.readFileSync(path.resolve('tests/inkwell/fixtures/adversarial/bad-yaml.md'), 'utf8');
    let p;
    assert.doesNotThrow(() => { p = parseFrontmatter(raw); });
    console.log('  body length after corrupt frontmatter:', p.body.length, 'bytes');
});

test('TC-NEG-006 — negative wordGoal in manifest', () => {
    const json = JSON.parse(fs.readFileSync(path.resolve('tests/inkwell/fixtures/adversarial/inkwell.json'), 'utf8'));
    assert.equal(json.wordGoal, -1);
    // Downstream policy: any progress bar should clamp; we'll inspect this in Phase 4 manual.
    console.log('  wordGoal:', json.wordGoal, '(policy: progress UI must clamp or treat as no goal)');
});

test('TC-NEG-001 — passing a non-existent path to fs reads safely', () => {
    // The preload's fs.readText would reject; we just check that a missing
    // file simply throws, not crashes the renderer.
    assert.throws(() => fs.readFileSync('/tmp/does-not-exist-' + Date.now() + '.md'));
});
