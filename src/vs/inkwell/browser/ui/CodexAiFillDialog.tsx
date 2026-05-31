/*---------------------------------------------------------------------------------------------
 *  Inkwell — AI-fill dialog for a worldbuilding (codex) entry.
 *
 *  The writer types a brief description; the assistant returns a JSON object
 *  whose keys correspond to the field template for this entry's category.
 *  Only keys the model fills get merged into the form — empty / omitted keys
 *  are left untouched (so the writer's existing values aren't blown away).
 *
 *  The doctrine from `PROCESS/codex/01_editorial_principles.md` applies:
 *  the tool offers candidate values, the writer decides. Output is rendered
 *  as a diff-style preview ("current → proposed") before applying.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import type { FieldSpec } from '../services/codexTemplates.js';
import type { Codex } from '../state/projectTypes.js';
import { useProject } from '../state/ProjectContext.js';
import { getAssistantProvider } from '../services/aiProvider.js';
import { presetFor, type ProviderConfigV2 } from '../services/aiProviders.js';
import { X } from './icons.js';

interface Props {
	/** Category of the entry being filled / created. */
	category: keyof Codex;
	template: FieldSpec[];
	currentValues: Record<string, string | string[] | undefined>;
	currentName: string;
	currentBiography: string;
	/** When true, the dialog title and copy are tuned for creating a new entry. */
	createMode?: boolean;
	onClose: () => void;
	onApply: (delta: AiFillResult) => void;
}

export interface AiFillResult {
	values: Record<string, string | string[]>;
	biography?: string;
	name?: string;
}

const CATEGORY_HINTS: Record<string, string> = {
	characters: 'Fields like `role`, `lie`, `truth`, `want`, `need`, `ghost`, `wound`, `arc_type` describe the character\'s dramatic spine.',
	places: 'Subtitle is a short physical / atmospheric anchor. Biography reads as a present-tense sense impression.',
	items: 'Specify what the object IS physically, how it is used, why it matters.',
	lore: 'Concise factual exposition — what is true in the world.',
	factions: 'Describe shape, allegiance, internal tension, the group\'s public face vs private practice.',
	symbols: 'A symbol is a material object that recurs — describe where it appears and what it carries.',
	arguments: 'A moral argument the book makes — state the premise, the counter-premise, and where the book lands.',
};

