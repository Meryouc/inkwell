/*---------------------------------------------------------------------------------------------
 *  Inkwell — export service (M17).
 *
 *  Pure-JS exporters. Formats:
 *    txt   — plain text, scenes separated by blank line
 *    md    — concatenated markdown with chapter / scene headings
 *    html  — single-page HTML (Inkwell-styled), readable in any browser
 *    rtf   — RTF-1, opens in Microsoft Word and Pages (substitutes DOCX without zip)
 *    pdf   — via main process: webContents.printToPDF(html)
 *
 *  Title page / TOC / dedication included for html, rtf, pdf.
 *--------------------------------------------------------------------------------------------*/

import type { Project } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';
import { getInkwellBridge } from './inkwellBridge.js';
import { MiniZip, bytesToBase64 } from './miniZip.js';

export type ExportFormat = 'txt' | 'md' | 'html' | 'rtf' | 'pdf' | 'epub' | 'agent-package';
export type ContestPreset = 'shunemmclintock' | 'sfwa' | 'none';

export type PrintStyle = 'standard' | 'classic-novel' | 'literary' | 'mass-market';
export type TrimSize = '5x8' | '5.5x8.5' | '6x9' | 'a5';
export type ChapterStyle = 'plain' | 'drop-cap' | 'ornament' | 'flourish';

export interface FrontMatter {
	dedication?: string;
	epigraph?: string;
	copyrightLine?: string;
	alsoBy?: string;             // newline-separated list
}

export interface BackMatter {
	aboutAuthor?: string;
	acknowledgments?: string;
	mailingListUrl?: string;
}

export interface ExportOptions {
	format: ExportFormat;
	includeFrontMatter: boolean;
	manuscriptFormat: boolean;   // 12pt Times double-spaced 1" margins
	contestPreset?: ContestPreset;
	firstNPages?: number;        // for agent-package: 50 pages = ~12,500 words
	query?: string;              // for agent-package
	synopsis?: string;           // for agent-package
	authorHeader?: string[];     // for Shunn-modern; six lines top-left of title page
	// Print-formatting options (Vellum-lite)
	printStyle?: PrintStyle;
	trimSize?: TrimSize;
	chapterStyle?: ChapterStyle;
	frontMatter?: FrontMatter;
	backMatter?: BackMatter;
}

const ORNAMENTS: Record<PrintStyle, string> = {
	standard: '* * *',
	'classic-novel': '⁂',
	literary: '※',
	'mass-market': '◆ ◆ ◆',
};

function trimToCss(t?: TrimSize): { width: string; height: string; margin: string } {
	switch (t) {
		case '5x8': return { width: '5in', height: '8in', margin: '0.75in 0.6in' };
		case '5.5x8.5': return { width: '5.5in', height: '8.5in', margin: '0.75in 0.6in' };
		case '6x9': return { width: '6in', height: '9in', margin: '0.875in 0.625in' };
		case 'a5': return { width: '148mm', height: '210mm', margin: '20mm 18mm' };
		default: return { width: '6in', height: '9in', margin: '0.875in 0.625in' };
	}
}

async function readSceneBodies(
	project: Project, fa: InkwellFileAdapter,
): Promise<Array<{ act: string; chapter: string; title: string; body: string }>> {
	const out: Array<{ act: string; chapter: string; title: string; body: string }> = [];
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				try {
					const raw = await fa.readText(sc.path);
					const { body } = parseFrontmatter(raw);
					out.push({
						act: act.title, chapter: ch.title, title: sc.title,
						body: body.replace(/<!--¶id:[a-z0-9]+-->/g, '').trim(),
					});
				} catch { /* skip */ }
			}
		}
	}
	return out;
}

export async function exportProject(
	project: Project,
	fa: InkwellFileAdapter,
	outPath: string,
	opts: ExportOptions,
): Promise<void> {
	const scenes = await readSceneBodies(project, fa);
	switch (opts.format) {
		case 'txt': return exportTxt(project, scenes, fa, outPath);
		case 'md': return exportMd(project, scenes, fa, outPath);
		case 'html': return exportHtml(project, scenes, fa, outPath, opts);
		case 'rtf': return exportRtf(project, scenes, fa, outPath, opts);
		case 'pdf': return exportPdf(project, scenes, outPath, opts);
		case 'epub': return exportEpub(project, scenes, fa, outPath);
		case 'agent-package': return exportAgentPackage(project, scenes, fa, outPath, opts);
	}
}

