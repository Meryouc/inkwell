/*---------------------------------------------------------------------------------------------
 *  Inkwell — Chat view (M6).
 *
 *  Letterhead-style turns. Persists sessions to <project>/.inkwell/chats/.
 *
 *  Modes: built-in presets (freeform, developmental edit, line edit, copy
 *  edit, dialogue beat, manuscript-wide question, variant proposal) plus
 *  user-defined presets stored in <project>/.inkwell/chat-presets.json.
 *
 *  Streaming is rAF-batched so the visible reply animates smoothly even
 *  when the provider delivers ~hundreds of tiny chunks per second.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { X } from '../icons.js';
import { useProject, useProjectContext } from '../../state/ProjectContext.js';
import { useAppState } from '../App.js';
import { getAssistantProvider, passSystemPromptFn } from '../../services/aiProvider.js';
import { getDefaultFileAdapter } from '../../services/fileAdapter.js';
import { parseFrontmatter } from '../../services/frontmatter.js';
import { listChatSessions, loadChatSession, saveChatSession, deleteChatSession, newChatSession, ChatSession } from '../../services/chatHistoryService.js';
import {
	BUILT_IN_PRESETS,
	listUserPresets,
	saveUserPreset,
	deleteUserPreset,
	getLastUsedPresetId,
	setLastUsedPresetId,
	type ChatPreset,
} from '../../services/chatPresets.js';
import { confirm, prompt as askPrompt } from '../Dialogs.js';
import { renderMarkdown } from '../../services/markdownRenderer.js';

export function ChatView() {
	const project = useProject();
	const { service } = useProjectContext();
	const { state } = useAppState();
	const [session, setSession] = React.useState<ChatSession>(() => newChatSession());
	const [input, setInput] = React.useState('');
	const [busy, setBusy] = React.useState(false);
	const [sessions, setSessions] = React.useState<Array<{ id: string; title: string; updatedAt: string; turnCount: number }>>([]);
	const [showHistory, setShowHistory] = React.useState(false);
	const [userPresets, setUserPresets] = React.useState<ChatPreset[]>([]);
	const [presetId, setPresetId] = React.useState<string>(() => getLastUsedPresetId());
	const [showPrompt, setShowPrompt] = React.useState(false);
	const [showPresetEditor, setShowPresetEditor] = React.useState(false);
	const taRef = React.useRef<HTMLTextAreaElement>(null);

	React.useEffect(() => {
		if (!service) { return; }
		listChatSessions(service).then(setSessions);
		listUserPresets(service).then(setUserPresets);
	}, [service]);

	const allPresets: ChatPreset[] = React.useMemo(() => [...BUILT_IN_PRESETS, ...userPresets], [userPresets]);
	const activePreset = allPresets.find(p => p.id === presetId) ?? BUILT_IN_PRESETS[0];

	React.useEffect(() => { setLastUsedPresetId(activePreset.id); }, [activePreset.id]);

	// Rough manuscript size for the context indicator. Cheap — uses the
	// per-scene wordCount already computed at project load.
	const manuscriptWords = React.useMemo(() => {
		if (!project) { return 0; }
		let n = 0;
		for (const a of project.manuscript) {
			for (const c of a.chapters) {
				for (const s of c.scenes) { n += s.wordCount; }
			}
		}
		return n;
	}, [project]);
	const manuscriptSizeLabel = manuscriptWords < 1000
		? `~${manuscriptWords}w`
		: `~${(manuscriptWords / 1000).toFixed(1).replace(/\.0$/, '')}kw`;

	// Codex auto-injection (canonical name OR any alias, word-boundary safe).
	const codexInScope = React.useMemo(() => {
		if (!project) { return [] as string[]; }
		const all = [
			...project.codex.characters,
			...project.codex.places,
			...project.codex.items,
			...project.codex.lore,
			...project.codex.factions,
		];
		const inText = (input + '\n' + session.turns.map(t => t.text).join('\n'));
		const matched: typeof all = [];
		for (const e of all) {
			const candidates = [e.name, ...(e.aliases ?? [])].filter(s => s && s.length >= 2);
			for (const c of candidates) {
				const re = new RegExp('\\b' + c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
				if (re.test(inText)) { matched.push(e); break; }
			}
		}
		return matched.map(e => {
			const akas = (e.aliases ?? []).length ? ` [aka ${(e.aliases ?? []).join(', ')}]` : '';
			return `${e.name}${akas}${e.role ? ` (${e.role})` : ''}: ${e.subtitle || ''}`;
		});
	}, [project, input, session.turns]);

	const persist = React.useCallback(async (next: ChatSession) => {
		if (!service) { return; }
		const updated = { ...next, updatedAt: new Date().toISOString() };
		if (updated.title === 'New conversation' && updated.turns.length > 0) {
			const first = updated.turns.find(t => t.who === 'You');
			if (first) { updated.title = first.text.slice(0, 60); }
		}
		await saveChatSession(service, updated);
		setSession(updated);
		setSessions(await listChatSessions(service));
	}, [service]);

	const send = async () => {
		const text = input.trim();
		if (!text || busy) { return; }
		const now = new Date();
		const when = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
		const userTurn = { who: 'You' as const, when, text };
		const aiTurn = { who: 'Inkwell' as const, when, text: '' };
		const draft: ChatSession = { ...session, turns: [...session.turns, userTurn, aiTurn] };
		setSession(draft);
		setInput('');
		setBusy(true);

		// Scene / retrieval / manuscript prose — gated by the active preset.
		// `injectManuscript` takes precedence: it sends the entire book
		// (every scene body + codex summary + story argument) capped at
		// ~400k chars for context-window safety on modern providers.
		let prose = '';
		if (activePreset.injectManuscript && project && service) {
			try {
				const { buildManuscriptContext } = await import('../../services/reviewPasses.js');
				prose = await buildManuscriptContext(project, service.adapter);
			} catch { /* skip */ }
		} else if (activePreset.injectScene && state.currentScenePath && project) {
			try {
				const raw = await getDefaultFileAdapter().readText(state.currentScenePath);
				const { body } = parseFrontmatter(raw);
				prose = body.replace(/<!--¶id:[a-z0-9]+-->/g, '');
			} catch { /* skip */ }
		} else if (activePreset.injectRetrieval && project && service) {
			try {
				const { buildIndex, retrieveChunks, chunksToProse } = await import('../../services/manuscriptRetrieval.js');
				const idx = await buildIndex(project, service.adapter);
				const chunks = retrieveChunks(idx, text, 8);
				prose = chunksToProse(chunks);
			} catch { /* skip */ }
		}

		// Chat history — every prior turn becomes a message in this conversation.
		// The new user message is appended last with the scene / instruction context
		// only for that turn (so the assistant doesn't re-receive the scene every
		// turn — major token savings).
		const history = session.turns.map(t => ({
			role: (t.who === 'You' ? 'user' : 'assistant') as 'user' | 'assistant',
			content: t.text,
		}));
		// Append the new user turn as the last message in the multi-turn array.
		// We build the same "Project / Scene / Codex / Instruction / Prose" envelope
		// the legacy single-turn path does, but only for the *current* user message.
		const userEnvelope = buildUserEnvelope({
			projectTitle: project?.title,
			sceneTitle: state.currentScenePath ? state.currentScenePath.split(/[\\/]/).pop() : undefined,
			codexSummary: codexInScope.join('\n') || undefined,
			userInstruction: text,
			prose,
		});
		history.push({ role: 'user', content: userEnvelope });

		// rAF-batched streaming — accumulate chunks into a ref, flush the visible
		// text at most once per animation frame. The provider may deliver 100+
		// tiny chunks per second; flushing every chunk re-renders the entire
		// thread and makes the reply look jerky / slow.
		let acc = '';
		let frameScheduled = false;
		const flush = () => {
			frameScheduled = false;
			setSession(s => {
				const next = { ...s, turns: [...s.turns] };
				next.turns[next.turns.length - 1] = { ...next.turns[next.turns.length - 1], text: acc };
				return next;
			});
		};

		try {
			const provider = getAssistantProvider(activePreset.pass);
			await provider.stream(activePreset.pass, {
				projectTitle: project?.title,
				sceneTitle: state.currentScenePath ? state.currentScenePath.split(/[\\/]/).pop() : undefined,
				codexSummary: codexInScope.join('\n') || undefined,
				prose,
				userInstruction: text,
				storyArgument: project?.storyArgument,
				systemOverride: activePreset.systemOverride,
				chatHistory: history,
			}, chunk => {
				acc += chunk.text;
				if (!frameScheduled) {
					frameScheduled = true;
					requestAnimationFrame(flush);
				}
			});
			// Final flush in case the last chunk landed inside an unflushed frame.
			flush();
		} catch (e) {
			setSession(s => {
				const next = { ...s, turns: [...s.turns] };
				const last = next.turns[next.turns.length - 1];
				next.turns[next.turns.length - 1] = { ...last, text: last.text + `\n\n[Error: ${e instanceof Error ? e.message : String(e)}]` };
				return next;
			});
		} finally {
			setBusy(false);
			setSession(s => { persist(s); return s; });
		}
	};

	const onKey = (e: React.KeyboardEvent) => {
		if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
	};

	const startNew = () => {
		setSession(newChatSession());
		setShowHistory(false);
	};

	const openSession = async (id: string) => {
		if (!service) { return; }
		const s = await loadChatSession(service, id);
		if (s) { setSession(s); setShowHistory(false); }
	};

	const deleteHist = async (id: string) => {
		if (!service) { return; }
		if (!await confirm('Delete this conversation?', { confirmLabel: 'Delete', danger: true })) { return; }
		await deleteChatSession(service, id);
		setSessions(await listChatSessions(service));
	};

	const handleSavePreset = async (preset: ChatPreset) => {
		if (!service) { return; }
		await saveUserPreset(service, preset);
		setUserPresets(await listUserPresets(service));
		setPresetId(preset.id);
		setShowPresetEditor(false);
	};

	const handleDeletePreset = async (id: string) => {
		if (!service) { return; }
		if (!await confirm('Delete this custom preset?', { confirmLabel: 'Delete', danger: true })) { return; }
		await deleteUserPreset(service, id);
		const next = await listUserPresets(service);
		setUserPresets(next);
		if (presetId === id) { setPresetId('freeform'); }
	};

	const previewSystemPrompt = activePreset.systemOverride && activePreset.systemOverride.trim().length > 0
		? activePreset.systemOverride
		: passSystemPromptFn(activePreset.pass);

	return (
		<div className="chat">
			<div className="chat-pane">
				<div className="chat-actions">
					<button className="btn ghost" onClick={startNew}>+ New conversation</button>
					<button className="btn ghost" onClick={() => setShowHistory(s => !s)}>
						{showHistory ? 'Hide history' : `History (${sessions.length})`}
					</button>
					<div className="spacer" />
					<span style={{ fontFamily: 'var(--sans)', fontSize: 11, color: 'var(--ink-mute)' }}>{session.title}</span>
				</div>

				<div className="chat-mode-bar">
					<label className="lab">Mode</label>
					<select value={presetId} onChange={e => setPresetId(e.target.value)} disabled={busy}>
						<optgroup label="Built-in">
							{BUILT_IN_PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
						</optgroup>
						{userPresets.length > 0 && (
							<optgroup label="Your presets">
								{userPresets.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
							</optgroup>
						)}
					</select>
					<button className="link-btn" onClick={() => setShowPrompt(v => !v)} title="See the exact system prompt this mode sends">
						{showPrompt ? 'Hide prompt' : 'Show prompt'}
					</button>
					<button className="link-btn" onClick={() => setShowPresetEditor(true)} title="Create a new preset or edit one of yours">+ New preset</button>
					{activePreset.custom && (
						<button className="link-btn" onClick={() => handleDeletePreset(activePreset.id)} title="Delete this custom preset" style={{ color: 'var(--warn-red)' }}>Delete preset</button>
					)}
				</div>
				<div className="chat-mode-desc">
					{activePreset.description}
					{' '}
					<span style={{ color: 'var(--ink-faint)', fontSize: 11 }}>
						{activePreset.injectManuscript ? ' · ENTIRE manuscript will be sent (every scene)' : ''}
						{!activePreset.injectManuscript && activePreset.injectScene && state.currentScenePath ? ' · current scene will be sent' : ''}
						{!activePreset.injectManuscript && activePreset.injectScene && !state.currentScenePath ? ' · no scene focused — open one to inject prose' : ''}
						{!activePreset.injectManuscript && activePreset.injectRetrieval ? ' · manuscript retrieval enabled' : ''}
					</span>
				</div>
				{showPrompt && (
					<pre className="chat-prompt-preview">{previewSystemPrompt}</pre>
				)}

				{showHistory && (
					<div className="chat-history">
						{sessions.length === 0
							? <div style={{ padding: '10px 16px', color: 'var(--ink-faint)' }}>No saved sessions yet.</div>
							: sessions.map(s => (
								<div key={s.id} className="chat-history-row">
									<button className="chat-history-row-main" onClick={() => openSession(s.id)}>
										<div className="title">{s.title}</div>
										<div className="meta">{new Date(s.updatedAt).toLocaleString()} · {s.turnCount} turns</div>
									</button>
									<button className="x" onClick={() => deleteHist(s.id)} title="Delete">×</button>
								</div>
							))}
					</div>
				)}

				<div className="chat-scroll">
					<div className="chat-thread">
						{session.turns.length === 0 && (
							<div className="chat-empty">
								<h2>Ask the workshop.</h2>
								<p>
									Inkwell is here to help with craft questions — stakes, pacing, character agency,
									motif, voice. The current mode is <strong>{activePreset.label}</strong>.
								</p>
								<p style={{ color: 'var(--ink-mute)' }}>
									{activePreset.injectScene && state.currentScenePath
										? `Context: current scene${codexInScope.length ? ` · ${codexInScope.length} codex entries` : ''}`
										: activePreset.injectRetrieval
											? 'Retrieval will pull the most relevant manuscript passages for your question.'
											: 'Freeform mode — no scene is sent. Switch mode if you want an edit on the current scene.'}
								</p>
							</div>
						)}
						{session.turns.map((t, i) => (
							<div key={i} className={'chat-turn' + (t.who === 'Inkwell' ? ' ai' : '')}>
								<div className="hd">
									<span className="who">{t.who}</span>
									<span>·</span>
									<span>{t.when}</span>
									{busy && i === session.turns.length - 1 && t.who === 'Inkwell' && <span className="streaming"> typing…</span>}
								</div>
								{t.who === 'Inkwell' && t.text.trim().length > 0 ? (
									<div className="body md-body" dangerouslySetInnerHTML={{ __html: renderMarkdown(t.text) }} />
								) : (
									<div className="body">
										{t.text.split(/\n\n+/).map((p, j) => <p key={j}>{p}</p>)}
									</div>
								)}
							</div>
						))}
					</div>
				</div>

				<div className="chat-composer">
					<div className="chat-composer-inner">
						<textarea
							ref={taRef}
							className="chat-input"
							value={input}
							onChange={e => setInput(e.target.value)}
							onKeyDown={onKey}
							placeholder={`Ask Inkwell about your manuscript…  (Enter to send, Shift+Enter for newline) · mode: ${activePreset.label}`}
							rows={3}
						/>
						<div className="row">
							<span className="ctx-chip">
								<span className="glyph">◇</span>
								Context: {
									activePreset.injectManuscript ? `entire manuscript (${manuscriptSizeLabel})`
										: activePreset.injectScene && state.currentScenePath ? '1 scene'
											: activePreset.injectRetrieval ? 'retrieval'
												: 'no scene'
								} · {codexInScope.length} codex
							</span>
							<div className="spacer" />
							<button className="btn primary" onClick={send} disabled={busy || !input.trim()}>
								{busy ? 'Sending…' : 'Send'}
							</button>
						</div>
					</div>
				</div>
			</div>

			<aside className="chat-rail">
				<div className="ctx-h">Conversation Context</div>
				{activePreset.injectScene && state.currentScenePath && (
					<div className="ctx-item">
						<div>
							<div className="name">Current scene</div>
							<div className="meta">{state.currentScenePath.split(/[\\/]/).pop()}</div>
						</div>
					</div>
				)}
				{codexInScope.length === 0 && (
					<div style={{ padding: '12px 18px', color: 'var(--ink-faint)', fontSize: 12 }}>
						Mention a character or place by name and they'll be added to the context automatically.
					</div>
				)}
				{codexInScope.map((entry, i) => (
					<div key={i} className="ctx-item">
						<div>
							<div className="name">{entry.split(':')[0]}</div>
							<div className="meta">{entry.split(':').slice(1).join(':').trim()}</div>
						</div>
						<button className="x"><X size={12} /></button>
					</div>
				))}
			</aside>

			{showPresetEditor && (
				<PresetEditor
					initial={activePreset}
					onSave={handleSavePreset}
					onClose={() => setShowPresetEditor(false)}
				/>
			)}
		</div>
	);
}

// Same envelope shape as services/aiProvider.ts's legacy path. Kept here so
// the chat view can build per-turn envelopes for multi-turn conversations.
function buildUserEnvelope(ctx: {
	projectTitle?: string;
	sceneTitle?: string;
	codexSummary?: string;
	userInstruction: string;
	prose: string;
}): string {
	const parts: string[] = [];
	if (ctx.projectTitle) { parts.push(`Project: ${ctx.projectTitle}`); }
	if (ctx.sceneTitle) { parts.push(`Scene: ${ctx.sceneTitle}`); }
	if (ctx.codexSummary) { parts.push(`Codex context:\n${ctx.codexSummary}`); }
	parts.push(`Instruction: ${ctx.userInstruction}`);
	if (ctx.prose && ctx.prose.trim().length > 0) {
		parts.push(`Prose:\n${ctx.prose}`);
	}
	return parts.join('\n\n');
}

function PresetEditor({ initial, onSave, onClose }: {
	initial: ChatPreset;
	onSave: (p: ChatPreset) => Promise<void>;
	onClose: () => void;
}) {
	const [label, setLabel] = React.useState(initial.custom ? initial.label : '');
	const [description, setDescription] = React.useState(initial.custom ? initial.description : '');
	const [injectScene, setInjectScene] = React.useState(initial.injectScene);
	const [injectRetrieval, setInjectRetrieval] = React.useState(initial.injectRetrieval);
	const [systemPrompt, setSystemPrompt] = React.useState(
		initial.systemOverride ?? passSystemPromptFn(initial.pass),
	);

	const save = async () => {
		const id = await askPrompt('Preset id (lowercase letters, digits, dashes only):', initial.custom ? initial.id : 'my-preset');
		if (!id) { return; }
		const slug = id.toLowerCase().replace(/[^a-z0-9-]/g, '-');
		await onSave({
			id: slug,
			label: label || slug,
			description: description || 'Custom preset.',
			pass: 'freeform',
			injectScene,
			injectRetrieval,
			systemOverride: systemPrompt.trim().length > 0 ? systemPrompt : undefined,
			custom: true,
		});
	};

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 640 }}>
				<div className="mh">
					<div className="label">Chat</div>
					<h2>{initial.custom ? `Edit "${initial.label}"` : 'New preset'}</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body" style={{ maxHeight: '60vh' }}>
					<div className="sub" style={{ marginBottom: 12 }}>
						A preset bundles a system prompt with whether to send the current scene or run retrieval. Saved to <code>.inkwell/chat-presets.json</code> in this project.
					</div>
					<label className="opt-row">
						<div style={{ flex: 1 }}><div>Label</div><div className="sub">What you'll see in the mode picker.</div></div>
						<input value={label} onChange={e => setLabel(e.target.value)} style={{ width: 260 }} placeholder="e.g. Beat suggester" />
					</label>
					<label className="opt-row">
						<div style={{ flex: 1 }}><div>Description</div><div className="sub">One-line hint shown under the picker.</div></div>
						<input value={description} onChange={e => setDescription(e.target.value)} style={{ width: 260 }} />
					</label>
					<label className="opt-row">
						<input type="checkbox" checked={injectScene} onChange={e => setInjectScene(e.target.checked)} />
						<div><div>Inject current scene</div><div className="sub">When a scene is open, send its full prose with every message.</div></div>
					</label>
					<label className="opt-row">
						<input type="checkbox" checked={injectRetrieval} onChange={e => setInjectRetrieval(e.target.checked)} />
						<div><div>Manuscript retrieval (when no scene)</div><div className="sub">When no scene is focused, retrieve the most relevant passages for the question.</div></div>
					</label>
					<div style={{ marginTop: 10 }}>
						<div>System prompt</div>
						<div className="sub" style={{ marginBottom: 6 }}>Edit freely. This becomes the role / instruction the model receives.</div>
						<textarea value={systemPrompt} onChange={e => setSystemPrompt(e.target.value)} rows={12} style={{ width: '100%', fontFamily: 'var(--mono)', fontSize: 12 }} />
					</div>
				</div>
				<div className="modal-footer">
					<div className="spacer" />
					<button className="btn" onClick={onClose}>Cancel</button>
					<button className="btn primary" onClick={save}>Save preset</button>
				</div>
			</div>
		</div>
	);
}