export function CodexAiFillDialog({ category, template, currentValues, currentName, currentBiography, createMode, onClose, onApply }: Props) {
	const project = useProject();
	const [brief, setBrief] = React.useState('');
	const [running, setRunning] = React.useState(false);
	const [error, setError] = React.useState<string | null>(null);
	const [streamed, setStreamed] = React.useState('');
	const [proposal, setProposal] = React.useState<AiFillResult | null>(null);
	const [elapsedMs, setElapsedMs] = React.useState(0);
	const [firstChunkAt, setFirstChunkAt] = React.useState<number | null>(null);
	const taRef = React.useRef<HTMLTextAreaElement>(null);
	const streamScrollRef = React.useRef<HTMLPreElement>(null);

	// Read the active provider so we can show it ("via Google Gemini · gemini-2.5-flash").
	// If there's no config or the user is on Local fallback, surface that
	// clearly so they understand why the proposal might just be an echo.
	const providerInfo = React.useMemo(() => {
		try {
			const raw = localStorage.getItem('inkwell.aiProvider');
			if (!raw) { return { label: 'Local fallback', model: '', isLocal: true }; }
			const cfg = JSON.parse(raw) as ProviderConfigV2;
			const preset = presetFor(cfg.id);
			return {
				label: preset?.label ?? cfg.id,
				model: cfg.model ?? preset?.defaultModel ?? '',
				isLocal: !!preset?.isLocal,
			};
		} catch {
			return { label: 'Local fallback', model: '', isLocal: true };
		}
	}, []);

	React.useEffect(() => { setTimeout(() => taRef.current?.focus(), 30); }, []);
	// Escape closes
	React.useEffect(() => {
		const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { onClose(); } };
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [onClose]);

	const fieldList = template
		.filter(f => !f.hidden && f.type !== 'relations' && f.type !== 'attributes')
		.map(f => ({ key: f.key, label: f.label, help: f.help, type: f.type, options: f.options }));

	const generate = async () => {
		if (!brief.trim()) { return; }
		setRunning(true); setError(null); setStreamed(''); setProposal(null); setElapsedMs(0); setFirstChunkAt(null);
		const startedAt = performance.now();
		// Tick the elapsed-time counter every 100 ms so the user has visible
		// feedback that something is still happening even before the first
		// chunk arrives. Cleared in the finally block.
		const timer = window.setInterval(() => {
			setElapsedMs(Math.round(performance.now() - startedAt));
		}, 100);
		try {
			const provider = getAssistantProvider('developmental');
			const systemPrompt = buildSystemPrompt({
				category,
				language: project?.language || 'en',
				projectTitle: project?.title,
				fields: fieldList,
			});
			const userMsg = buildUserMessage({
				brief,
				entryName: currentName,
				currentValues,
				currentBiography,
			});
			let acc = '';
			let firstChunkSeen = false;
			await provider.stream('developmental', {
				projectTitle: project?.title,
				prose: '',
				userInstruction: userMsg,
				systemOverride: systemPrompt,
			}, chunk => {
				acc += chunk.text;
				if (!firstChunkSeen) {
					firstChunkSeen = true;
					setFirstChunkAt(Math.round(performance.now() - startedAt));
				}
				setStreamed(acc);
				// Auto-scroll the live-output box to the bottom so the writer
				// sees the freshest text as it arrives.
				queueMicrotask(() => {
					const el = streamScrollRef.current;
					if (el) { el.scrollTop = el.scrollHeight; }
				});
			});
			const parsed = parseJsonOutput(acc);
			if (!parsed) {
				const hint = providerInfo.isLocal
					? 'You\'re on the Local fallback provider — it echoes back, it doesn\'t generate. Configure a real provider in Settings → AI Assistant.'
					: 'The model returned output but it wasn\'t valid JSON. Copy the raw output below if you want to use parts of it manually, or retry — the model sometimes wraps JSON in extra prose despite instructions.';
				setError(hint);
				return;
			}
			setProposal(coerceResult(parsed, fieldList));
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			// Most provider errors come through here — surface them with a
			// hint about what the user should check.
			setError(msg + (providerInfo.isLocal ? ' (you\'re on Local fallback — set a real provider in Settings)' : ''));
		} finally {
			window.clearInterval(timer);
			setRunning(false);
		}
	};

	const apply = () => {
		if (!proposal) { return; }
		onApply(proposal);
		onClose();
	};

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
				<div className="mh">
					<div className="label">Worldbuilding · AI fill</div>
					<h2>{createMode ? 'New' : 'Fill'} {category.replace(/s$/, '')}{createMode ? ' with AI' : ' with AI'}</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body" style={{ maxHeight: '65vh' }}>
					<div className="sub" style={{ marginBottom: 12 }}>
						{createMode
							? 'Describe the entry briefly — who or what they are and how they fit into the book. The assistant proposes a name, visible field values, and a short biography. You review it before anything is created. The selected provider receives this brief and visible field schema, not manuscript prose.'
							: 'Describe this entry briefly — who, where, what role in the book. The assistant proposes values for visible fields; empty values stay untouched until you accept. The selected provider receives this brief and existing visible field values, not manuscript prose.'}
					</div>
					<textarea
						ref={taRef}
						value={brief}
						onChange={e => setBrief(e.target.value)}
						rows={5}
						placeholder={`e.g. ${exampleFor(category)}`}
						style={{ width: '100%', fontFamily: 'var(--serif)', fontSize: 14, padding: 10 }}
					/>
					<div className="ai-actions" style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
						<button className="btn primary" onClick={generate} disabled={!brief.trim() || running}>
							{running ? 'Generating…' : (proposal ? 'Regenerate' : 'Generate proposal')}
						</button>
						<span className="sub" style={{ fontSize: 11.5 }}>
							{fieldList.length} field{fieldList.length === 1 ? '' : 's'} ·
							{' '}
							<span style={{ color: providerInfo.isLocal ? 'var(--warn-red)' : 'var(--ink-mute)' }}>
								via {providerInfo.label}{providerInfo.model ? ` · ${providerInfo.model}` : ''}
							</span>
							{providerInfo.isLocal && (
								<span style={{ marginLeft: 6, color: 'var(--warn-red)' }}>
									(local fallback only echoes — set a real provider in Settings → AI Assistant)
								</span>
							)}
						</span>
					</div>

					{error && (
						<div className="ai-error" style={{ marginTop: 12 }}>
							{error}
							{streamed && <details style={{ marginTop: 6 }}><summary>Raw output</summary><pre style={{ fontSize: 11, whiteSpace: 'pre-wrap' }}>{streamed}</pre></details>}
						</div>
					)}

					{(running || (streamed && !proposal)) && (
						<div className="ai-stream-box" style={{ marginTop: 12 }}>
							<div className="ai-stream-hd" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, fontFamily: 'var(--sans)', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ink-mute)', marginBottom: 6 }}>
								<span className={running ? 'ai-pulse' : ''} style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: running ? 'var(--gold)' : 'var(--ink-faint)' }} />
								<span>
									{!streamed
										? (elapsedMs < 8_000 ? `Starting · ${(elapsedMs / 1000).toFixed(1)}s`
											: elapsedMs < 25_000 ? `Waiting for first chunk · ${(elapsedMs / 1000).toFixed(1)}s`
												: `Still waiting after ${(elapsedMs / 1000).toFixed(0)}s — check provider config, model name, or network`)
										: `Receiving · ${streamed.length} chars · ${(elapsedMs / 1000).toFixed(1)}s` + (firstChunkAt !== null ? ` (first chunk at ${(firstChunkAt / 1000).toFixed(1)}s)` : '')}
								</span>
								<span style={{ flex: 1 }} />
								<span style={{ textTransform: 'none', letterSpacing: 0, color: 'var(--ink-faint)' }}>{providerInfo.label}{providerInfo.model ? ` · ${providerInfo.model}` : ''}</span>
							</div>
							<pre
								ref={streamScrollRef}
								className="ai-stream-body"
								style={{
									maxHeight: 160, overflowY: 'auto',
									margin: 0, padding: '8px 10px',
									background: 'var(--paper-deep)',
									border: '1px solid var(--rule)',
									borderRadius: 3,
									fontFamily: 'var(--mono)', fontSize: 11.5, color: 'var(--ink-soft)',
									whiteSpace: 'pre-wrap', wordBreak: 'break-word',
								}}
							>
								{streamed || '(no output yet)'}
							</pre>
						</div>
					)}

					{proposal && (
						<ProposalPreview proposal={proposal} fields={fieldList}
							currentValues={currentValues}
							currentName={currentName}
							currentBiography={currentBiography} />
					)}
				</div>
				<div className="modal-footer">
					<div className="spacer" />
					<button className="btn" onClick={onClose}>Cancel</button>
					<button className="btn primary" onClick={apply} disabled={!proposal}>
						Apply proposed values
					</button>
				</div>
			</div>
		</div>
	);
}

