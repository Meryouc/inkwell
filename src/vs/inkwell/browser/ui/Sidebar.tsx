/*---------------------------------------------------------------------------------------------
 *  Inkwell — sidebar.
 *
 *  Manuscript tab    (default): act → chapter → scene tree, drag-drop reorder,
 *                               right-click context menu for rename / delete / metadata.
 *  Worldbuilding tab          : characters, places, items, lore, factions, symbols,
 *                               and moral arguments. (Previously called "Codex".)
 *  Snippets tab               : pocket-capture entries from notes/inbox.md.
 *  Chats tab                  : persisted chat sessions on disk.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProject, useProjectContext, Codex } from '../state/ProjectContext.js';
import { useAppState } from './App.js';
import { Search, Caret, Person, Pin, Scroll, Spark, Book, Globe, Clip, Bubble } from './icons.js';

const TAB_ICONS: Record<SidebarTab, React.FC<{ size?: number }>> = {
	Manuscript: Book,
	Worldbuilding: Globe,
	Snippets: Clip,
	Chats: Bubble,
};
import { listChatSessions } from '../services/chatHistoryService.js';
import { prompt, confirm, alert as inkAlert } from './Dialogs.js';
import { CodexAiFillDialog } from './CodexAiFillDialog.js';
import { loadTemplates } from '../services/codexTemplates.js';
import type { FieldSpec } from '../services/codexTemplates.js';
import { parseFrontmatter, serializeFrontmatter, type Frontmatter } from '../services/frontmatter.js';

type SidebarTab = 'Manuscript' | 'Worldbuilding' | 'Snippets' | 'Chats';

const GROUP_ICONS: Record<string, React.FC<{ size?: number }>> = {
	Characters: Person,
	Locations: Pin,
	Items: Scroll,
	Lore: Spark,
	Factions: Spark,
};

export function Sidebar() {
	const project = useProject();
	const { state, openScene, openCodexEntry, setSidebarWidth } = useAppState();
	const { createCodexEntry, service, reload } = useProjectContext();
	const [tab, setTab] = React.useState<SidebarTab>(() => {
		try {
			const v = localStorage.getItem('inkwell.sidebarTab');
			if (v === 'Manuscript' || v === 'Worldbuilding' || v === 'Snippets' || v === 'Chats') { return v; }
		} catch { /* skip */ }
		return 'Manuscript';
	});
	React.useEffect(() => { try { localStorage.setItem('inkwell.sidebarTab', tab); } catch { /* skip */ } }, [tab]);
	const [collapsed, setCollapsed] = React.useState<Record<string, boolean>>({});
	const [actCollapsed, setActCollapsed] = React.useState<Record<string, boolean>>({});
	const [query, setQuery] = React.useState('');
	const [ctxMenu, setCtxMenu] = React.useState<{ x: number; y: number; kind: 'scene' | 'chapter' | 'act' | 'codex'; payload: any } | null>(null);
	const [aiCreateFor, setAiCreateFor] = React.useState<{ category: keyof Codex; label: string } | null>(null);
	const [aiCreateTemplate, setAiCreateTemplate] = React.useState<FieldSpec[]>([]);
	React.useEffect(() => {
		if (!aiCreateFor || !service) { return; }
		void loadTemplates(service).then(t => setAiCreateTemplate(t[aiCreateFor.category] ?? []));
	}, [aiCreateFor, service]);
	React.useEffect(() => {
		if (!ctxMenu) { return; }
		const onClick = () => setCtxMenu(null);
		window.addEventListener('mousedown', onClick);
		window.addEventListener('blur', onClick);
		return () => { window.removeEventListener('mousedown', onClick); window.removeEventListener('blur', onClick); };
	}, [ctxMenu]);

	const dragRef = React.useRef<{ startX: number; startWidth: number } | null>(null);
	const onResizeStart = React.useCallback((e: React.MouseEvent) => {
		dragRef.current = { startX: e.clientX, startWidth: state.sidebarWidth };
		const onMove = (ev: MouseEvent) => {
			if (!dragRef.current) { return; }
			const w = dragRef.current.startWidth + (ev.clientX - dragRef.current.startX);
			setSidebarWidth(w);
		};
		const onUp = () => {
			dragRef.current = null;
			window.removeEventListener('mousemove', onMove);
			window.removeEventListener('mouseup', onUp);
		};
		window.addEventListener('mousemove', onMove);
		window.addEventListener('mouseup', onUp);
		e.preventDefault();
	}, [state.sidebarWidth, setSidebarWidth]);

	if (!project) { return null; }

	const toggleGroup = (g: string) => setCollapsed(c => ({ ...c, [g]: !c[g] }));
	const toggleAct = (a: string) => setActCollapsed(c => ({ ...c, [a]: !c[a] }));

	const codexGroups: { name: string; category: keyof Codex; items: typeof project.codex.characters }[] = [
		{ name: 'Characters', category: 'characters', items: project.codex.characters },
		{ name: 'Locations', category: 'places', items: project.codex.places },
		{ name: 'Items', category: 'items', items: project.codex.items },
		{ name: 'Lore', category: 'lore', items: project.codex.lore },
		{ name: 'Factions', category: 'factions', items: project.codex.factions },
		{ name: 'Symbols', category: 'symbols', items: project.codex.symbols },
		{ name: 'Moral arguments', category: 'arguments', items: project.codex.arguments },
	];

	const totalScenes = project.manuscript.reduce(
		(n, a) => n + a.chapters.reduce((m, c) => m + c.scenes.length, 0),
		0,
	);

	const matches = (s: string) => !query.trim() || s.toLowerCase().includes(query.toLowerCase());

	const handleAddCodex = async (g: { category: keyof Codex; name: string }) => {
		const name = await prompt(`New ${g.name.toLowerCase()} name?`);
		if (!name) { return; }
		const path = await createCodexEntry(g.category, name);
		openCodexEntry({ path, category: g.category });
	};

	// HTML5 drag-drop in the manuscript tab — drag a scene onto another scene
	// to reorder, or onto a chapter row to move the scene into that chapter.
	const dragScene = React.useRef<{ scenePath: string; fromChapterDir: string } | null>(null);
	const onSceneDragStart = (e: React.DragEvent, sc: { path: string }, chapterDir: string) => {
		dragScene.current = { scenePath: sc.path, fromChapterDir: chapterDir };
		e.dataTransfer.effectAllowed = 'move';
	};
	const onSceneDragOver = (e: React.DragEvent) => {
		if (dragScene.current) { e.preventDefault(); }
	};
	const onSceneDrop = async (e: React.DragEvent, onto: { kind: 'scene' | 'chapter'; chapterDir: string; before?: string | null }) => {
		e.preventDefault();
		const payload = dragScene.current;
		dragScene.current = null;
		if (!payload || !service) { return; }
		try {
			const fa = service.adapter;
			const { parseFrontmatter, serializeFrontmatter } = await import('../services/frontmatter.js');
			if (payload.fromChapterDir !== onto.chapterDir) {
				// Cross-chapter move: refuse collisions, set a stable order, then rename.
				const base = fa.basename(payload.scenePath);
				const target = fa.join(onto.chapterDir, base);
				if (await fa.exists(target)) {
					await inkAlert(`Cannot move "${base}": the target chapter already contains a file with that name.`);
					return;
				}
				const raw = await fa.readText(payload.scenePath);
				const { frontmatter, body } = parseFrontmatter(raw);
				const entries = (await fa.listEntries(onto.chapterDir)).filter(f => f.endsWith('.md'));
				let maxOrder = 0;
				for (const entry of entries) {
					try {
						const parsed = parseFrontmatter(await fa.readText(fa.join(onto.chapterDir, entry)));
						maxOrder = Math.max(maxOrder, Number(parsed.frontmatter.order) || 0);
					} catch { /* leave malformed target files in place */ }
				}
				await fa.writeText(payload.scenePath, serializeFrontmatter({ ...frontmatter, order: maxOrder + 1 }, body));
				await fa.rename(payload.scenePath, target);
				await reload();
			} else if (onto.before) {
				// Same-chapter reorder: rewrite the `order:` frontmatter of every scene in that chapter.
				const entries = (await fa.listEntries(onto.chapterDir)).filter(f => f.endsWith('.md'));
				const records = await Promise.all(entries.map(async f => {
					const p = fa.join(onto.chapterDir, f);
					const raw = await fa.readText(p);
					const parsed = parseFrontmatter(raw);
					return { p, raw, order: Number(parsed.frontmatter.order) || 0 };
				}));
				records.sort((a, b) => a.order - b.order);
				const without = records.filter(r => r.p !== payload.scenePath);
				const dragged = records.find(r => r.p === payload.scenePath);
				if (!dragged) { return; }
				const targetIdx = without.findIndex(r => r.p === onto.before);
				if (targetIdx < 0) { return; }
				without.splice(targetIdx, 0, dragged);
				for (let i = 0; i < without.length; i++) {
					const r = without[i];
					const { frontmatter, body } = parseFrontmatter(r.raw);
					await fa.writeText(r.p, serializeFrontmatter({ ...frontmatter, order: i + 1 }, body));
				}
				await reload();
			}
		} catch (e2) { console.error('sidebar drop', e2); }
	};

	const renameScene = async (scenePath: string, currentTitle: string) => {
		const next = await prompt('New scene title?', currentTitle);
		if (!next || next === currentTitle || !service) { return; }
		try {
			const fa = service.adapter;
			const raw = await fa.readText(scenePath);
			const { parseFrontmatter, serializeFrontmatter } = await import('../services/frontmatter.js');
			const { frontmatter, body } = parseFrontmatter(raw);
			await fa.writeText(scenePath, serializeFrontmatter({ ...frontmatter, title: next }, body));
			await reload();
		} catch (e) { console.error('renameScene', e); }
	};

	const deleteScene = async (scenePath: string, title: string) => {
		if (!await confirm(`Move scene "${title}" to Trash? It can be recovered from the project .inkwell/trash folder.`, { confirmLabel: 'Move to Trash', danger: true })) { return; }
		if (!service) { return; }
		try { await service.deleteFile(scenePath); await reload(); }
		catch (e) { console.error('deleteScene', e); }
	};

	const renameCodexEntry = async (path: string, currentName: string, category: keyof Codex) => {
		const next = await prompt('New name?', currentName);
		if (!next || next === currentName || !service) { return; }
		try {
			const fa = service.adapter;
			const raw = await fa.readText(path);
			const { parseFrontmatter, serializeFrontmatter } = await import('../services/frontmatter.js');
			const { frontmatter, body } = parseFrontmatter(raw);
			await fa.writeText(path, serializeFrontmatter({ ...frontmatter, name: next }, body));
			await reload();
		} catch (e) { console.error('renameCodexEntry', e); }
	};

	const deleteCodexEntry = async (path: string, name: string) => {
		if (!await confirm(`Move "${name}" to Trash? It can be recovered from the project .inkwell/trash folder.`, { confirmLabel: 'Move to Trash', danger: true })) { return; }
		if (!service) { return; }
		try { await service.deleteFile(path); await reload(); }
		catch (e) { console.error('deleteCodexEntry', e); }
	};

	return (
		<aside className="sidebar">
			<div className="sb-tabs">
				{(['Manuscript', 'Worldbuilding', 'Snippets', 'Chats'] as SidebarTab[]).map(t => {
					const Glyph = TAB_ICONS[t];
					return (
						<button key={t}
							className={'sb-tab' + (tab === t ? ' active' : '')}
							onClick={() => setTab(t)}
							title={t}>
							<Glyph size={12} />
							<span>{t}</span>
						</button>
					);
				})}
			</div>

			<div className="sb-search">
				<Search size={12} />
				<input
					placeholder={
						tab === 'Manuscript' ? 'Search scenes…'
							: tab === 'Worldbuilding' ? 'Search entries…'
								: tab === 'Snippets' ? 'Search snippets…'
									: 'Search conversations…'
					}
					value={query}
					onChange={e => setQuery(e.target.value)}
				/>
			</div>

			<div className="sb-scroll">
				{tab === 'Manuscript' && (
					<>
						<div className="sb-tree-h">
							<span>Manuscript</span>
							<span className="count" style={{ marginLeft: 'auto' }}>{totalScenes} scene{totalScenes === 1 ? '' : 's'}</span>
						</div>
						{project.manuscript.length === 0 && (
							<div style={{ padding: 16, color: 'var(--ink-mute)', fontStyle: 'italic', fontFamily: 'var(--serif)', fontSize: 13 }}>
								Empty manuscript. Open Plan to add a scene or chapter.
							</div>
						)}
						{project.manuscript.map(act => {
							const aOpen = !actCollapsed[act.id];
							// An implicit act (synthesized from a flat or chapter-only
							// layout) is hidden — chapters render at the top level so
							// authors who don't think in acts don't see one imposed.
							const hideActHeader = act.isImplicit === true;
							const showSingleImplicitChapter = hideActHeader
								&& act.chapters.length === 1
								&& act.chapters[0].id === 'manuscript';
							const renderChapter = (ch: typeof act.chapters[number]) => (
								<React.Fragment key={ch.id}>
									{!showSingleImplicitChapter && (
										<div
											className="sb-tree-chapter"
											onContextMenu={e => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, kind: 'chapter', payload: ch }); }}
											onDragOver={onSceneDragOver}
											onDrop={e => onSceneDrop(e, { kind: 'chapter', chapterDir: ch.dir })}
										>
											{ch.title}
										</div>
									)}
									{ch.scenes.filter(sc => matches(sc.title) || matches(sc.summary)).map(sc => (
										<div key={sc.path}
											className={'sb-tree-scene' + (state.currentScenePath === sc.path ? ' active' : '') + ' status-' + sc.status}
											onClick={() => openScene(sc.path)}
											onContextMenu={e => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, kind: 'scene', payload: sc }); }}
											draggable
											onDragStart={e => onSceneDragStart(e, sc, ch.dir)}
											onDragOver={onSceneDragOver}
											onDrop={e => onSceneDrop(e, { kind: 'scene', chapterDir: ch.dir, before: sc.path })}
											title={`${sc.title}${sc.status ? ` · ${sc.status}` : ''}${sc.summary ? `\n\n${sc.summary}` : ''}`}>
											<span className="dot" />
											<span className="t">{sc.title}</span>
										</div>
									))}
								</React.Fragment>
							);
							if (hideActHeader) {
								return <div className="sb-tree-node" key={act.id}>{act.chapters.map(renderChapter)}</div>;
							}
							return (
								<div className="sb-tree-node" key={act.id}>
									<div
										className={'sb-tree-act' + (aOpen ? '' : ' collapsed')}
										onClick={() => toggleAct(act.id)}
										onContextMenu={e => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, kind: 'act', payload: act }); }}
									>
										<span className="twirl"><Caret /></span>
										<span>{act.title}</span>
									</div>
									{aOpen && act.chapters.map(renderChapter)}
								</div>
							);
						})}
					</>
				)}

				{tab === 'Worldbuilding' && (
					<>
						{codexGroups.map(g => {
							const Glyph = GROUP_ICONS[g.name] || Spark;
							const open = !collapsed[g.name];
							const visible = g.items.filter(it => matches(it.name) || matches(it.subtitle ?? ''));
							return (
								<div className="sb-group" key={g.name}>
									<div className={'sb-group-h' + (open ? '' : ' collapsed')} onClick={() => toggleGroup(g.name)}>
										<span className="twirl"><Caret /></span>
										<span>{g.name}</span>
										<span className="count">{visible.length}</span>
										<span className="ai-plus" onClick={e => { e.stopPropagation(); setAiCreateFor({ category: g.category, label: g.name }); }} title={`New ${g.name.toLowerCase()} entry — fill with AI`}>✨</span>
										<span className="plus" onClick={e => { e.stopPropagation(); handleAddCodex({ category: g.category, name: g.name }); }} title={`Add ${g.name.toLowerCase()}`}>+</span>
									</div>
									{open && visible.map(it => (
										<div key={it.path}
											className="sb-entry"
											onClick={() => openCodexEntry({ path: it.path, category: g.category })}
											onContextMenu={e => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, kind: 'codex', payload: { ...it, category: g.category } }); }}
											title={it.subtitle ?? it.name}>
											<span className="ico"><Glyph size={13} /></span>
											<span className="name">{it.name}</span>
											{it.role && <span className="role">{it.role}</span>}
										</div>
									))}
								</div>
							);
						})}
					</>
				)}

				{tab === 'Snippets' && <SnippetsPanel query={query} />}
				{tab === 'Chats' && <ChatsPanel query={query} />}
			</div>

			{ctxMenu && (
				<div className="sb-ctx-menu" style={{ left: ctxMenu.x, top: ctxMenu.y }} onMouseDown={e => e.stopPropagation()}>
					{ctxMenu.kind === 'scene' && (
						<>
							<button onClick={() => { openScene(ctxMenu.payload.path); setCtxMenu(null); }}>Open</button>
							<button onClick={() => { renameScene(ctxMenu.payload.path, ctxMenu.payload.title); setCtxMenu(null); }}>Rename…</button>
							<button onClick={() => { deleteScene(ctxMenu.payload.path, ctxMenu.payload.title); setCtxMenu(null); }} className="danger">Delete</button>
						</>
					)}
					{ctxMenu.kind === 'codex' && (
						<>
							<button onClick={() => { openCodexEntry({ path: ctxMenu.payload.path, category: ctxMenu.payload.category }); setCtxMenu(null); }}>Open</button>
							<button onClick={() => { renameCodexEntry(ctxMenu.payload.path, ctxMenu.payload.name, ctxMenu.payload.category); setCtxMenu(null); }}>Rename…</button>
							<button onClick={() => { deleteCodexEntry(ctxMenu.payload.path, ctxMenu.payload.name); setCtxMenu(null); }} className="danger">Delete</button>
						</>
					)}
					{ctxMenu.kind === 'chapter' && (
						<div style={{ padding: '6px 12px', color: 'var(--ink-mute)', fontStyle: 'italic', fontSize: 12 }}>Chapter actions live in Plan view.</div>
					)}
					{ctxMenu.kind === 'act' && (
						<div style={{ padding: '6px 12px', color: 'var(--ink-mute)', fontStyle: 'italic', fontSize: 12 }}>Act actions live in Plan view.</div>
					)}
				</div>
			)}

			<div className="sidebar-resize" onMouseDown={onResizeStart} title="Drag to resize sidebar" />

			{aiCreateFor && (
				<CodexAiFillDialog
					category={aiCreateFor.category}
					template={aiCreateTemplate}
					currentValues={{}}
					currentName=""
					currentBiography=""
					createMode
					onClose={() => setAiCreateFor(null)}
					onApply={async ({ values: next, biography: bio, name: newName }) => {
						if (!service) { return; }
						if (!newName || !newName.trim()) {
							console.warn('AI create: model did not return a name; aborting');
							return;
						}
						try {
							// Create the entry with the proposed name, then read it back,
							// merge the proposed values into its frontmatter + biography,
							// and write the result. Reload to pick up the new entry.
							const path = await createCodexEntry(aiCreateFor.category, newName.trim());
							const fa = service.adapter;
							const raw = await fa.readText(path);
							const { frontmatter, body } = parseFrontmatter(raw);
							const fm: Frontmatter = { ...frontmatter };
							fm.name = newName.trim();
							for (const [k, v] of Object.entries(next)) {
								if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) { continue; }
								fm[k] = v;
							}
							const nextBody = bio && bio.trim().length > 0 ? bio.trim() + '\n' : body;
							await fa.writeText(path, serializeFrontmatter(fm, nextBody));
							await reload();
							openCodexEntry({ path, category: aiCreateFor.category });
						} catch (e) {
							console.error('AI create-codex failed', e);
						}
					}}
				/>
			)}
		</aside>
	);
}

