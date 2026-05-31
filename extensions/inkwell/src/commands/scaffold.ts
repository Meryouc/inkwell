import * as vscode from 'vscode';
import * as path from 'path';

const FILES: Array<{ p: string; body: string }> = [
  { p: 'manuscript/01-act-one/01-opening.md', body: '# Opening scene\n\nStart writing here.\n' },
  { p: 'manuscript/02-act-two/.gitkeep', body: '' },
  { p: 'manuscript/03-act-three/.gitkeep', body: '' },
  { p: 'codex/characters/protagonist.md', body: '---\nname: Protagonist\naliases: []\n---\n\n# Protagonist\n\n**Role:** \n\n**Wants:** \n\n**Needs:** \n\n**Wound:** \n\n**Voice:** \n' },
  { p: 'codex/characters/antagonist.md', body: '---\nname: Antagonist\naliases: []\n---\n\n# Antagonist\n\n**Role:** \n\n**Wants:** \n\n**Why they oppose the protagonist:** \n' },
  { p: 'codex/places/.gitkeep', body: '' },
  { p: 'codex/lore/.gitkeep', body: '' },
  { p: 'outline/synopsis.md', body: '# Synopsis\n\nA one-paragraph pitch.\n' },
  { p: 'outline/beats.md', body: '# Beats (Save the Cat / Story Grid)\n\n## Act 1\n- Opening image\n- Theme stated\n- Setup\n- Catalyst\n- Debate\n- Break into Act 2\n\n## Act 2\n- B story\n- Fun and games\n- Midpoint\n- Bad guys close in\n- All is lost\n- Dark night of the soul\n- Break into Act 3\n\n## Act 3\n- Finale\n- Final image\n' },
  { p: 'notes/research.md', body: '# Research\n\nLinks, references, sources.\n' }
];

export function registerScaffoldCommand(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.commands.registerCommand('inkwell.scaffold.project', async () => {
      const root = vscode.workspace.workspaceFolders?.[0];
      if (!root) { vscode.window.showErrorMessage('Inkwell: open a folder first.'); return; }

      const confirm = await vscode.window.showInformationMessage(
        `Scaffold a writing project in ${root.uri.fsPath}? Existing files will not be overwritten.`,
        { modal: true },
        'Scaffold'
      );
      if (confirm !== 'Scaffold') return;

      for (const f of FILES) {
        const uri = vscode.Uri.file(path.join(root.uri.fsPath, f.p));
        try {
          await vscode.workspace.fs.stat(uri);
          // exists, skip
        } catch {
          await vscode.workspace.fs.writeFile(uri, Buffer.from(f.body, 'utf8'));
        }
      }
      vscode.commands.executeCommand('inkwell.refresh');
      vscode.window.showInformationMessage('Inkwell: project scaffolded.');
    })
  );
}
