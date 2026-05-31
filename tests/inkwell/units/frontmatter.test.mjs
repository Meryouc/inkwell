import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';

const tsSrc = fs.readFileSync(path.resolve('src/vs/inkwell/browser/services/frontmatter.ts'), 'utf8');
const js = ts.transpileModule(tsSrc, { compilerOptions: { module: 'esnext', target: 'es2020' } }).outputText;
const tmp = path.resolve('tests/inkwell/units/.frontmatter.mjs');
fs.writeFileSync(tmp, js);
const { parseFrontmatter, serializeFrontmatter } = await import('./.frontmatter.mjs');

test('TC-M02-003 round-trips known scene fields', () => {
    const fm = {
        title: 'Opening',
        chapter: 1,
        order: 1,
        status: 'draft',
        beat: 'opening-image',
        pov: 'Maren',
        location: 'bridge',
        characters_present: ['Maren', 'Ben'],
        summary: 'She watches the river',
    };
    const body = 'Hello body.\n';
    const serialized = serializeFrontmatter(fm, body);
    const parsed = parseFrontmatter(serialized);
    for (const k of Object.keys(fm)) {
        if (Array.isArray(fm[k])) {
            assert.deepEqual(parsed.frontmatter[k], fm[k], `field ${k}`);
        } else {
            assert.equal(parsed.frontmatter[k], fm[k], `field ${k}`);
        }
    }
    assert.equal(parsed.body, body, 'body byte-equal');
});

test('TC-M02-004 malformed YAML does not throw', () => {
    const raw = '---\ntitle: "unclosed\nbroken: line: with colons\norder: not-a-number\n---\nbody';
    const parsed = parseFrontmatter(raw);
    assert.equal(typeof parsed, 'object');
    assert.equal(parsed.body, 'body');
});

test('TC-M02-015 characters_present scalar value behaviour', () => {
    const raw = '---\ncharacters_present: Maren\n---\n';
    const p = parseFrontmatter(raw);
    // Document actual: scalar stays scalar string. Downstream services must
    // tolerate that or this becomes a defect at integration level.
    console.log('  characters_present:', JSON.stringify(p.frontmatter.characters_present));
    assert.ok(p.frontmatter.characters_present === 'Maren' || (Array.isArray(p.frontmatter.characters_present) && p.frontmatter.characters_present[0] === 'Maren'));
});

test('TC-M02-014 duplicate keys in same block: last wins (document behaviour)', () => {
    const raw = '---\norder: 1\norder: 2\n---\n';
    const p = parseFrontmatter(raw);
    console.log('  duplicate order:', p.frontmatter.order);
    assert.equal(p.frontmatter.order, 2);
});

test('escapeYaml roundtrip — strings with colons get quoted', () => {
    const fm = { line: 'colon: in middle' };
    const out = serializeFrontmatter(fm, '');
    assert.ok(out.includes('"colon: in middle"') || out.match(/line:\s*'colon: in middle'/), 'value with colon must be quoted; got: '+out);
    const back = parseFrontmatter(out);
    assert.equal(back.frontmatter.line, 'colon: in middle');
});

test('escapeYaml roundtrip - quotes and backslashes remain byte-equivalent', () => {
    const fm = { title: 'She said "Go"', folder: 'C:\\drafts\\one' };
    const back = parseFrontmatter(serializeFrontmatter(fm, 'Body'));
    assert.equal(back.frontmatter.title, fm.title);
    assert.equal(back.frontmatter.folder, fm.folder);
});
