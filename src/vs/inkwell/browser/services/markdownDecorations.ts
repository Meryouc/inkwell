/*---------------------------------------------------------------------------------------------
 *  Inkwell — Monaco inline-decoration markdown renderer.
 *
 *  Scans the model line-by-line for the basic markdown patterns we care about
 *  in prose:
 *    **bold**        __bold__
 *    *italic*        _italic_
 *    `code`
 *    # / ## / ### headings (line-level)
 *
 *  Returns a list of IModelDeltaDecoration. The decorations apply CSS classes
 *  defined in inkwell.css (.md-bold, .md-italic, .md-code, .md-delim,
 *  .md-h1/2/3). Delimiters get a dim color so the marked-up text reads as the
 *  rendered form, while keeping Monaco's line-height calculations intact
 *  (we never change font-size per character — that breaks Monaco's layout).
 *
 *  The decoration set is recomputed on every model-content change, debounced
 *  by the caller (WriteViewMonaco).
 *--------------------------------------------------------------------------------------------*/

import type * as monacoNs from 'monaco-editor/esm/vs/editor/editor.api.js';

type Mo = typeof monacoNs;
type ITextModel = monacoNs.editor.ITextModel;
type IModelDeltaDecoration = monacoNs.editor.IModelDeltaDecoration;

interface PatternMatch {
	startLine: number;
	startCol: number;     // 1-based, Monaco convention
	endLine: number;
	endCol: number;
	className: string;
}

/**
 * Compute inline decorations for one model. Cheap enough to run on every
 * change for prose-sized scenes; if it becomes a hotspot, the caller can
 * debounce more aggressively or split into a worker.
 */
export function computeMarkdownDecorations(m: Mo, model: ITextModel): IModelDeltaDecoration[] {
	const out: IModelDeltaDecoration[] = [];
	const lineCount = model.getLineCount();

	for (let line = 1; line <= lineCount; line++) {
		const text = model.getLineContent(line);

		// Headings — full-line treatment. The leading `#`s get the delimiter
		// class; the rest of the line gets the heading class.
		const headingMatch = /^(#{1,6})\s+(.+?)\s*$/.exec(text);
		if (headingMatch) {
			const level = Math.min(3, headingMatch[1].length);
			const hashEnd = headingMatch[1].length + 1; // includes the following space char
			out.push(deco(m, line, 1, line, hashEnd + 1, 'md-delim'));
			out.push(deco(m, line, hashEnd + 1, line, text.length + 1, `md-h${level}`));
			continue;
		}

		// Inline scans on the rest of the body lines.
		findInline(m, line, text, /(\*\*|__)([^*_\n]+?)\1/g, 'md-bold', 'md-delim', out);
		findInline(m, line, text, /(?<![*_])(\*|_)([^*_\n]+?)\1(?![*_])/g, 'md-italic', 'md-delim', out);
		findInline(m, line, text, /(`)([^`\n]+?)\1/g, 'md-code', 'md-delim', out);
	}

	return out;
}

function findInline(
	m: Mo, line: number, text: string,
	pattern: RegExp, contentClass: string, delimClass: string,
	out: IModelDeltaDecoration[],
): void {
	let match: RegExpExecArray | null;
	while ((match = pattern.exec(text)) !== null) {
		const startCol = match.index + 1;
		const delimLen = match[1].length;
		const contentLen = match[2].length;
		// Left delimiter
		out.push(deco(m, line, startCol, line, startCol + delimLen, delimClass));
		// Content
		out.push(deco(m, line, startCol + delimLen, line, startCol + delimLen + contentLen, contentClass));
		// Right delimiter
		out.push(deco(m, line, startCol + delimLen + contentLen, line, startCol + delimLen + contentLen + delimLen, delimClass));
		// Defensive: prevent infinite loop on zero-length matches (shouldn't
		// happen but cheap guard).
		if (match.index === pattern.lastIndex) { pattern.lastIndex++; }
	}
}

function deco(
	m: Mo, startLine: number, startCol: number, endLine: number, endCol: number, className: string,
): IModelDeltaDecoration {
	return {
		range: new m.Range(startLine, startCol, endLine, endCol),
		options: {
			inlineClassName: className,
			stickiness: m.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
		},
	};
}

// Unused export retained for clarity — callers can compute without using it.
export type { PatternMatch };
