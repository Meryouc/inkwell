import * as vscode from 'vscode';
import * as path from 'path';
import { listMarkdownTree, FsNode } from '../util/fs';
import { countWords } from '../analysis/metrics';

export class ManuscriptItem extends vscode.TreeItem {
  constructor(public readonly node: FsNode, public readonly wordCount: number) {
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
      this.description = wordCount > 0 ? `${wordCount.toLocaleString()} w` : undefined;
      this.iconPath = new vscode.ThemeIcon('book');
    } else {
      this.iconPath = new vscode.ThemeIcon('folder');
      this.description = wordCount > 0 ? `${wordCount.toLocaleString()} w` : undefined;
    }
  }
}

export class ManuscriptTreeProvider implements vscode.TreeDataProvider<ManuscriptItem> {
  private _onDidChange = new vscode.EventEmitter<ManuscriptItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChange.event;

  refresh() { this._onDidChange.fire(); }

  getTreeItem(el: ManuscriptItem): vscode.TreeItem { return el; }

  async getChildren(element?: ManuscriptItem): Promise<ManuscriptItem[]> {
    const root = vscode.workspace.workspaceFolders?.[0];
    if (!root) return [];
    const cfg = vscode.workspace.getConfiguration('inkwell');
    const manuscriptFolder = cfg.get<string>('workspace.manuscriptFolder', 'manuscript');
    const base = element ? element.node.path : path.join(root.uri.fsPath, manuscriptFolder);
    const nodes = await listMarkdownTree(base);
    const items: ManuscriptItem[] = [];
    for (const n of nodes) {
      const count = await this.totalWords(n);
      items.push(new ManuscriptItem(n, count));
    }
    return items;
  }

  private async totalWords(node: FsNode): Promise<number> {
    if (node.kind === 'file') {
      try {
        const buf = await vscode.workspace.fs.readFile(vscode.Uri.file(node.path));
        return countWords(Buffer.from(buf).toString('utf8'));
      } catch { return 0; }
    }
    const children = await listMarkdownTree(node.path);
    let total = 0;
    for (const c of children) total += await this.totalWords(c);
    return total;
  }
}