function SnippetsPanel({ query }: { query: string }) {
	const { service } = useProjectContext();
	const [items, setItems] = React.useState<Array<{ when: string; text: string }>>([]);
	const [loading, setLoading] = React.useState(true);

	const refresh = React.useCallback(async () => {
		if (!service) { setLoading(false); return; }
		setItems(await service.readInbox());
		setLoading(false);
	}, [service]);

	React.useEffect(() => { refresh(); }, [refresh]);

	const filtered = query.trim()
		? items.filter(s => s.text.toLowerCase().includes(query.toLowerCase()))
		: items;

	if (loading) { return <div style={{ padding: 16, color: 'var(--ink-faint)' }}>Loading…</div>; }
	if (filtered.length === 0) {
		return (
			<div style={{ padding: 16 }}>
				<p style={{ color: 'var(--ink-mute)', fontStyle: 'italic', fontFamily: 'var(--serif)', fontSize: 13 }}>
					No snippets {query ? 'match your search' : 'yet'}.
				</p>
				<p style={{ color: 'var(--ink-faint)', fontFamily: 'var(--serif)', fontSize: 12.5 }}>
					Press <span className="kbd">⌃⇧I</span> from anywhere to capture a fragment.
					Snippets land in <code>notes/inbox.md</code> of the open project.
				</p>
				<button className="btn" onClick={refresh}>Reload</button>
			</div>
		);
	}

	const onDragStart = (e: React.DragEvent, text: string) => {
		e.dataTransfer.setData('text/plain', text);
		e.dataTransfer.effectAllowed = 'copy';
	};

	return (
		<div style={{ padding: 16 }}>
			{filtered.map((s, i) => (
				<div key={i}
					draggable
					onDragStart={e => onDragStart(e, s.text)}
					title="Drag into the editor to insert"
					style={{
						borderBottom: '1px solid var(--rule)',
						padding: '10px 0',
						fontFamily: 'var(--serif)',
						cursor: 'grab',
					}}>
					<div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'var(--gold-deep)' }}>
						{when(s.when)}
					</div>
					<div style={{ fontSize: 13, color: 'var(--ink-soft)', fontStyle: 'italic', marginTop: 4, lineHeight: 1.45 }}>
						{s.text}
					</div>
				</div>
			))}
		</div>
	);
}

