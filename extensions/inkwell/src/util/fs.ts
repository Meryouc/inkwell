import * as vscode from 'vscode';
import * as path from 'path';

export type FsNode = { kind: 'dir' | 'file'; name: string; path: string };

export async function listMarkdownTree(dir: string): Promise<FsNode[]> {
  try {
    const entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(dir));
    const out: FsNode[] = [];
    for (const [name, type] of entries) {
      if (name.startsWith('.')) continue;
      const full = path.join(dir, name);
      if (type === vscode.FileType.Directory) {
        out.push({ kind: 'dir', name, path: full });
      } else if (type === vscode.FileType.File && (name.endsWith('.md') || name.endsWith('.txt'))) {
        out.push({ kind: 'file', name, path: full });
      }
    }
    out.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return out;
  } catch {
    return [];
  }
}

export async function readFile(uri: vscode.Uri): Promise<string> {
  const buf = await vscode.workspace.fs.readFile(uri);
  return Buffer.from(buf).toString('utf8');
}

export async function walkMarkdownFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  const nodes = await listMarkdownTree(dir);
  for (const n of nodes) {
    if (n.kind === 'file') out.push(n.path);
    else out.push(...await walkMarkdownFiles(n.path));
  }
  return out;
}
