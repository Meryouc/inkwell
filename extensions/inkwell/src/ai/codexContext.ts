import * as vscode from 'vscode';
import * as path from 'path';
import { walkMarkdownFiles, readFile } from '../util/fs';

interface CodexEntry {
  title: string;
  aliases: string[];
  category: string;
  body: string;
  path: string;
}

let cached: { mtime: number; entries: CodexEntry[] } | null = null;

async function loadAllCodexEntries(): Promise<CodexEntry[]> {
  const root = vscode.workspace.workspaceFolders?.[0];
  if (!root) return [];
  const cfg = vscode.workspace.getConfiguration('inkwell');
  const codexFolder = cfg.get<string>('workspace.codexFolder', 'codex');
  const base = path.join(root.uri.fsPath, codexFolder);
  const files = await walkMarkdownFiles(base);

  const entries: CodexEntry[] = [];
  for (const f of files) {
    try {
      const body = await readFile(vscode.Uri.file(f));
      const { title, aliases } = parseTitleAndAliases(body, f);
      const category = path.basename(path.dirname(f));
      entries.push({ title, aliases, category, body: body.trim(), path: f });
    } catch { /* skip */ }
  }
  return entries;
}

function parseTitleAndAliases(body: string, filePath: string): { title: string; aliases: string[] } {
  const lines = body.split(/\r?\n/);
  let title = path.basename(filePath).replace(/\.md$/, '').replace(/[-_]/g, ' ');
  let aliases: string[] = [];

  // Look for frontmatter
  if (lines[0]?.trim() === '---') {
    const end = lines.slice(1).findIndex(l => l.trim() === '---');
    if (end >= 0) {
      for (const line of lines.slice(1, end + 1)) {
        const m = line.match(/^(\w+):\s*(.*)$/);
        if (!m) continue;
        const [, key, val] = m;
        if (key === 'name' || key === 'title') title = val.trim().replace(/^["']|["']$/g, '');
        if (key === 'aliases' || key === 'aka') {
          aliases = val.trim().replace(/^\[|\]$/g, '').split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
        }
      }
    }
  } else {
    // First H1 wins
    const h1 = lines.find(l => l.startsWith('# '));
    if (h1) title = h1.replace(/^#\s+/, '').trim();
  }

  return { title, aliases };
}

export async function buildCodexContext(text: string): Promise<string> {
  const cfg = vscode.workspace.getConfiguration('inkwell');
  if (!cfg.get<boolean>('codex.autoInject', true)) return '';

  // Cache invalidation: just check workspace mtime crudely (cheap)
  const now = Date.now();
  if (!cached || now - cached.mtime > 30_000) {
    cached = { mtime: now, entries: await loadAllCodexEntries() };
  }

  const mentioned: CodexEntry[] = [];
  const lowerText = text.toLowerCase();
  for (const e of cached.entries) {
    const names = [e.title, ...e.aliases].map(n => n.toLowerCase());
    if (names.some(n => n.length > 2 && lowerText.includes(n))) {
      mentioned.push(e);
    }
  }

  if (mentioned.length === 0) return '';
  const blocks = mentioned.map(e => {
    const aka = e.aliases.length ? ` (also: ${e.aliases.join(', ')})` : '';
    return `### ${e.title}${aka}  [${e.category}]\n${e.body}`;
  });
  return blocks.join('\n\n---\n\n');
}

export function invalidateCodexCache() {
  cached = null;
}
