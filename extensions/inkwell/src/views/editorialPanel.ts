import * as vscode from 'vscode';

interface PanelHandle {
  appendMarkdown(text: string): void;
  done(): void;
  error(msg: string): void;
}

export function showEditorialPanel(title: string, fileName: string): PanelHandle {
  const panel = vscode.window.createWebviewPanel(
    'inkwell.editorial',
    `Inkwell — ${title}`,
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
    { enableScripts: true, retainContextWhenHidden: true }
  );

  let buffer = '';
  let raf: NodeJS.Timeout | null = null;

  const flush = () => {
    panel.webview.postMessage({ type: 'append', text: buffer });
    buffer = '';
    raf = null;
  };

  panel.webview.html = htmlShell(title, fileName);

  return {
    appendMarkdown(text: string) {
      buffer += text;
      if (!raf) raf = setTimeout(flush, 50);
    },
    done() {
      if (buffer) flush();
      panel.webview.postMessage({ type: 'done' });
    },
    error(msg: string) {
      panel.webview.postMessage({ type: 'error', text: msg });
    }
  };
}

function htmlShell(title: string, fileName: string): string {
  const nonce = Math.random().toString(36).slice(2);
  return `<!doctype html>
<html><head><meta charset="utf-8">
<style>
  body {
    font-family: var(--vscode-editor-font-family), Georgia, serif;
    font-size: 14px;
    line-height: 1.6;
    padding: 1.2em 1.6em;
    color: var(--vscode-foreground);
    background: var(--vscode-editor-background);
    max-width: 78ch;
  }
  h1 { font-size: 1.2em; border-bottom: 1px solid var(--vscode-panel-border); padding-bottom: 0.4em; }
  h2 { font-size: 1.05em; margin-top: 1.6em; color: var(--vscode-textLink-foreground); }
  blockquote {
    border-left: 3px solid var(--vscode-textBlockQuote-border);
    margin: 0.6em 0;
    padding: 0.2em 0.9em;
    color: var(--vscode-textBlockQuote-foreground);
    background: var(--vscode-textBlockQuote-background);
    font-style: italic;
  }
  code, pre {
    font-family: var(--vscode-editor-font-family);
    background: var(--vscode-textBlockQuote-background);
    padding: 0 0.3em;
    border-radius: 3px;
  }
  pre { padding: 0.6em 0.8em; white-space: pre-wrap; }
  .meta { color: var(--vscode-descriptionForeground); font-size: 0.85em; margin-bottom: 1em; }
  .status { color: var(--vscode-descriptionForeground); font-size: 0.85em; margin-top: 1.2em; font-style: italic; }
  .err { color: var(--vscode-errorForeground); }
</style></head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">on ${escapeHtml(fileName)}</div>
  <div id="content"></div>
  <div id="status" class="status">Thinking…</div>
  <script nonce="${nonce}">
    const content = document.getElementById('content');
    const status = document.getElementById('status');
    let raw = '';
    function render() {
      content.innerHTML = mdToHtml(raw);
    }
    function mdToHtml(md) {
      // Minimal markdown rendering — keep it safe-ish.
      let s = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      s = s.replace(/^### (.*)$/gm, '<h3>$1</h3>')
           .replace(/^## (.*)$/gm, '<h2>$1</h2>')
           .replace(/^# (.*)$/gm, '<h1>$1</h1>');
      s = s.replace(/^> (.*)$/gm, '<blockquote>$1</blockquote>');
      s = s.replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>');
      s = s.replace(/\\*([^*]+)\\*/g, '<em>$1</em>');
      s = s.replace(/\`([^\`]+)\`/g, '<code>$1</code>');
      s = s.replace(/^- (.*)$/gm, '<li>$1</li>');
      s = s.replace(/(<li>.*<\\/li>\\s*)+/gs, m => '<ul>' + m + '</ul>');
      s = s.replace(/\\n{2,}/g, '</p><p>').replace(/^/, '<p>') + '</p>';
      s = s.replace(/<p>(\\s*<(h1|h2|h3|ul|blockquote|pre)>)/g, '$1');
      return s;
    }
    window.addEventListener('message', (e) => {
      const m = e.data;
      if (m.type === 'append') { raw += m.text; render(); window.scrollTo(0, document.body.scrollHeight); }
      else if (m.type === 'done') { status.textContent = 'Complete.'; }
      else if (m.type === 'error') { status.textContent = 'Error: ' + m.text; status.classList.add('err'); }
    });
  </script>
</body></html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
