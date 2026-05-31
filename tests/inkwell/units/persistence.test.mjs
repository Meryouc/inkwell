import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import * as ts from 'typescript';
import { pathToFileURL } from 'node:url';

function transpileService(name) {
    const source = fs.readFileSync(path.resolve(`src/vs/inkwell/browser/services/${name}.ts`), 'utf8');
    const js = ts.transpileModule(source, { compilerOptions: { module: 'esnext', target: 'es2022' } }).outputText;
    const target = path.join(os.tmpdir(), `inkwell-${name}-${process.pid}.mjs`);
    fs.writeFileSync(target, js);
    return import(`${pathToFileURL(target).href}?${Date.now()}`);
}

const { copyProjectContent, installStagedProjectContent } = await transpileService('projectContent');
const { listTrash, moveToTrash, restoreTrashEntry } = await transpileService('trashService');

function nodeAdapter(failRenameFromFragment) {
    return {
        async readText(p) { return fsp.readFile(p, 'utf8'); },
        async writeText(p, content) { await fsp.mkdir(path.dirname(p), { recursive: true }); await fsp.writeFile(p, content, 'utf8'); },
        async writeBinary(p, base64) { await fsp.writeFile(p, Buffer.from(base64, 'base64')); },
        async exists(p) { try { await fsp.access(p); return true; } catch { return false; } },
        async isDirectory(p) { try { return (await fsp.stat(p)).isDirectory(); } catch { return false; } },
        async listEntries(p) { return fsp.readdir(p); },
        async stat(p) { try { const s = await fsp.stat(p); return { mtimeMs: s.mtimeMs, size: s.size, isDir: s.isDirectory() }; } catch { return null; } },
        async mkdir(p) { await fsp.mkdir(p, { recursive: true }); },
        async rename(from, to) {
            if (failRenameFromFragment && from.includes(failRenameFromFragment)) {
                throw new Error('injected rename failure');
            }
            await fsp.mkdir(path.dirname(to), { recursive: true });
            await fsp.rename(from, to);
        },
        async remove(p) { await fsp.rm(p, { recursive: true, force: true }); },
        async copy(from, to) { await fsp.cp(from, to, { recursive: true }); },
        join: path.join,
        basename: path.basename,
        dirname: path.dirname,
        extname: path.extname,
        homedir: os.homedir,
    };
}

async function tempProject(t) {
    const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'inkwell-persistence-'));
    t.after(() => fsp.rm(root, { recursive: true, force: true }));
    return root;
}

async function write(p, text) {
    await fsp.mkdir(path.dirname(p), { recursive: true });
    await fsp.writeFile(p, text, 'utf8');
}

test('TC-DATA-001 - staged restore includes series books and replaces live prose', async t => {
    const root = await tempProject(t);
    const fa = nodeAdapter();
    await write(path.join(root, 'books', '01-novel', 'manuscript', 'scene.md'), 'saved series prose');
    await write(path.join(root, 'codex', 'characters', 'lead.md'), 'saved canon');
    const captured = path.join(root, '.inkwell', 'captured');
    await copyProjectContent(fa, root, captured);

    await write(path.join(root, 'books', '01-novel', 'manuscript', 'scene.md'), 'live changed prose');
    const tx = path.join(root, '.inkwell', 'transactions', 'restore');
    const incoming = path.join(tx, 'incoming');
    await copyProjectContent(fa, captured, incoming);
    await installStagedProjectContent(fa, root, incoming, path.join(tx, 'previous'));

    assert.equal(await fsp.readFile(path.join(root, 'books', '01-novel', 'manuscript', 'scene.md'), 'utf8'), 'saved series prose');
    assert.equal(await fsp.readFile(path.join(root, 'codex', 'characters', 'lead.md'), 'utf8'), 'saved canon');
});

test('TC-DATA-002 - failed staged restore rolls already-installed content back', async t => {
    const root = await tempProject(t);
    await write(path.join(root, 'manuscript', 'scene.md'), 'live prose');
    await write(path.join(root, 'codex', 'entry.md'), 'live canon');
    const incoming = path.join(root, '.inkwell', 'transactions', 'failed', 'incoming');
    await write(path.join(incoming, 'manuscript', 'scene.md'), 'restored prose');
    await write(path.join(incoming, 'codex', 'entry.md'), 'restored canon');
    const failOn = path.join('incoming', 'codex');

    await assert.rejects(
        installStagedProjectContent(nodeAdapter(failOn), root, incoming, path.join(root, '.inkwell', 'transactions', 'failed', 'previous')),
        /injected rename failure/,
    );
    assert.equal(await fsp.readFile(path.join(root, 'manuscript', 'scene.md'), 'utf8'), 'live prose');
    assert.equal(await fsp.readFile(path.join(root, 'codex', 'entry.md'), 'utf8'), 'live canon');
});

test('TC-DATA-003 - deleting author content moves it into project trash with recovery metadata', async t => {
    const root = await tempProject(t);
    const source = path.join(root, 'manuscript', 'scene.md');
    await write(source, 'irreplaceable paragraph');
    const entry = await moveToTrash(nodeAdapter(), root, source);

    await assert.rejects(fsp.access(source));
    assert.equal(await fsp.readFile(entry.storedPath, 'utf8'), 'irreplaceable paragraph');
    const metadata = JSON.parse(await fsp.readFile(path.join(root, '.inkwell', 'trash', entry.id, 'trash.json'), 'utf8'));
    assert.equal(metadata.originalPath, source);
});

test('TC-DATA-007 - trash listing and restore return author content to its original path', async t => {
    const root = await tempProject(t);
    const fa = nodeAdapter();
    const source = path.join(root, 'manuscript', 'restorable.md');
    await write(source, 'recover this sentence');
    const moved = await moveToTrash(fa, root, source);

    const entries = await listTrash(fa, root);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].id, moved.id);

    await restoreTrashEntry(fa, root, entries[0]);
    assert.equal(await fsp.readFile(source, 'utf8'), 'recover this sentence');
    assert.equal(await fsp.access(moved.storedPath).then(() => true, () => false), false);
});

test('TC-DATA-008 - trash restore rejects original paths outside the project boundary', async t => {
    const root = await tempProject(t);
    const fa = nodeAdapter();
    const source = path.join(root, 'manuscript', 'safe.md');
    await write(source, 'content');
    const moved = await moveToTrash(fa, root, source);
    const sibling = root + '-outside';

    await assert.rejects(
        restoreTrashEntry(fa, root, { ...moved, originalPath: path.join(sibling, 'stolen.md') }),
        /outside the project/,
    );
    assert.equal(await fsp.readFile(moved.storedPath, 'utf8'), 'content');
});

test('TC-DATA-009 - trash restore never overwrites a new file at the original path', async t => {
    const root = await tempProject(t);
    const fa = nodeAdapter();
    const source = path.join(root, 'notes', 'working.md');
    await write(source, 'old note');
    const moved = await moveToTrash(fa, root, source);
    await write(source, 'new note');

    await assert.rejects(
        restoreTrashEntry(fa, root, moved),
        /already exists/,
    );
    assert.equal(await fsp.readFile(source, 'utf8'), 'new note');
    assert.equal(await fsp.readFile(moved.storedPath, 'utf8'), 'old note');
});