async function exportTxt(
	project: Project,
	scenes: Array<{ act: string; chapter: string; title: string; body: string }>,
	fa: InkwellFileAdapter,
	outPath: string,
) {
	const lines: string[] = [];
	lines.push(project.title);
	if (project.subtitle) { lines.push(project.subtitle); }
	lines.push('');
	let lastAct = '', lastCh = '';
	for (const s of scenes) {
		if (s.act !== lastAct) { lines.push('', '', s.act.toUpperCase(), ''); lastAct = s.act; lastCh = ''; }
		if (s.chapter !== lastCh) { lines.push('', s.chapter, '', '———', ''); lastCh = s.chapter; }
		lines.push('', s.title, '', s.body);
	}
	await fa.writeText(outPath, lines.join('\n'));
}

async function exportMd(
	project: Project,
	scenes: Array<{ act: string; chapter: string; title: string; body: string }>,
	fa: InkwellFileAdapter,
	outPath: string,
) {
	const lines: string[] = [];
	lines.push(`# ${project.title}`);
	if (project.subtitle) { lines.push(`*${project.subtitle}*`); }
	lines.push('');
	let lastAct = '', lastCh = '';
	for (const s of scenes) {
		if (s.act !== lastAct) { lines.push('', `# ${s.act}`); lastAct = s.act; lastCh = ''; }
		if (s.chapter !== lastCh) { lines.push('', `## ${s.chapter}`); lastCh = s.chapter; }
		lines.push('', `### ${s.title}`, '', s.body);
	}
	await fa.writeText(outPath, lines.join('\n'));
}

/**
 * Shunn modern manuscript format. Specification by William Shunn (shunn.net/format),
 * widely accepted across science-fiction, fantasy, and literary venues. Layout:
 *
 *   Title page:
 *     - Top-left, single-spaced: legal name, address, email, phone
 *     - Top-right: approximate word count (rounded to nearest 100)
 *     - About 1/3 down the page, centered: TITLE in caps, then "by Pen Name"
 *
 *   Body pages:
 *     - 12pt Times New Roman, double-spaced, 1" margins
 *     - Running header (top-right): "Last Name / SHORT TITLE / page #"
 *     - Chapter pages: page break, "Chapter N" centered ~1/3 down
 *     - Scene breaks: a centered "#" on its own line
 *     - First paragraph of each chapter not indented; all others 0.5" indent
 *
 * This is the format virtually every agent expects for full-novel submissions.
 */
function buildShunnHtml(
	project: Project,
	scenes: Array<{ act: string; chapter: string; title: string; body: string }>,
	opts: ExportOptions,
): string {
	const header = opts.authorHeader ?? [];
	const lastName = (header[0] || '').split(/\s+/).pop() || 'Author';
	const shortTitle = project.title.toUpperCase().slice(0, 28);

	// Approx word count, rounded to nearest 100. Shunn says "approximate," not exact.
	const totalWords = scenes.reduce((sum, s) => {
		const m = s.body.match(/\b[\p{L}'\-]+\b/gu);
		return sum + (m ? m.length : 0);
	}, 0);
	const approxWords = Math.round(totalWords / 100) * 100;

	const css = `
		@page { margin: 1in; @top-right { content: "${escape(lastName)} / ${escape(shortTitle)} / " counter(page); font-family: 'Times New Roman', serif; font-size: 12pt; } }
		body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; }
		.shunn-titlepage { page-break-after: always; position: relative; height: 9in; }
		.shunn-header { position: absolute; top: 0; left: 0; line-height: 1.2; white-space: pre; }
		.shunn-wordcount { position: absolute; top: 0; right: 0; }
		.shunn-titleblock { text-align: center; margin-top: 3.2in; }
		.shunn-title { text-transform: uppercase; letter-spacing: 0.06em; }
		.shunn-by { margin-top: 0.5in; }
		.shunn-chapter-start { page-break-before: always; text-align: center; margin-top: 2.8in; }
		.shunn-chapter-num { letter-spacing: 0.08em; }
		.shunn-chapter-name { margin-top: 0.3in; font-style: italic; }
		.shunn-scene-break { text-align: center; margin: 1em 0; }
		p { margin: 0; text-indent: 0.5in; }
		p.first { text-indent: 0; }
	`;

	const lines: string[] = [];
	lines.push(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escape(project.title)}</title><style>${css}</style></head><body>`);

	// Title page
	lines.push(`<div class="shunn-titlepage">`);
	lines.push(`<div class="shunn-header">${header.map(escape).join('<br>')}</div>`);
	lines.push(`<div class="shunn-wordcount">about ${approxWords.toLocaleString('en-US')} words</div>`);
	lines.push(`<div class="shunn-titleblock">`);
	lines.push(`<div class="shunn-title">${escape(project.title)}</div>`);
	lines.push(`<div class="shunn-by">by ${escape(header[0] || project.title)}</div>`);
	lines.push(`</div></div>`);

	// Body — chapter-paged, with scene breaks as "#"
	let lastCh = '';
	let chapterNum = 0;
	for (const s of scenes) {
		if (s.chapter !== lastCh) {
			chapterNum++;
			lines.push(`<div class="shunn-chapter-start">`);
			lines.push(`<div class="shunn-chapter-num">Chapter ${chapterNum}</div>`);
			if (s.chapter && !/^chapter\s*\d+$/i.test(s.chapter.trim())) {
				lines.push(`<div class="shunn-chapter-name">${escape(s.chapter)}</div>`);
			}
			lines.push(`</div>`);
			lastCh = s.chapter;
		} else {
			// Same chapter, different scene — scene break marker
			lines.push(`<p class="shunn-scene-break">#</p>`);
		}
		const paras = s.body.split(/\n\n+/).filter(p => p.trim());
		for (let i = 0; i < paras.length; i++) {
			lines.push(`<p${i === 0 ? ' class="first"' : ''}>${escape(paras[i].replace(/\n/g, ' '))}</p>`);
		}
	}

	lines.push(`</body></html>`);
	return lines.join('\n');
}

