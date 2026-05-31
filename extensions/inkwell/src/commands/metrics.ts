import * as vscode from 'vscode';
import * as path from 'path';
import { computeMetrics } from '../analysis/metrics';

export function registerMetricsCommand(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.commands.registerCommand('inkwell.metrics.current', async () => {
      const ed = vscode.window.activeTextEditor;
      if (!ed) { vscode.window.showWarningMessage('Inkwell: no active editor.'); return; }
      const text = ed.document.getText();
      const m = computeMetrics(text);
      showMetricsPanel(path.basename(ed.document.fileName), m);
    })
  );
}

function showMetricsPanel(fileName: string, m: ReturnType<typeof computeMetrics>) {
  const panel = vscode.window.createWebviewPanel(
    'inkwell.metrics',
    `Inkwell — Metrics: ${fileName}`,
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
    {}
  );
  panel.webview.html = renderMetrics(fileName, m);
}

function renderMetrics(fileName: string, m: ReturnType<typeof computeMetrics>): string {
  const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

  // Health hints
  const hints: string[] = [];
  if (m.dialogueRatio < 0.10) hints.push('Dialogue is sparse (under 10%). Heavy narration can slow pacing.');
  if (m.dialogueRatio > 0.55) hints.push('Dialogue-heavy (over 55%). Watch out for talking heads without grounding action.');
  if (m.avgSentenceLength > 25) hints.push('Average sentence is long. Vary rhythm with short sentences for impact.');
  if (m.avgSentenceLength < 10) hints.push('Average sentence is short. Consider varying with a longer, breathing sentence.');
  if (m.sentenceLengthStdDev < 5 && m.sentences > 20) hints.push('Sentence-length variance is low — prose may feel monotone.');
  if (m.adverbCount / Math.max(1, m.words) > 0.04) hints.push(`Adverb density is high (${m.adverbCount} -ly words). Reach for stronger verbs.`);
  if (m.passiveHints > m.sentences * 0.15) hints.push('Possible passive-voice density. Consider active phrasing where it fits.');
  if (m.fillerWordCount / Math.max(1, m.words) > 0.012) hints.push(`Filler-word density is high (${m.fillerWordCount}). Try cutting "just", "really", "very", "started to", etc.`);

  return `<!doctype html><html><head><meta charset="utf-8">
<style>
  body { font-family: var(--vscode-font-family); padding: 1.4em 1.8em; color: var(--vscode-foreground); background: var(--vscode-editor-background); max-width: 60ch; }
  h1 { font-size: 1.2em; border-bottom: 1px solid var(--vscode-panel-border); padding-bottom: 0.3em; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.4em 1.2em; margin: 1em 0; }
  .k { color: var(--vscode-descriptionForeground); }
  .v { text-align: right; font-variant-numeric: tabular-nums; }
  h2 { font-size: 1em; margin-top: 1.6em; color: var(--vscode-textLink-foreground); }
  ul { padding-left: 1.2em; }
  li { margin: 0.3em 0; }
</style></head><body>
<h1>Metrics — ${escapeHtml(fileName)}</h1>

<h2>Volume</h2>
<div class="grid">
  <div class="k">Words</div><div class="v">${fmt(m.words)}</div>
  <div class="k">Sentences</div><div class="v">${fmt(m.sentences)}</div>
  <div class="k">Paragraphs</div><div class="v">${fmt(m.paragraphs)}</div>
  <div class="k">Reading time</div><div class="v">${fmt(m.readingTimeMinutes)} min</div>
</div>

<h2>Rhythm</h2>
<div class="grid">
  <div class="k">Avg sentence length</div><div class="v">${fmt(m.avgSentenceLength)} w</div>
  <div class="k">Sentence length stddev</div><div class="v">${fmt(m.sentenceLengthStdDev)}</div>
  <div class="k">Longest sentence</div><div class="v">${fmt(m.longestSentence)} w</div>
  <div class="k">Shortest sentence</div><div class="v">${fmt(m.shortestSentence)} w</div>
</div>

<h2>Texture</h2>
<div class="grid">
  <div class="k">Dialogue ratio</div><div class="v">${pct(m.dialogueRatio)}</div>
  <div class="k">Dialogue words</div><div class="v">${fmt(m.dialogueWords)}</div>
  <div class="k">Adverbs (-ly)</div><div class="v">${fmt(m.adverbCount)}</div>
  <div class="k">Passive hints</div><div class="v">${fmt(m.passiveHints)}</div>
  <div class="k">Filler words</div><div class="v">${fmt(m.fillerWordCount)}</div>
</div>

${hints.length ? `<h2>Hints</h2><ul>${hints.map(h => `<li>${escapeHtml(h)}</li>`).join('')}</ul>` : ''}

</body></html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
