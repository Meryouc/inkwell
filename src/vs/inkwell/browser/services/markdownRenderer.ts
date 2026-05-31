/*---------------------------------------------------------------------------------------------
 *  Inkwell — markdown rendering for AI output.
 *
 *  Used by the chat thread and the AI-review-pass panel. Built on markdown-it
 *  with raw-HTML disabled so model output can't inject scripts. The output
 *  is plain HTML safe to drop into `dangerouslySetInnerHTML`.
 *
 *  Markdown-it is already a transitive dep of the workbench so this is free.
 *--------------------------------------------------------------------------------------------*/

import MarkdownIt from 'markdown-it';

const md = new MarkdownIt({
	html: false,          // refuse raw HTML in input — XSS guard
	linkify: true,        // auto-link bare URLs
	breaks: false,        // standard markdown line-break rules
	typographer: true,    // smart quotes, dashes
});

// Open links in a new tab. Renderer override per markdown-it docs.
const defaultLinkOpen = md.renderer.rules.link_open || function (tokens: any[], idx: number, options: unknown, _env: unknown, self: { renderToken(tokens: any[], idx: number, options: unknown): string }) {
	return self.renderToken(tokens, idx, options);
};
md.renderer.rules.link_open = function (tokens: any[], idx: number, options: unknown, env: unknown, self: { renderToken(tokens: any[], idx: number, options: unknown): string }) {
	const t = tokens[idx];
	const aIndex = t.attrIndex('target');
	if (aIndex < 0) {
		t.attrPush(['target', '_blank']);
	} else {
		(t.attrs as Array<[string, string]>)[aIndex][1] = '_blank';
	}
	t.attrPush(['rel', 'noopener noreferrer']);
	return defaultLinkOpen(tokens, idx, options, env, self);
};

export function renderMarkdown(text: string): string {
	if (!text) { return ''; }
	return md.render(text);
}

export function renderMarkdownInline(text: string): string {
	if (!text) { return ''; }
	return md.renderInline(text);
}
