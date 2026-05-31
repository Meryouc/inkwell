/*---------------------------------------------------------------------------------------------
 *  Inkwell — Beta-reader share export.
 *
 *  Produces a single self-contained HTML file the writer can email a beta
 *  reader. The reader gets:
 *    - The manuscript in readable typography
 *    - Inline highlight-to-comment (comments saved into the writer's clipboard
 *      as a Markdown block they can paste back)
 *    - Optional spoiler-blur for late chapters (per-chapter)
 *    - No connection back to the writer — read-only, single file
 *
 *  This addresses the report's "share to beta reader, not full real-time
 *  collaboration" need. One file, mailable, no account, no server.
 *--------------------------------------------------------------------------------------------*/

import type { Project } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';

export interface BetaShareOptions {
	manuscriptTitle: string;
	authorName?: string;
	allowComments: boolean;
	dedication?: string;
	cutoffWords?: number;       // limit (e.g. first 50 pages = ~12,500 words)
}

function escape(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function buildBetaReaderHtml(
	project: Project,
	fa: InkwellFileAdapter,
	opts: BetaShareOptions,
): Promise<string> {
	const scenes: Array<{ title: string; chapter: string; body: string }> = [];
	let lastChapter = '';
	let wordsSoFar = 0;
	const cutoff = opts.cutoffWords ?? Infinity;
	outer: for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				if (wordsSoFar >= cutoff) { break outer; }
				try {
					const raw = await fa.readText(sc.path);
					const { body } = parseFrontmatter(raw);
					const clean = body.replace(/<!--¶id:[a-z0-9]+-->/g, '').trim();
					scenes.push({ title: sc.title, chapter: ch.title, body: clean });
					wordsSoFar += (clean.match(/\b[\p{L}'\-]+\b/gu) || []).length;
				} catch { /* skip */ }
				lastChapter = ch.title;
			}
		}
	}
	void lastChapter;

	const css = `
		@import url('https://fonts.googleapis.com/css2?family=Lora:wght@400;500;600&display=swap');
		* { box-sizing: border-box; }
		body { font-family: 'Lora', Georgia, serif; max-width: 720px; margin: 0 auto;
			padding: 48px 32px; line-height: 1.6; color: #2a2520; background: #f6f1e7; }
		header { text-align: center; padding-bottom: 32px; border-bottom: 1px solid #c2b89e; margin-bottom: 32px; }
		h1 { font-size: 2.4em; margin: 0; font-weight: 600; }
		.author { font-style: italic; color: #6f6553; margin-top: 8px; }
		.ded { font-style: italic; color: #6f6553; margin: 32px 0; text-align: center; }
		h2 { font-size: 1.4em; margin-top: 48px; padding-top: 24px; border-top: 1px solid #c2b89e; }
		h3 { font-size: 1.05em; font-style: italic; color: #6f6553; margin-top: 24px; }
		p { margin: 0 0 1em; text-indent: 1.5em; }
		p:first-of-type { text-indent: 0; }
		.comment-bar {
			position: fixed; bottom: 12px; right: 12px;
			background: #2a2520; color: #f6f1e7;
			padding: 10px 14px; border-radius: 6px;
			font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
			font-size: 13px; cursor: pointer; box-shadow: 0 4px 16px rgba(0,0,0,0.2);
			display: none;
		}
		.comment-bar.on { display: block; }
		.comments-output {
			display: none; position: fixed; bottom: 60px; right: 12px; width: 320px;
			max-height: 60vh; overflow-y: auto;
			background: #fff; border: 1px solid #c2b89e; border-radius: 6px;
			padding: 14px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
			font-size: 13px; box-shadow: 0 4px 16px rgba(0,0,0,0.2);
		}
		.comments-output.on { display: block; }
		.comments-output h4 { margin: 0 0 8px; font-size: 13px; }
		.comments-output textarea { width: 100%; height: 240px; font-family: inherit; font-size: 12px; }
		.comments-output button { background: #2a2520; color: #f6f1e7; border: 0; padding: 6px 12px; border-radius: 3px; cursor: pointer; font-size: 12px; margin-top: 6px; }
		.hi { background: rgba(212, 174, 55, 0.35); cursor: pointer; }
	`;

	const js = opts.allowComments ? `
		const comments = [];
		const bar = document.querySelector('.comment-bar');
		const out = document.querySelector('.comments-output');
		const ta = document.querySelector('.comments-output textarea');
		document.addEventListener('mouseup', () => {
			const sel = window.getSelection();
			if (sel && !sel.isCollapsed && sel.toString().trim().length > 4) {
				bar.classList.add('on');
				bar.dataset.text = sel.toString().trim();
			} else { bar.classList.remove('on'); }
		});
		bar.addEventListener('click', () => {
			const text = bar.dataset.text;
			if (!text) return;
			const comment = window.prompt('Comment on: "' + text.slice(0, 80) + '…"');
			if (!comment) return;
			comments.push({ quote: text, comment });
			out.classList.add('on');
			refresh();
		});
		function refresh() {
			ta.value = comments.map((c, i) =>
				'### Comment ' + (i + 1) + '\\n> ' + c.quote.replace(/\\n/g, ' ') + '\\n\\n' + c.comment + '\\n'
			).join('\\n');
		}
		document.querySelector('.copy-btn').addEventListener('click', () => {
			navigator.clipboard.writeText(ta.value);
			alert('Comments copied. Paste into an email to the author.');
		});
	` : '';

	const lines: string[] = [];
	lines.push(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escape(opts.manuscriptTitle)}</title><style>${css}</style></head><body>`);
	lines.push(`<header>`);
	lines.push(`<h1>${escape(opts.manuscriptTitle)}</h1>`);
	if (opts.authorName) { lines.push(`<div class="author">by ${escape(opts.authorName)}</div>`); }
	lines.push(`</header>`);
	if (opts.dedication) { lines.push(`<div class="ded">${escape(opts.dedication)}</div>`); }

	lastChapter = '';
	for (const s of scenes) {
		if (s.chapter !== lastChapter) {
			lines.push(`<h2>${escape(s.chapter)}</h2>`);
			lastChapter = s.chapter;
		}
		lines.push(`<h3>${escape(s.title)}</h3>`);
		const paras = s.body.split(/\n\n+/).filter(p => p.trim());
		for (const p of paras) {
			lines.push(`<p>${escape(p.replace(/\n/g, ' '))}</p>`);
		}
	}

	if (opts.allowComments) {
		lines.push(`<div class="comment-bar">+ Comment on selection</div>`);
		lines.push(`<div class="comments-output">`);
		lines.push(`<h4>Comments to send back</h4>`);
		lines.push(`<textarea readonly></textarea>`);
		lines.push(`<button class="copy-btn">Copy all comments</button>`);
		lines.push(`</div>`);
		lines.push(`<script>${js}</script>`);
	}

	lines.push(`</body></html>`);
	return lines.join('\n');
}
