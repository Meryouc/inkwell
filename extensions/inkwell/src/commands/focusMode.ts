import * as vscode from 'vscode';

let active = false;
let prev: Record<string, any> = {};

const FOCUS_SETTINGS: Record<string, any> = {
  'workbench.activityBar.visible': false,
  'workbench.statusBar.visible': true,
  'editor.lineNumbers': 'off',
  'editor.minimap.enabled': false,
  'editor.glyphMargin': false,
  'editor.folding': false,
  'editor.renderLineHighlight': 'none',
  'editor.occurrencesHighlight': false,
  'editor.cursorBlinking': 'smooth',
  'editor.cursorSmoothCaretAnimation': 'on',
  'workbench.editor.showTabs': 'none',
  'breadcrumbs.enabled': false
};

export function registerFocusMode(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.commands.registerCommand('inkwell.focusMode.toggle', async () => {
      const cfg = vscode.workspace.getConfiguration();
      if (!active) {
        prev = {};
        for (const key of Object.keys(FOCUS_SETTINGS)) {
          prev[key] = cfg.inspect(key)?.globalValue;
          await cfg.update(key, FOCUS_SETTINGS[key], vscode.ConfigurationTarget.Global);
        }
        active = true;
        vscode.window.showInformationMessage('Inkwell: focus mode on.');
      } else {
        for (const key of Object.keys(FOCUS_SETTINGS)) {
          await cfg.update(key, prev[key], vscode.ConfigurationTarget.Global);
        }
        active = false;
        vscode.window.showInformationMessage('Inkwell: focus mode off.');
      }
    })
  );
}