/**
 * Print-quality HTML — drop-caps, ornament scene breaks, configurable trim
 * size, front/back matter. The Vellum-lite path. Picks up when
 * `opts.printStyle` is set.
 */
function buildPrintHtml(
	project: Project,
	scenes: Array<{ act: string; chapter: string; title: string; body: string }>,
	opts: ExportOptions,
): string {
	const trim = trimToCss(opts.trimSize);
	const style = opts.printStyle ?? 'standard';
	const chapterStyle = opts.chapterStyle ?? 'drop-cap';
	const ornament = ORNAMENTS[style];

	const bodyFont = style === 'classic-novel' ? `'EB Garamond', Garamond, Georgia, serif`
		: style === 'literary' ? `'Crimson Pro', 'Iowan Old Style', Georgia, serif`
			: style === 'mass-market' ? `'Source Serif Pro', Cambria, Georgia, serif`
				: `'Iowan Old Style', 'Constantia', Georgia, serif`;

	const css = `
		@page { size: ${trim.width} ${trim.height}; margin: ${trim.margin}; }
		body { font-family: ${bodyFont}; font-size: 11.5pt; line-height: 1.55; color: #1a1410; background: #fff; }
		header.titlepage { text-align: center; margin-top: 35vh; page-break-after: always; }
		header.titlepage h1 { font-size: 2.5em; margin: 0; font-weight: normal; letter-spacing: 0.04em; }
		header.titlepage .sub { font-style: italic; margin-top: 0.4em; }
		header.titlepage .by { margin-top: 2em; font-size: 1.05em; }
		.front-matter, .back-matter { page-break-before: always; padding: 25vh 0 8vh; text-align: center; }
		.front-matter h2, .back-matter h2 { text-transform: uppercase; letter-spacing: 0.10em; font-weight: normal; font-size: 1.1em; }
		.front-matter p, .back-matter p { font-style: italic; font-size: 1em; }
		.also-by ul { list-style: none; padding: 0; }
		.also-by li { margin: 0.3em 0; }
		.chapter-start { page-break-before: always; padding-top: 25vh; text-align: center; }
		.chapter-num { font-size: 1.8em; letter-spacing: 0.10em; text-transform: uppercase; }
		.chapter-name { font-style: italic; margin-top: 0.5em; }
		.scene-break { text-align: center; margin: 1.6em 0; letter-spacing: 0.4em; color: #6f6553; }
		p { margin: 0; text-indent: 1.5em; orphans: 3; widows: 3; }
		p.first { text-indent: 0; }
		${chapterStyle === 'drop-cap' ? `
		p.first::first-letter {
			float: left;
			font-size: 3.4em;
			line-height: 0.85;
			padding: 0.10em 0.10em 0 0;
			font-weight: 500;
			font-family: 'EB Garamond', Georgia, serif;
		}
		` : ''}
		.flourish { text-align: center; font-size: 1.4em; color: #6f6553; margin: 0.6em 0; }
	`;

	const lines: string[] = [];
	lines.push(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escape(project.title)}</title><style>${css}</style></head><body>`);

	// Title page
	lines.push(`<header class="titlepage">`);
	lines.push(`<h1>${escape(project.title)}</h1>`);
	if (project.subtitle) { lines.push(`<div class="sub">${escape(project.subtitle)}</div>`); }
	if (opts.authorHeader?.[0]) { lines.push(`<div class="by">${escape(opts.authorHeader[0])}</div>`); }
	lines.push(`</header>`);

	// Front matter (copyright, dedication, epigraph, also-by)
	const fm = opts.frontMatter;
	if (fm) {
		if (fm.copyrightLine) {
			lines.push(`<div class="front-matter"><p style="font-size: 9pt; font-style: normal;">${escape(fm.copyrightLine)}</p></div>`);
		}
		if (fm.alsoBy) {
			lines.push(`<div class="front-matter"><h2>Also by ${escape(opts.authorHeader?.[0] ?? 'this author')}</h2><div class="also-by"><ul>`);
			for (const line of fm.alsoBy.split('\n').map(s => s.trim()).filter(Boolean)) {
				lines.push(`<li>${escape(line)}</li>`);
			}
			lines.push(`</ul></div></div>`);
		}
		if (fm.dedication) {
			lines.push(`<div class="front-matter"><p>${escape(fm.dedication)}</p></div>`);
		}
		if (fm.epigraph) {
			lines.push(`<div class="front-matter"><p>${escape(fm.epigraph)}</p></div>`);
		}
	}

	// Body
	let lastChapter = '';
	let chapterNum = 0;
	for (const s of scenes) {
		if (s.chapter !== lastChapter) {
			chapterNum++;
			lines.push(`<div class="chapter-start">`);
			if (chapterStyle === 'flourish') {
				lines.push(`<div class="flourish">${ornament}</div>`);
			}
			lines.push(`<div class="chapter-num">Chapter ${chapterNum}</div>`);
			if (s.chapter && !/^chapter\s*\d+$/i.test(s.chapter.trim())) {
				lines.push(`<div class="chapter-name">${escape(s.chapter)}</div>`);
			}
			lines.push(`</div>`);
			lastChapter = s.chapter;
		} else {
			if (chapterStyle === 'ornament' || chapterStyle === 'flourish') {
				lines.push(`<p class="scene-break">${ornament}</p>`);
			} else {
				lines.push(`<p class="scene-break">${ORNAMENTS.standard}</p>`);
			}
		}
		const paras = s.body.split(/\n\n+/).filter(p => p.trim());
		for (let i = 0; i < paras.length; i++) {
			lines.push(`<p${i === 0 ? ' class="first"' : ''}>${escape(paras[i].replace(/\n/g, ' '))}</p>`);
		}
	}

	// Back matter
	const bm = opts.backMatter;
	if (bm) {
		if (bm.acknowledgments) {
			lines.push(`<div class="back-matter"><h2>Acknowledgments</h2><p style="font-style: normal; text-align: left;">${escape(bm.acknowledgments).replace(/\n/g, '<br>')}</p></div>`);
		}
		if (bm.aboutAuthor) {
			lines.push(`<div class="back-matter"><h2>About the author</h2><p style="font-style: normal; text-align: left;">${escape(bm.aboutAuthor).replace(/\n/g, '<br>')}</p></div>`);
		}
		if (bm.mailingListUrl) {
			lines.push(`<div class="back-matter"><h2>Stay in touch</h2><p>${escape(bm.mailingListUrl)}</p></div>`);
		}
	}

	lines.push(`</body></html>`);
	return lines.join('\n');
}

function buildHtml(
	project: Project,
	scenes: Array<{ act: string; chapter: string; title: string; body: string }>,
	opts: ExportOptions,
): string {
	if (opts.contestPreset === 'shunemmclintock' || opts.contestPreset === 'sfwa') {
		return buildShunnHtml(project, scenes, opts);
	}
	if (opts.printStyle) {
		return buildPrintHtml(project, scenes, opts);
	}
	const ms = opts.manuscriptFormat;
	const bodyFont = ms ? `'Times New Roman', Times, serif` : `'Iowan Old Style', 'Constantia', Georgia, serif`;
	const fontSize = ms ? '12pt' : '11.5pt';
	const lineHeight = ms ? '2.0' : '1.55';
	const margin = ms ? '1in' : '1.25in';
	const css = `
		@page { margin: ${margin}; }
		body { font-family: ${bodyFont}; font-size: ${fontSize}; line-height: ${lineHeight}; color: #111; }
		h1 { font-size: 2em; text-align: center; margin: 3em 0 1.5em; page-break-before: always; font-weight: normal; letter-spacing: 0.08em; text-transform: uppercase; }
		h2 { font-size: 1.4em; text-align: center; margin: 2.5em 0 1.5em; page-break-before: always; font-weight: normal; }
		h3 { font-size: 1.05em; font-style: italic; text-align: center; margin: 2em 0 1em; font-weight: normal; }
		p { margin: 0; text-indent: 2em; }
		p.first { text-indent: 0; }
		.titlepage { text-align: center; margin-top: 35vh; page-break-after: always; }
		.titlepage h1 { font-size: 2.5em; text-transform: none; letter-spacing: 0; }
		.titlepage .sub { font-style: italic; }
		.toc { page-break-after: always; }
		.toc h1 { text-transform: none; }
		.toc ul { list-style: none; padding: 0; }
		.toc li { margin: 0.5em 0; }
	`;
	const lines: string[] = [];
	lines.push(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escape(project.title)}</title><style>${css}</style></head><body>`);
	lines.push(`<div class="titlepage"><h1>${escape(project.title)}</h1>${project.subtitle ? `<p class="sub">${escape(project.subtitle)}</p>` : ''}</div>`);
	lines.push(`<nav class="toc"><h1>Contents</h1><ul>`);
	const seenAct = new Set<string>();
	for (const s of scenes) {
		if (!seenAct.has(s.act)) {
			lines.push(`<li><strong>${escape(s.act)}</strong></li>`);
			seenAct.add(s.act);
		}
	}
	lines.push(`</ul></nav>`);
	let lastAct = '', lastCh = '';
	for (const s of scenes) {
		if (s.act !== lastAct) { lines.push(`<h1>${escape(s.act)}</h1>`); lastAct = s.act; lastCh = ''; }
		if (s.chapter !== lastCh) { lines.push(`<h2>${escape(s.chapter)}</h2>`); lastCh = s.chapter; }
		lines.push(`<h3>${escape(s.title)}</h3>`);
		const paras = s.body.split(/\n\n+/).filter(p => p.trim());
		for (let i = 0; i < paras.length; i++) {
			lines.push(`<p${i === 0 ? ' class="first"' : ''}>${escape(paras[i].replace(/\n/g, ' '))}</p>`);
		}
	}
	lines.push(`</body></html>`);
	return lines.join('\n');
}

