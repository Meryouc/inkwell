import * as vscode from 'vscode';
import * as path from 'path';
import { listMarkdownTree, FsNode } from '../util/fs';

export class OutlineItem extends vscode.TreeItem {
  constructor(public readonly node: FsNode, public readonly group: string) {
    super(
      node.kind === 'dir' ? node.name : node.name.replace(/\.md$/, ''),
      node.kind === 'dir' ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None
    );
    if (node.kind === 'file') {
      this.resourceUri = vscode.Uri.file(node.path);
      this.command = { command: 'vscode.open', title: 'Open', arguments: [this.resourceUri] };
    }
    this.iconPath = group === 'outline'
      ? new vscode.ThemeIcon('list-tree')
      : new vscode.ThemeIcon('note');
  }
}

export class OutlineTreeProvider implements vscode.TreeDataProvider<OutlineItem> {
  private _onDidChange = new vscode.EventEmitter<OutlineItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChange.event;

  refresh() { this._onDidChange.fire(); }

  getTreeItem(el: OutlineItem): vscode.TreeItem { return el; }

  async getChildren(element?: OutlineItem): Promise<OutlineItem[]> {
    const root = vscode.workspace.workspaceFolders?.[0];
    if (!root) return [];
    const cfg = vscode.workspace.getConfiguration('inkwell');
    const outlineFolder = cfg.get<string>('workspace.outlineFolder', 'outline');
    const notesFolder = cfg.get<string>('workspace.notesFolder', 'notes');

    if (!element) {
      const items: OutlineItem[] = [];
      const outlineDir = path.join(root.uri.fsPath, outlineFolder);
      const notesDir = path.join(root.uri.fsPath, notesFolder);
      const outlineNodes = await listMarkdownTree(outlineDir);
      const notesNodes = await listMarkdownTree(notesDir);
      for (const n of outlineNodes) items.push(new OutlineItem(n, 'outline'));
      for (const n of notesNodes) items.push(new OutlineItem(n, 'notes'));
      return items;
    }

    const nodes = await listMarkdownTree(element.node.path);
    return nodes.map(n => new OutlineItem(n, element.group));
  }
}
