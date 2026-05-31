import * as vscode from 'vscode';
import * as path from 'path';
import { runAIStream } from '../ai/provider';
import { SYSTEM_DEVELOPMENTAL, SYSTEM_LINE, SYSTEM_COPY, userPromptWithContext } from '../ai/prompts';
import { buildCodexContext } from '../ai/codexContext';
import { showEditorialPanel } from '../views/editorialPanel';

type Pass = 'developmental' | 'line' | 'copy';

const SYSTEMS: Record<Pass, string> = {
  developmental: SYSTEM_DEVELOPMENTAL,
  line: SYSTEM_LINE,
  copy: SYSTEM_COPY
};

const LABELS: Record<Pass, string> = {
  developmental: 'Developmental pass',
  line: 'Line edit pass',
  copy: 'Copy edit pass'
};

export function registerEditorialCommands(context: vscode.ExtensionContext) {
  for (const pass of ['developmental', 'line', 'copy'] as Pass[]) {
    context.subscriptions.push(
      vscode.commands.registerCommand(`inkwell.editorial.${pass}`, () => runPass(pass))
    );
  }
}

async function runPass(pass: Pass) {
  const ed = vscode.window.activeTextEditor;
  if (!ed) { vscode.window.showWarningMessage('Inkwell: no active editor.'); return; }

  const selection = ed.selection.isEmpty ? ed.document.getText() : ed.document.getText(ed.selection);
  if (!selection.trim()) { vscode.window.showWarningMessage('Inkwell: nothing to edit.'); return; }

  const fileName = path.basename(ed.document.fileName);
  const cfg = vscode.workspace.getConfiguration('inkwell');
  const voiceNote = cfg.get<string>('editorial.voiceNote', '');

  const panel = showEditorialPanel(LABELS[pass], fileName);

  await vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification,
    title: `Inkwell: ${LABELS[pass]}…`,
    cancellable: true
  }, async (_progress, token) => {
    try {
      const codexCtx = await buildCodexContext(selection);
      const user = userPromptWithContext(selection, fileName, codexCtx, voiceNote);

      await runAIStream({
        systemBlocks: [
          { text: SYSTEMS[pass], cache: true },
          ...(codexCtx ? [{ text: `Reference codex (do not output, but use):\n${codexCtx}`, cache: true }] : [])
        ],
        user
      }, (chunk) => panel.appendMarkdown(chunk), token);

      panel.done();
    } catch (e: any) {
      panel.error(e?.message ?? String(e));
    }
  });
}