async function exportHtml(
	project: Project,
	scenes: Array<{ act: string; chapter: string; title: string; body: string }>,
	fa: InkwellFileAdapter,
	outPath: string,
	opts: ExportOptions,
) {
	const html = buildHtml(project, scenes, opts);
	await fa.writeText(outPath, html);
}

async function exportPdf(
	project: Project,
	scenes: Array<{ act: string; chapter: string; title: string; body: string }>,
	outPath: string,
	opts: ExportOptions,
) {
	const html = buildHtml(project, scenes, opts);
	const res = await getInkwellBridge().printToPDF(html, outPath);
	if (!res.ok) { throw new Error(res.error || 'PDF export failed'); }
}

// ─── RTF ──────────────────────────────────────────────────────────

function rtfEscape(s: string): string {
	return s.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}').replace(/[-￿]/g,
		c => `\\u${c.charCodeAt(0)}?`);
}

function isShunnPreset(opts: ExportOptions): boolean {
	return opts.contestPreset === 'shunemmclintock' || opts.contestPreset === 'sfwa';
}

function totalWords(scenes: Array<{ body: string }>): number {
	return scenes.reduce((sum, scene) => sum + (scene.body.match(/\b[\p{L}'\-]+\b/gu) || []).length, 0);
}

async function exportShunnRtf(
	project: Project,
	scenes: Array<{ act: string; chapter: string; title: string; body: string }>,
	fa: InkwellFileAdapter,
	outPath: string,
	opts: ExportOptions,
) {
	const header = opts.authorHeader ?? [];
	const authorName = header[0] || 'Author';
	const lastName = authorName.split(/\s+/).pop() || 'Author';
	const shortTitle = project.title.toUpperCase().slice(0, 28);
	const approximateWords = Math.round(totalWords(scenes) / 100) * 100;
	const out: string[] = [];
	out.push(`{\\rtf1\\ansi\\deff0`);
	out.push(`{\\fonttbl{\\f0 Times New Roman;}}`);
	out.push(`\\margl1440\\margr1440\\margt1440\\margb1440\\fs24\\sl480\\slmult1`);
	out.push(`{\\header\\pard\\qr ${rtfEscape(`${lastName} / ${shortTitle} / `)}\\chpgn\\par}`);
	for (const line of header) {
		out.push(`\\pard\\ql\\sl240\\slmult1 ${rtfEscape(line)}\\par`);
	}
	out.push(`\\pard\\qr\\sl240\\slmult1 about ${approximateWords.toLocaleString('en-US')} words\\par`);
	out.push(`\\pard\\qc\\sl480\\slmult1\\par\\par\\par\\par\\par`);
	out.push(`\\b ${rtfEscape(project.title.toUpperCase())}\\b0\\par`);
	out.push(`\\par by ${rtfEscape(authorName)}\\par`);
	out.push(`\\page`);
	let lastChapter = '';
	let chapterNumber = 0;
	for (const scene of scenes) {
		if (scene.chapter !== lastChapter) {
			chapterNumber++;
			out.push(`\\page\\pard\\qc\\par\\par\\par\\par\\par\\b Chapter ${chapterNumber}\\b0\\par`);
			if (scene.chapter && !/^chapter\s*\d+$/i.test(scene.chapter.trim())) {
				out.push(`\\i ${rtfEscape(scene.chapter)}\\i0\\par`);
			}
			out.push(`\\par`);
			lastChapter = scene.chapter;
		} else {
			out.push(`\\pard\\qc #\\par`);
		}
		const paragraphs = scene.body.split(/\n\n+/).filter(paragraph => paragraph.trim());
		for (let i = 0; i < paragraphs.length; i++) {
			out.push(`\\pard\\ql${i === 0 ? '\\fi0' : '\\fi720'} ${rtfEscape(paragraphs[i].replace(/\n/g, ' '))}\\par`);
		}
	}
	out.push(`}`);
	await fa.writeText(outPath, out.join('\n'));
}

async function exportRtf(
	project: Project,
	scenes: Array<{ act: string; chapter: string; title: string; body: string }>,
	fa: InkwellFileAdapter,
	outPath: string,
	opts: ExportOptions,
) {
	if (isShunnPreset(opts)) {
		return exportShunnRtf(project, scenes, fa, outPath, opts);
	}
	const ms = opts.manuscriptFormat;
	const out: string[] = [];
	out.push(`{\\rtf1\\ansi\\deff0`);
	out.push(`{\\fonttbl{\\f0 ${ms ? 'Times New Roman' : 'Georgia'};}}`);
	const ls = ms ? '480' : '360';  // 2.0 vs 1.5 line height in twips/100ths
	out.push(`\\fs${ms ? 24 : 23}\\sl${ls}\\slmult1`);
	out.push(`\\qc\\b\\fs48 ${rtfEscape(project.title)}\\b0\\par`);
	if (project.subtitle) { out.push(`\\i ${rtfEscape(project.subtitle)}\\i0\\par`); }
	out.push(`\\par\\page`);
	let lastAct = '', lastCh = '';
	for (const s of scenes) {
		if (s.act !== lastAct) {
			out.push(`\\page\\qc\\b ${rtfEscape(s.act.toUpperCase())}\\b0\\par\\par`);
			lastAct = s.act; lastCh = '';
		}
		if (s.chapter !== lastCh) {
			out.push(`\\page\\qc\\b\\fs32 ${rtfEscape(s.chapter)}\\b0\\fs${ms ? 24 : 23}\\par\\par`);
			lastCh = s.chapter;
		}
		out.push(`\\qc\\i ${rtfEscape(s.title)}\\i0\\par\\par`);
		const paras = s.body.split(/\n\n+/).filter(p => p.trim());
		for (let i = 0; i < paras.length; i++) {
			const txt = paras[i].replace(/\n/g, ' ');
			out.push(`\\ql${i === 0 ? '\\fi0' : '\\fi480'} ${rtfEscape(txt)}\\par`);
		}
	}
	out.push(`}`);
	await fa.writeText(outPath, out.join('\n'));
}

function escape(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ─── EPUB ─────────────────────────────────────────────────────────

async function exportEpub(
	project: Project,
	scenes: Array<{ act: string; chapter: string; title: string; body: string }>,
	fa: InkwellFileAdapter,
	outPath: string,
) {
	const zip = new MiniZip();
	// EPUB requires "mimetype" to be the FIRST entry, STORED, no extra fields.
	zip.add('mimetype', 'application/epub+zip');
	zip.add('META-INF/container.xml',
		`<?xml version="1.0"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n  <rootfiles>\n    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>\n  </rootfiles>\n</container>`);

	const css = `body { font-family: Georgia, serif; line-height: 1.55; margin: 1.5em; }\nh1 { text-align: center; font-weight: normal; letter-spacing: 0.08em; text-transform: uppercase; margin: 2em 0 1.5em; }\nh2 { text-align: center; font-style: italic; font-weight: normal; margin: 1.6em 0 1em; }\np { text-indent: 1.2em; margin: 0; }\np.first { text-indent: 0; }`;
	zip.add('OEBPS/style.css', css);

	// Group scenes into chapters (one xhtml per chapter)
	const chapters: Array<{ id: string; title: string; act: string; scenes: typeof scenes }> = [];
	let curKey = '';
	for (const s of scenes) {
		const k = `${s.act}::${s.chapter}`;
		if (k !== curKey) {
			chapters.push({ id: `ch${chapters.length + 1}`, title: s.chapter, act: s.act, scenes: [] });
			curKey = k;
		}
		chapters[chapters.length - 1].scenes.push(s);
	}

	for (const ch of chapters) {
		const parts: string[] = [];
		parts.push(`<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"/><title>${escape(ch.title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>`);
		parts.push(`<h1>${escape(ch.title)}</h1>`);
		for (const s of ch.scenes) {
			parts.push(`<h2>${escape(s.title)}</h2>`);
			const paras = s.body.split(/\n\n+/).filter(p => p.trim());
			for (let i = 0; i < paras.length; i++) {
				parts.push(`<p${i === 0 ? ' class="first"' : ''}>${escape(paras[i].replace(/\n/g, ' '))}</p>`);
			}
		}
		parts.push(`</body></html>`);
		zip.add(`OEBPS/${ch.id}.xhtml`, parts.join('\n'));
	}

	// content.opf
	const uid = 'urn:uuid:' + (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? (crypto as any).randomUUID() : 'inkwell-' + Date.now());
	const opf: string[] = [];
	opf.push(`<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">`);
	opf.push(`  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">`);
	opf.push(`    <dc:identifier id="bookid">${uid}</dc:identifier>`);
	opf.push(`    <dc:title>${escape(project.title)}</dc:title>`);
	opf.push(`    <dc:creator>${escape((project as unknown as { author?: string }).author ?? 'Inkwell')}</dc:creator>`);
	opf.push(`    <dc:language>en</dc:language>`);
	opf.push(`    <meta property="dcterms:modified">${new Date().toISOString().slice(0, 19) + 'Z'}</meta>`);
	opf.push(`  </metadata>`);
	opf.push(`  <manifest>`);
	opf.push(`    <item id="css" href="style.css" media-type="text/css"/>`);
	opf.push(`    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`);
	for (const ch of chapters) {
		opf.push(`    <item id="${ch.id}" href="${ch.id}.xhtml" media-type="application/xhtml+xml"/>`);
	}
	opf.push(`  </manifest>`);
	opf.push(`  <spine>`);
	opf.push(`    <itemref idref="nav"/>`);
	for (const ch of chapters) { opf.push(`    <itemref idref="${ch.id}"/>`); }
	opf.push(`  </spine>`);
	opf.push(`</package>`);
	zip.add('OEBPS/content.opf', opf.join('\n'));

	// nav.xhtml
	const navLis = chapters.map(ch => `<li><a href="${ch.id}.xhtml">${escape(ch.title)}</a></li>`).join('\n');
	zip.add('OEBPS/nav.xhtml', `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${escape(project.title)}</title></head><body><nav epub:type="toc"><h1>Contents</h1><ol>${navLis}</ol></nav></body></html>`);

	const bytes = zip.build();
	await fa.writeBinary(outPath, bytesToBase64(bytes));
}

// ─── Agent submission package ─────────────────────────────────────

async function exportAgentPackage(
	project: Project,
	scenes: Array<{ act: string; chapter: string; title: string; body: string }>,
	fa: InkwellFileAdapter,
	outPath: string,
	opts: ExportOptions,
) {
	const wordsPerPage = 250;
	const pageBudget = opts.firstNPages ?? 50;
	const wordBudget = wordsPerPage * pageBudget;

	let accWords = 0;
	const included: typeof scenes = [];
	for (const s of scenes) {
		const w = (s.body.match(/\b[\p{L}'\-]+\b/gu) || []).length;
		const remaining = wordBudget - accWords;
		if (remaining <= 0) { break; }
		if (w <= remaining) {
			included.push(s);
			accWords += w;
			continue;
		}
		included.push({ ...s, body: clipBodyToWordBudget(s.body, remaining) });
		accWords = wordBudget;
		break;
	}

	const zip = new MiniZip();
	zip.add(`${safeName(project.title)}/query.txt`, opts.query ?? defaultQuery(project));
	zip.add(`${safeName(project.title)}/synopsis.txt`, opts.synopsis ?? defaultSynopsis(project));

	// First N pages as RTF (Word-friendly, manuscript format)
	const rtfChunks: string[] = [];
	rtfChunks.push(`{\\rtf1\\ansi\\deff0`);
	rtfChunks.push(`{\\fonttbl{\\f0 Times New Roman;}}`);
	rtfChunks.push(`\\fs24\\sl480\\slmult1`);
	rtfChunks.push(`\\qc\\b ${rtfEscape(project.title.toUpperCase())}\\b0\\par`);
	rtfChunks.push(`\\par\\par`);
	let lastAct = '', lastCh = '';
	for (const s of included) {
		if (s.act !== lastAct) { rtfChunks.push(`\\page\\qc\\b ${rtfEscape(s.act.toUpperCase())}\\b0\\par\\par`); lastAct = s.act; lastCh = ''; }
		if (s.chapter !== lastCh) { rtfChunks.push(`\\page\\qc\\b ${rtfEscape(s.chapter)}\\b0\\par\\par`); lastCh = s.chapter; }
		rtfChunks.push(`\\qc\\i ${rtfEscape(s.title)}\\i0\\par\\par`);
		const paras = s.body.split(/\n\n+/).filter(p => p.trim());
		for (let i = 0; i < paras.length; i++) {
			rtfChunks.push(`\\ql${i === 0 ? '\\fi0' : '\\fi480'} ${rtfEscape(paras[i].replace(/\n/g, ' '))}\\par`);
		}
	}
	rtfChunks.push(`}`);
	zip.add(`${safeName(project.title)}/first-${pageBudget}-pages.rtf`, rtfChunks.join('\n'));

	zip.add(`${safeName(project.title)}/README.txt`,
		`Agent Submission Package — ${project.title}\n\nIncludes:\n  - query.txt        : Query-letter working draft (review before sending)\n  - synopsis.txt     : Synopsis working draft (review before sending)\n  - first-${pageBudget}-pages.rtf : Approximate manuscript-format sample, double-spaced, 12pt Times\n\nGenerated by Inkwell. This is a preparation package: replace placeholders, proof the sample break, and review every file before submitting.\n`);

	const bytes = zip.build();
	await fa.writeBinary(outPath, bytesToBase64(bytes));
}

function clipBodyToWordBudget(body: string, budget: number): string {
	if (budget <= 0) { return ''; }
	const matches = Array.from(body.matchAll(/\b[\p{L}'\-]+\b/gu));
	if (matches.length <= budget) { return body; }
	const finalWord = matches[budget - 1];
	const end = (finalWord.index ?? 0) + finalWord[0].length;
	return body.slice(0, end).trimEnd() + '\n\n[Excerpt ends at the requested page limit.]';
}

function defaultQuery(project: Project): string {
	return `Dear [Agent Name],

I am seeking representation for ${project.title}, ${project.genre ? `a ${project.genre}` : 'a novel'} complete at ${(project.manuscript.reduce((n: number, a) => n + a.wordCount, 0)).toLocaleString()} words.

[ONE-PARAGRAPH HOOK — opening situation, protagonist's want, the irreversible turn]

[ONE-PARAGRAPH ESCALATION — what's at stake, what they discover]

[ONE-PARAGRAPH STAKES + END HINT — what's lost if they fail; how the book closes]

${project.title} will appeal to readers of [comp 1] and [comp 2]. I have included the first chapters and a synopsis below.

Thank you for your consideration.

Sincerely,
[Your name]
`;
}

function defaultSynopsis(project: Project): string {
	const lines: string[] = [];
	lines.push(`${project.title.toUpperCase()} — SYNOPSIS`);
	lines.push('');
	for (const a of project.manuscript) {
		lines.push(a.title.toUpperCase());
		for (const c of a.chapters) {
			lines.push(`  ${c.title}`);
			for (const s of c.scenes) {
				lines.push(`    ${s.title}${s.summary ? ' — ' + s.summary : ''}`);
			}
		}
		lines.push('');
	}
	lines.push('[Re-write this into 2 pages of prose synopsis with full plot, including the ending.]');
	return lines.join('\n');
}

function safeName(s: string): string { return s.replace(/[^a-zA-Z0-9_-]+/g, '_'); }
