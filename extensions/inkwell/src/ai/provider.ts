import * as vscode from 'vscode';
import Anthropic from '@anthropic-ai/sdk';

export interface AIRequest {
  systemBlocks: Array<{ text: string; cache?: boolean }>;
  user: string;
  maxTokens?: number;
}

let client: Anthropic | null = null;
let cachedKey: string | null = null;

function getClient(): Anthropic | null {
  const cfg = vscode.workspace.getConfiguration('inkwell');
  const key = cfg.get<string>('anthropic.apiKey', '').trim();
  if (!key) return null;
  if (key !== cachedKey) {
    client = new Anthropic({ apiKey: key });
    cachedKey = key;
  }
  return client;
}

export function getModel(): string {
  return vscode.workspace.getConfiguration('inkwell').get<string>('anthropic.model', 'claude-sonnet-4-6');
}

export function getMaxTokens(): number {
  return vscode.workspace.getConfiguration('inkwell').get<number>('anthropic.maxTokens', 4096);
}

export async function runAI(req: AIRequest, token?: vscode.CancellationToken): Promise<string> {
  const c = getClient();
  if (!c) {
    const choice = await vscode.window.showErrorMessage(
      'Inkwell: Anthropic API key not configured.',
      'Open settings'
    );
    if (choice === 'Open settings') {
      vscode.commands.executeCommand('workbench.action.openSettings', 'inkwell.anthropic.apiKey');
    }
    throw new Error('No API key configured');
  }

  const system = req.systemBlocks.map(b => ({
    type: 'text' as const,
    text: b.text,
    ...(b.cache ? { cache_control: { type: 'ephemeral' as const } } : {})
  }));

  const abort = new AbortController();
  if (token) token.onCancellationRequested(() => abort.abort());

  const resp = await c.messages.create({
    model: getModel(),
    max_tokens: req.maxTokens ?? getMaxTokens(),
    system,
    messages: [{ role: 'user', content: req.user }]
  }, { signal: abort.signal });

  const out: string[] = [];
  for (const block of resp.content) {
    if (block.type === 'text') out.push(block.text);
  }
  return out.join('\n');
}

export async function runAIStream(
  req: AIRequest,
  onDelta: (text: string) => void,
  token?: vscode.CancellationToken
): Promise<string> {
  const c = getClient();
  if (!c) {
    const choice = await vscode.window.showErrorMessage(
      'Inkwell: Anthropic API key not configured.',
      'Open settings'
    );
    if (choice === 'Open settings') {
      vscode.commands.executeCommand('workbench.action.openSettings', 'inkwell.anthropic.apiKey');
    }
    throw new Error('No API key configured');
  }

  const system = req.systemBlocks.map(b => ({
    type: 'text' as const,
    text: b.text,
    ...(b.cache ? { cache_control: { type: 'ephemeral' as const } } : {})
  }));

  const abort = new AbortController();
  if (token) token.onCancellationRequested(() => abort.abort());

  const stream = c.messages.stream({
    model: getModel(),
    max_tokens: req.maxTokens ?? getMaxTokens(),
    system,
    messages: [{ role: 'user', content: req.user }]
  }, { signal: abort.signal });

  let full = '';
  stream.on('text', (chunk: string) => {
    full += chunk;
    onDelta(chunk);
  });
  await stream.finalMessage();
  return full;
}
