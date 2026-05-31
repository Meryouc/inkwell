/*---------------------------------------------------------------------------------------------
 *  Inkwell — minimal YAML frontmatter parser + serializer.
 *
 *  Pure JS. Handles the subset Inkwell writes (strings, numbers, booleans,
 *  inline arrays, and arrays of strings on subsequent indented lines).
 *  Round-trips: parse(serialize(x)).frontmatter == x.
 *--------------------------------------------------------------------------------------------*/

export type FmValue = string | number | boolean | string[] | undefined;
export interface Frontmatter { [key: string]: FmValue }

export function parseFrontmatter(raw: string): { frontmatter: Frontmatter; body: string } {
	if (!raw.startsWith('---')) { return { frontmatter: {}, body: raw }; }
	const end = raw.indexOf('\n---', 3);
	if (end < 0) { return { frontmatter: {}, body: raw }; }
	const block = raw.substring(4, end);
	const body = raw.substring(end + 4).replace(/^\r?\n/, '');
	return { frontmatter: parseBlock(block), body };
}

function parseBlock(block: string): Frontmatter {
	const out: Frontmatter = {};
	const lines = block.split(/\r?\n/);
	let i = 0;
	while (i < lines.length) {
		const line = lines[i];
		if (!line.trim() || line.trim().startsWith('#')) { i++; continue; }
		const m = line.match(/^([A-Za-z0-9_\-]+)\s*:\s*(.*)$/);
		if (!m) { i++; continue; }
		const key = m[1];
		const rest = m[2].trim();
		if (rest === '') {
			// Multi-line array (- item)
			const arr: string[] = [];
			i++;
			while (i < lines.length && /^\s*-\s+/.test(lines[i])) {
				arr.push(lines[i].replace(/^\s*-\s+/, '').trim().replace(/^["']|["']$/g, ''));
				i++;
			}
			out[key] = arr;
			continue;
		}
		out[key] = coerce(rest);
		i++;
	}
	return out;
}

function coerce(v: string): FmValue {
	if (v.startsWith('[') && v.endsWith(']')) {
		return v.slice(1, -1).split(',').map(s => unquoteScalar(s.trim())).filter(Boolean);
	}
	if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
		return unquoteScalar(v);
	}
	if (/^-?\d+(\.\d+)?$/.test(v)) { return Number(v); }
	if (v === 'true') { return true; }
	if (v === 'false') { return false; }
	return v;
}

function unquoteScalar(v: string): string {
	if (v.startsWith('"') && v.endsWith('"')) {
		try { return JSON.parse(v) as string; }
		catch { return v.slice(1, -1); }
	}
	if (v.startsWith("'") && v.endsWith("'")) {
		return v.slice(1, -1).replace(/''/g, "'");
	}
	return v;
}

export function serializeFrontmatter(fm: Frontmatter, body: string): string {
	const lines: string[] = ['---'];
	for (const key of Object.keys(fm)) {
		const v = fm[key];
		if (v === undefined || v === null) { continue; }
		if (Array.isArray(v)) {
			if (v.length === 0) {
				lines.push(`${key}: []`);
			} else {
				// Use inline form if short; multi-line otherwise.
				const inline = `[${v.map(escapeYaml).join(', ')}]`;
				if (inline.length <= 80) {
					lines.push(`${key}: ${inline}`);
				} else {
					lines.push(`${key}:`);
					for (const x of v) { lines.push(`  - ${escapeYaml(x)}`); }
				}
			}
		} else if (typeof v === 'string') {
			lines.push(`${key}: ${escapeYaml(v)}`);
		} else {
			lines.push(`${key}: ${String(v)}`);
		}
	}
	lines.push('---', '');
	return lines.join('\n') + body;
}

function escapeYaml(s: string): string {
	if (s.length === 0) { return '""'; }
	// Quote if contains characters that would confuse the parser.
	if (/[:#\[\]"'{}|>&%@`,]/.test(s) || /^\s|\s$/.test(s) || /^(true|false|null|\d)/.test(s)) {
		return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
	}
	return s;
}
