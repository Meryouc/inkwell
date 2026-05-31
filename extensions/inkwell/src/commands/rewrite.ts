import * as vscode from 'vscode';
import * as path from 'path';
import { runAIStream } from '../ai/provider';
import {
  SYSTEM_TIGHTEN, SYSTEM_EXPAND, SYSTEM_CONTINUE, SYSTEM_DIALOGUE_BEAT,
  userPromptWithContext
} from '../ai/prompts';
import { buildCodexContext } from '../ai/codexContext';
import { showEditorialPanel } from '../views/editorialPanel';

export function registerRewriteCommands(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.commands.registerCommand('inkwell.rewrite.tighten', () => runRewrite('tighten', SYSTEM_TIGHTEN)),
    vscode.commands.registerCommand('inkwell.rewrite.expand', () => runRewrite('expand', SYSTEM_EXPAND)),
    vscode.commands.registerCommand('inkwell.rewrite.dialogueBeat', () => runRewrite('dialogueBeat', SYSTEM_DIALOGUE_BEAT)),
    vscode.commands.registerCommand('inkwell.rewrite.continue', () => runContinue())
  );
}

async function runRewrite(label: string, system: string) {
  const ed = vscode.window.activeTextEditor;
  if (!ed) return;
  if (ed.selection.isEmpty) {
    vscode.window.showWarningMessage('Inkwell: select the text you want to rewrite first.');
    return;
  }
  const selection = ed.document.getText(ed.selection);
  const fileName = path.basename(ed.document.fileName);
  const voiceNote = vscode.workspace.getConfiguration('inkwell').get<string>('editorial.voiceNote', '');

  const panel = showEditorialPanel(`Rewrite: ${label}`, fileName);

  await vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification,
    title: `Inkwell: ${label}…`,
    cancellable: true
  }, async (_p, token) => {
    try {
      const codexCtx = await buildCodexContext(selection);
      const user = userPromptWithContext(selection, fileName, codexCtx, voiceNote);
      await runAIStream({
        systemBlocks: [
          { text: system, cache: true },
          ...(codexCtx ? [{ text: `Reference codex:\n${codexCtx}`, cache: true }] : [])
        ],
        user
      }, (chunk) => panel.appendMarkdown(chunk), token);
      panel.done();
    } catch (e: any) {
      panel.error(e?.message ?? String(e));
    }
  });
}

async function runContinue() {
  const ed = vscode.window.activeTextEditor;
  if (!ed) return;
  const doc = ed.document;
  const cursor = ed.selection.active;
  const preceding = doc.getText(new vscode.Range(new vscode.Position(0, 0), cursor));
  if (!preceding.trim()) {
    vscode.window.showWarningMessage('Inkwell: no preceding prose to continue from.');
    return;
  }
  // Take last ~1500 words of preceding context to keep prompt size sensible
  const words = preceding.split(/\s+/);
  const tail = words.slice(-1500).join(' ');

  const fileName = path.basename(doc.fileName);
  const voiceNote = vscode.workspace.getConfiguration('inkwell').get<string>('editorial.voiceNote', '');
  const codexCtx = await buildCodexContext(tail);
  const user = userPromptWithContext(tail, fileName, codexCtx, voiceNote);

  const panel = showEditorialPanel('Continue', fileName);
  panel.appendMarkdown('_Generating continuation — paste into your document if it fits._\n\n```\n');

  await vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification,
    title: 'Inkwell: continuing…',
    cancellable: true
  }, async (_p, token) => {
    try {
      await runAIStream({
        systemBlocks: [
          { text: SYSTEM_CONTINUE, cache: true },
          ...(codexCtx ? [{ text: `Reference codex:\n${codexCtx}`, cache: true }] : [])
        ],
        user
      }, (chunk) => panel.appendMarkdown(chunk), token);
      panel.appendMarkdown('\n```\n');
      panel.done();
    } catch (e: any) {
      panel.error(e?.message ?? String(e));
    }
  });
}
