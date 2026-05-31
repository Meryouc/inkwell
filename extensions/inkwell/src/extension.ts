import * as vscode from 'vscode';
import { ManuscriptTreeProvider } from './views/manuscriptTree';
import { CodexTreeProvider } from './views/codexTree';
import { OutlineTreeProvider } from './views/outlineTree';
import { registerEditorialCommands } from './commands/editorial';
import { registerRewriteCommands } from './commands/rewrite';
import { registerMetricsCommand } from './commands/metrics';
import { registerScaffoldCommand } from './commands/scaffold';
import { registerFocusMode } from './commands/focusMode';
import { WordCountStatusBar } from './views/statusBar';

export function activate(context: vscode.ExtensionContext) {
  const manuscriptProvider = new ManuscriptTreeProvider();
  const codexProvider = new CodexTreeProvider();
  const outlineProvider = new OutlineTreeProvider();

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('inkwell.manuscript', manuscriptProvider),
    vscode.window.registerTreeDataProvider('inkwell.codex', codexProvider),
    vscode.window.registerTreeDataProvider('inkwell.outline', outlineProvider),
    vscode.commands.registerCommand('inkwell.refresh', () => {
      manuscriptProvider.refresh();
      codexProvider.refresh();
      outlineProvider.refresh();
    })
  );

  registerEditorialCommands(context);
  registerRewriteCommands(context);
  registerMetricsCommand(context);
  registerScaffoldCommand(context);
  registerFocusMode(context);

  const statusBar = new WordCountStatusBar();
  context.subscriptions.push(statusBar);

  vscode.workspace.onDidChangeWorkspaceFolders(() => {
    manuscriptProvider.refresh();
    codexProvider.refresh();
    outlineProvider.refresh();
  }, null, context.subscriptions);

  const watcher = vscode.workspace.createFileSystemWatcher('**/*.md');
  watcher.onDidCreate(() => {
    manuscriptProvider.refresh();
    codexProvider.refresh();
    outlineProvider.refresh();
  });
  watcher.onDidDelete(() => {
    manuscriptProvider.refresh();
    codexProvider.refresh();
    outlineProvider.refresh();
  });
  context.subscriptions.push(watcher);
}

export function deactivate() {}