function ChatsPanel({ query }: { query: string }) {
	const { service } = useProjectContext();
	const [items, setItems] = React.useState<Array<{ id: string; title: string; updatedAt: string; turnCount: number }>>([]);
	const [loading, setLoading] = React.useState(true);

	React.useEffect(() => {
		if (!service) { setLoading(false); return; }
		listChatSessions(service).then(s => { setItems(s); setLoading(false); });
	}, [service]);

	if (loading) { return <div style={{ padding: 16, color: 'var(--ink-faint)' }}>Loading…</div>; }

	const filtered = query.trim()
		? items.filter(s => s.title.toLowerCase().includes(query.toLowerCase()))
		: items;

	if (filtered.length === 0) {
		return (
			<div style={{ padding: 16 }}>
				<p style={{ color: 'var(--ink-mute)', fontStyle: 'italic', fontFamily: 'var(--serif)', fontSize: 13 }}>
					No saved conversations {query ? 'match' : 'yet'}.
				</p>
				<p style={{ color: 'var(--ink-faint)', fontFamily: 'var(--serif)', fontSize: 12.5 }}>
					Open the Chat mode and start a conversation. Sessions persist under <code>.inkwell/chats/</code>.
				</p>
			</div>
		);
	}

	return (
		<div style={{ padding: 16 }}>
			{filtered.map(c => (
				<div key={c.id} style={{
					borderBottom: '1px solid var(--rule)',
					padding: '10px 0',
					fontFamily: 'var(--serif)',
					cursor: 'pointer',
				}}>
					<div style={{ fontSize: 14, color: 'var(--ink)' }}>{c.title}</div>
					<div style={{ fontSize: 10, color: 'var(--ink-mute)', letterSpacing: '0.06em', textTransform: 'uppercase', marginTop: 4, fontFamily: 'var(--sans)' }}>
						{when(c.updatedAt)} · {c.turnCount} turn{c.turnCount === 1 ? '' : 's'}
					</div>
				</div>
			))}
		</div>
	);
}

function when(iso: string): string {
	try {
		const t = new Date(iso);
		const diff = Date.now() - t.getTime();
		const h = diff / 3_600_000;
		if (h < 1) { return 'just now'; }
		if (h < 24) { return `${Math.round(h)}h ago`; }
		const d = h / 24;
		if (d < 30) { return `${Math.round(d)}d ago`; }
		return t.toLocaleDateString();
	} catch { return iso; }
}
