import * as vscode from 'vscode';
import * as path from 'path';
import { listMarkdownTree, FsNode } from '../util/fs';

export class CodexItem extends vscode.TreeItem {
  constructor(public readonly node: FsNode) {
    super(
      node.kind === 'dir' ? node.name : node.name.replace(/\.md$/, ''),
      node.kind === 'dir' ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None
    );
    if (node.kind === 'file') {
      this.resourceUri = vscode.Uri.file(node.path);
      this.command = {
        command: 'vscode.open',
        title: 'Open',
        arguments: [this.resourceUri]
      };
      this.iconPath = iconForCategory(path.basename(path.dirname(node.path)));
    } else {
      this.iconPath = iconForCategory(node.name);
    }
  }
}

function iconForCategory(name: string): vscode.ThemeIcon {
  const n = name.toLowerCase();
  if (n.startsWith('char')) return new vscode.ThemeIcon('person');
  if (n.startsWith('plac') || n.startsWith('loc')) return new vscode.ThemeIcon('globe');
  if (n.startsWith('lore') || n.startsWith('magic') || n.startsWith('world')) return new vscode.ThemeIcon('sparkle');
  if (n.startsWith('item') || n.startsWith('object')) return new vscode.ThemeIcon('package');
  if (n.startsWith('fact') || n.startsWith('group')) return new vscode.ThemeIcon('organization');
  return new vscode.ThemeIcon('book');
}

export class CodexTreeProvider implements vscode.TreeDataProvider<CodexItem> {
  private _onDidChange = new vscode.EventEmitter<CodexItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChange.event;

  refresh() { this._onDidChange.fire(); }

  getTreeItem(el: CodexItem): vscode.TreeItem { return el; }

  async getChildren(element?: CodexItem): Promise<CodexItem[]> {
    const root = vscode.workspace.workspaceFolders?.[0];
    if (!root) return [];
    const cfg = vscode.workspace.getConfiguration('inkwell');
    const codexFolder = cfg.get<string>('workspace.codexFolder', 'codex');
    const base = element ? element.node.path : path.join(root.uri.fsPath, codexFolder);
    const nodes = await listMarkdownTree(base);
    return nodes.map(n => new CodexItem(n));
  }
}
