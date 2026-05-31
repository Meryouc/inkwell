import * as vscode from 'vscode';
import { countWords, computeMetrics } from '../analysis/metrics';

export class WordCountStatusBar implements vscode.Disposable {
  private item: vscode.StatusBarItem;
  private subs: vscode.Disposable[] = [];

  constructor() {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.command = 'inkwell.metrics.current';
    this.subs.push(
      vscode.window.onDidChangeActiveTextEditor(() => this.update()),
      vscode.workspace.onDidChangeTextDocument(e => {
        if (e.document === vscode.window.activeTextEditor?.document) this.update();
      }),
      vscode.window.onDidChangeTextEditorSelection(() => this.update())
    );
    this.update();
  }

  private update() {
    const ed = vscode.window.activeTextEditor;
    if (!ed || ed.document.languageId !== 'markdown') {
      this.item.hide();
      return;
    }
    const sel = ed.selection;
    if (!sel.isEmpty) {
      const text = ed.document.getText(sel);
      const w = countWords(text);
      this.item.text = `$(pencil) ${w.toLocaleString()} selected`;
    } else {
      const full = ed.document.getText();
      const m = computeMetrics(full);
      this.item.text = `$(pencil) ${m.words.toLocaleString()} w · ${(m.dialogueRatio * 100).toFixed(0)}% dialogue`;
    }
    this.item.tooltip = 'Click for full metrics';
    this.item.show();
  }

  dispose() {
    this.item.dispose();
    for (const s of this.subs) s.dispose();
  }
}
