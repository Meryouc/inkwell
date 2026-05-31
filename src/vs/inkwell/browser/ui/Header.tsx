/*---------------------------------------------------------------------------------------------
 *  Inkwell — top bar with animated mode indicator + project menu dropdown.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useAppState, Mode } from './App.js';
import { useProject, useProjectContext } from '../state/ProjectContext.js';
import { getInkwellBridge } from '../services/inkwellBridge.js';
import { getDefaultFileAdapter } from '../services/fileAdapter.js';
import { convertFolderToProject } from '../services/importers.js';
import { Nib, Settings, Caret, Comments, ModePlan, ModeWrite, ModeEdit } from './icons.js';
import { alert as inkAlert } from './Dialogs.js';

const MODE_ICONS: Record<Mode, React.FC<{ size?: number }>> = {
	Plan: ModePlan,
	Write: ModeWrite,
	Edit: ModeEdit,
};
import { prompt, confirm } from './Dialogs.js';

const MODES: Mode[] = ['Plan', 'Write', 'Edit'];

export function Header() {
	const project = useProject();
	const { state, setMode, toggleSidebar, toggleChat } = useAppState();

	const containerRef = React.useRef<HTMLDivElement>(null);
	const btnRefs = React.useRef<{ [k: string]: HTMLButtonElement | null }>({});
	const [indicator, setIndicator] = React.useState({ left: 0, width: 0 });

	React.useLayoutEffect(() => {
		const btn = btnRefs.current[state.mode];
		const container = containerRef.current;
		if (!btn || !container) { return; }
		const b = btn.getBoundingClientRect();
		const c = container.getBoundingClientRect();
		setIndicator({ left: b.left - c.left, width: b.width });
	}, [state.mode]);

	return (
		<div className="topbar">
			<div className="tb-left">
				<button
					className="tb-icon-btn tb-sidebar-toggle"
					onClick={toggleSidebar}
					title={state.sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
					aria-label="Toggle sidebar"
				>
					<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
						<rect x="1" y="2" width="12" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
						<line x1="5" y1="2.5" x2="5" y2="11.5" stroke="currentColor" strokeWidth="1.2" />
					</svg>
				</button>
				<ProjectMenu projectTitle={project?.title ?? 'Inkwell'} />
				<BookSwitcher />
			</div>

			<div className="tb-modes" ref={containerRef}>
				<div className="tb-mode-indicator" style={{ left: indicator.left, width: indicator.width }} />
				{MODES.map(m => {
					const Glyph = MODE_ICONS[m];
					return (
						<button
							key={m}
							ref={el => { btnRefs.current[m] = el; }}
							className={'tb-mode' + (state.mode === m ? ' active' : '')}
							onClick={() => setMode(m)}
						>
							<Glyph size={13} />
							<span>{m}</span>
						</button>
					);
				})}
			</div>

			<div className="tb-right">
				<button
					className={'tb-icon-btn tb-chat-toggle' + (state.chatOpen ? ' on' : '')}
					onClick={toggleChat}
					title="Ask the workshop (chat)"
					aria-label="Toggle chat"
				>
					<Comments size={14} />
				</button>
			</div>
		</div>
	);
}


function ProjectMenu({ projectTitle }: { projectTitle: string }) {
	const { closeProject, openProject } = useProjectContext();
	const { openDialog } = useAppState();
	const [open, setOpen] = React.useState(false);
	const wrapRef = React.useRef<HTMLDivElement>(null);

	React.useEffect(() => {
		if (!open) { return; }
		const onClick = (e: MouseEvent) => {
			if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) { setOpen(false); }
		};
		window.addEventListener('mousedown', onClick);
		return () => window.removeEventListener('mousedown', onClick);
	}, [open]);

	const handleOpenFolder = async () => {
		setOpen(false);
		const bridge = getInkwellBridge();
		const res = await bridge.openFolder();
		if (!res.canceled && res.filePaths[0]) {
			// Direct switch — no closeProject(), no reload. openProject's own
			// loading-state covers the transition. The previous code did
			// closeProject + setTimeout + window.location.reload which made
			// the Welcome screen flash between the two states.
			await openProject(res.filePaths[0]);
		}
	};

	const handleNew = async () => {
		setOpen(false);
		const bridge = getInkwellBridge();
		const res = await bridge.newProject();
		if (!res.canceled && res.path) {
			await openProject(res.path);
		}
	};

	const handleImportFolder = async () => {
		setOpen(false);
		try {
			const res = await getInkwellBridge().openFolder();
			if (res.canceled || !res.filePaths[0]) { return; }
			const out = await convertFolderToProject(getDefaultFileAdapter(), res.filePaths[0]);
			await openProject(out.root);
			if (!out.alreadyProject) {
				await inkAlert(`Imported ${out.imported} file${out.imported === 1 ? '' : 's'} as a flat manuscript. Originals moved to .inkwell/trash.`);
			}
		} catch (e) {
			console.error('import-folder', e);
			await inkAlert(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
		}
	};

	const handleClose = () => { setOpen(false); closeProject(); };

	return (
		<div ref={wrapRef} style={{ position: 'relative' }}>
			<button className="tb-brand" onClick={() => setOpen(o => !o)} aria-expanded={open}>
				<span className="nib"><Nib size={18} /></span>
				<span className="title">{projectTitle}</span>
				<span className="caret"><Caret /></span>
			</button>
			{open && (
				<div className="tb-brand-menu" role="menu">
					<button className="tb-menu-item" onClick={handleNew}>New manuscript</button>
					<button className="tb-menu-item" onClick={handleOpenFolder}>Open manuscript</button>
					<button className="tb-menu-item" onClick={handleImportFolder} title="Import a folder of .md, .markdown, .txt or .rtf files as a new manuscript">Import folder</button>
					<div className="tb-menu-sep" />
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('settings'); }}>
						<Settings size={12} /> Settings
					</button>
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('spine'); }}>Story spine</button>
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('argument'); }}>Story argument</button>
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('stats'); }}>Revision desk & writing record</button>
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('fixme'); }}>Things to fix</button>
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('codex-sync'); }}>Worldbuilding sync</button>
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('cuts'); }}>Cut-scene freezer</button>
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('trash'); }}>Trash &amp; restore</button>
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('beta-reader'); }}>Beta-reader package</button>
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('submissions'); }}>Querying log</button>
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('export'); }}>Export</button>
					<div className="tb-menu-sep" />
					<SeriesMenuItems onPick={() => setOpen(false)} />
					<div className="tb-menu-sep" />
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('about'); }}>About Inkwell</button>
					<button className="tb-menu-item" onClick={() => { setOpen(false); openDialog('shortcuts'); }}>Keyboard shortcuts</button>
					<button className="tb-menu-item" onClick={handleClose}>Close manuscript</button>
				</div>
			)}
		</div>
	);
}

function SeriesMenuItems({ onPick }: { onPick: () => void }) {
	const { project, promoteToSeries, createBook } = useProjectContext();
	if (!project) { return null; }
	const handlePromote = async () => {
		onPick();
		if (!await confirm(
			`Convert this project into a series? Your existing manuscript moves into "books/01-…/" and the codex stays at the project root, shared by every book.`,
			{ confirmLabel: 'Promote to series' },
		)) { return; }
		const firstTitle = await prompt('First book title?', project.title);
		if (!firstTitle) { return; }
		try { await promoteToSeries(firstTitle); }
		catch (e) { console.error('promote-to-series', e); }
	};
	const handleNewBook = async () => {
		onPick();
		const next = (project.books?.length ?? 0) + 1;
		const title = await prompt('New book title?', `Book ${next}`);
		if (!title) { return; }
		try { await createBook(title); }
		catch (e) { console.error('createBook', e); }
	};
	return (
		<>
			{!project.series && (
				<button className="tb-menu-item" onClick={handlePromote} title="Convert this single-book project into a multi-book series">
					Promote to series
				</button>
			)}
			{project.series && (
				<button className="tb-menu-item" onClick={handleNewBook} title="Add another book to this series">
					+ New book in series
				</button>
			)}
		</>
	);
}

function BookSwitcher() {
	const { project, switchActiveBook } = useProjectContext();
	const [open, setOpen] = React.useState(false);
	const wrapRef = React.useRef<HTMLDivElement>(null);

	React.useEffect(() => {
		if (!open) { return; }
		const onClick = (e: MouseEvent) => {
			if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) { setOpen(false); }
		};
		window.addEventListener('mousedown', onClick);
		return () => window.removeEventListener('mousedown', onClick);
	}, [open]);

	if (!project?.series || !project.books?.length) { return null; }
	const active = project.books.find(b => b.id === project.activeBookId) ?? project.books[0];

	return (
		<div ref={wrapRef} className="tb-book-switcher">
			<button className="tb-book-pill" onClick={() => setOpen(o => !o)} aria-expanded={open} title="Switch book in series">
				<span className="num">{String(active.number).padStart(2, '0')}</span>
				<span className="t">{active.title}</span>
				<span className="caret"><Caret /></span>
			</button>
			{open && (
				<div className="tb-book-menu" role="menu">
					{project.books.map(b => (
						<button
							key={b.id}
							className={'tb-book-menu-item' + (b.id === active.id ? ' on' : '')}
							onClick={() => { setOpen(false); void switchActiveBook(b.id); }}
						>
							<span className="num">{String(b.number).padStart(2, '0')}</span>
							<span className="t">{b.title}</span>
							{b.subtitle && <span className="sub">{b.subtitle}</span>}
						</button>
					))}
				</div>
			)}
		</div>
	);
}