function ProposalPreview({ proposal, fields, currentValues, currentName, currentBiography }: {
	proposal: AiFillResult;
	fields: Array<{ key: string; label: string; help?: string; type: string; options?: string[] }>;
	currentValues: Record<string, string | string[] | undefined>;
	currentName: string;
	currentBiography: string;
}) {
	const rows: Array<{ label: string; before: string; after: string; changed: boolean }> = [];
	if (proposal.name && proposal.name !== currentName) {
		rows.push({ label: 'Name', before: currentName, after: proposal.name, changed: true });
	}
	for (const f of fields) {
		const after = proposal.values[f.key];
		if (after === undefined) { continue; }
		const before = currentValues[f.key];
		const beforeS = Array.isArray(before) ? before.join(', ') : (before ?? '');
		const afterS = Array.isArray(after) ? after.join(', ') : after;
		if (beforeS === afterS) { continue; }
		rows.push({ label: f.label, before: beforeS, after: afterS, changed: true });
	}
	if (proposal.biography && proposal.biography !== currentBiography) {
		rows.push({ label: 'Biography', before: currentBiography, after: proposal.biography, changed: true });
	}
	if (rows.length === 0) {
		return (
			<div className="ai-proposal-empty" style={{ marginTop: 14, fontStyle: 'italic', color: 'var(--ink-mute)' }}>
				The proposal didn't suggest any changes against your current values.
			</div>
		);
	}
	return (
		<div className="ai-proposal" style={{ marginTop: 14 }}>
			<div className="lab" style={{ fontFamily: 'var(--sans)', fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--gold-deep)', marginBottom: 8 }}>
				Proposed changes
			</div>
			{rows.map((r, i) => (
				<div key={i} className="ai-proposal-row" style={{ marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--rule)' }}>
					<div style={{ fontFamily: 'var(--sans)', fontSize: 11, letterSpacing: '0.06em', color: 'var(--ink-mute)', textTransform: 'uppercase' }}>{r.label}</div>
					{r.before && (
						<div style={{ fontFamily: 'var(--serif)', fontSize: 13, color: 'var(--ink-faint)', textDecoration: 'line-through', marginTop: 4 }}>
							{r.before}
						</div>
					)}
					<div style={{ fontFamily: 'var(--serif)', fontSize: 13.5, color: 'var(--ink)', marginTop: 4, whiteSpace: 'pre-wrap' }}>
						{r.after}
					</div>
				</div>
			))}
		</div>
	);
}

function exampleFor(category: string): string {
	switch (category) {
		case 'characters':
			return 'Sophie, a 32-year-old French journalist working on a tech-ethics piece. Recently divorced. Daughter of a Catholic schoolteacher; lost her brother at 19.';
		case 'places':
			return 'A 19th-century arms warehouse in the Quai du Mont-Blanc, retrofitted into a private foundation in 2014.';
		case 'items':
			return 'A turquoise rosary, three beads chipped, inherited from the protagonist\'s grandmother.';
		case 'lore':
			return 'The Lazarus Protocol — a neural-substrate transfer procedure formalized in 2031.';
		case 'factions':
			return 'The Fondation Cosmo — wealthy private foundation funding the Lazarus research, headquartered in Geneva.';
		case 'symbols':
			return 'Crystal lattice — recurs in scenes where Sophie\'s questions about identity hit hardest.';
		case 'arguments':
			return 'That technical competence is not moral cover. The book argues a chain of correct technical acts can produce an immoral outcome.';
		default:
			return 'a brief description of this entry';
	}
}

function buildSystemPrompt({
	category, language, projectTitle, fields,
}: {
	category: string;
	language: string;
	projectTitle?: string;
	fields: Array<{ key: string; label: string; help?: string; type: string; options?: string[] }>;
}): string {
	const fieldLines = fields.map(f => {
		const detail: string[] = [];
		if (f.help) { detail.push(f.help); }
		if (f.type === 'csv' || f.type === 'chips') { detail.push('emit as array of short strings'); }
		if (f.options && f.options.length > 0) { detail.push(`options: ${f.options.join(', ')}`); }
		return `  - "${f.key}" — ${f.label}${detail.length ? ` (${detail.join('; ')})` : ''}`;
	}).join('\n');

	const hint = CATEGORY_HINTS[category] ?? '';

	return `You are filling in a worldbuilding entry for a literary novel.${projectTitle ? ` Project: "${projectTitle}".` : ''} Manuscript language: ${language}. Category: ${category}.

${hint}

Available fields:
${fieldLines}

Rules:
- Return STRICT JSON only. No markdown fences, no commentary, no preamble.
- Top-level shape: { "name": "...", "biography": "...", "values": { "<field_key>": "...", ... } }.
- "name" — only include if the brief description names the entry; otherwise omit.
- "biography" — short prose paragraph (~80-160 words) in ${language}, neutral observer voice, present-tense, specific and concrete. Omit if the description doesn't give you enough to write honestly.
- Inside "values", ONLY include keys the brief gives you confident grounds for. Do NOT invent generic content to fill space. An empty "values" object is acceptable.
- Field values must be in ${language}.
- Subtitles are 5-10 words, factual, no clichés.
- For character "lie / truth / want / need / ghost / wound": one short clause, third person.
- For array-typed fields (aliases, lie_symptoms, etc.): emit a JSON array of short strings.

Output the JSON object only.`;
}

function buildUserMessage({
	brief, entryName, currentValues, currentBiography,
}: {
	brief: string;
	entryName: string;
	currentValues: Record<string, string | string[] | undefined>;
	currentBiography: string;
}): string {
	const lines = [`Brief: ${brief}`];
	if (entryName && entryName.trim().length > 0) {
		lines.push(`Existing name: "${entryName}"`);
	}
	const populated = Object.entries(currentValues)
		.filter(([_, v]) => v !== undefined && v !== '' && (!Array.isArray(v) || v.length > 0));
	if (populated.length > 0) {
		lines.push('Existing values (do not overwrite unless the brief contradicts them):');
		for (const [k, v] of populated) {
			lines.push(`  ${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
		}
	}
	if (currentBiography && currentBiography.trim().length > 0) {
		lines.push(`Existing biography: "${currentBiography.slice(0, 200)}${currentBiography.length > 200 ? '…' : ''}"`);
	}
	return lines.join('\n');
}

function parseJsonOutput(raw: string): { name?: unknown; biography?: unknown; values?: unknown } | null {
	// Strip a code fence if the model emitted one despite instructions.
	let cleaned = raw.trim();
	const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
	if (fenceMatch) { cleaned = fenceMatch[1].trim(); }
	// Find the first { and last } to handle preamble/postscript text.
	const first = cleaned.indexOf('{');
	const last = cleaned.lastIndexOf('}');
	if (first < 0 || last <= first) { return null; }
	const slice = cleaned.substring(first, last + 1);
	try {
		const parsed = JSON.parse(slice);
		if (parsed && typeof parsed === 'object') { return parsed; }
	} catch { /* skip */ }
	return null;
}

function coerceResult(
	parsed: { name?: unknown; biography?: unknown; values?: unknown },
	fields: Array<{ key: string; type: string }>,
): AiFillResult {
	const values: Record<string, string | string[]> = {};
	const rawValues = parsed.values && typeof parsed.values === 'object' ? parsed.values as Record<string, unknown> : {};
	for (const f of fields) {
		if (!(f.key in rawValues)) { continue; }
		const v = rawValues[f.key];
		if (v === null || v === undefined) { continue; }
		if (f.type === 'csv' || f.type === 'chips') {
			if (Array.isArray(v)) {
				const a = v.filter(x => typeof x === 'string' && x.trim().length > 0).map(x => String(x).trim());
				if (a.length > 0) { values[f.key] = a; }
			} else if (typeof v === 'string' && v.trim().length > 0) {
				values[f.key] = v.split(/[,;]\s*/).map(s => s.trim()).filter(Boolean);
			}
		} else if (typeof v === 'string') {
			const s = v.trim();
			if (s.length > 0) { values[f.key] = s; }
		} else if (typeof v === 'number' || typeof v === 'boolean') {
			values[f.key] = String(v);
		}
	}
	const out: AiFillResult = { values };
	if (typeof parsed.name === 'string' && parsed.name.trim().length > 0) { out.name = parsed.name.trim(); }
	if (typeof parsed.biography === 'string' && parsed.biography.trim().length > 0) { out.biography = parsed.biography.trim(); }
	return out;
}
