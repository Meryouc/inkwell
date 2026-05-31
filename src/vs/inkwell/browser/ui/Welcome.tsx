/*---------------------------------------------------------------------------------------------
 *  Inkwell — welcome screen (M16).
 *
 *  Recent list (~/.inkwell/recent.json), markdown-folder import (any folder of
 *  .md files becomes a project), and writing-day heatmap.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext, readRecent, RecentEntry } from '../state/ProjectContext.js';
import { getInkwellBridge } from '../services/inkwellBridge.js';
import { getDefaultFileAdapter } from '../services/fileAdapter.js';
import { useWritingSession } from '../state/WritingSession.js';
import { importScrivener, convertFolderToProject } from '../services/importers.js';
import { confirm, alert as inkAlert } from './Dialogs.js';

const QUOTES = [
	{ q: 'There is nothing to writing. All you do is sit down at a typewriter and bleed.', a: 'Hemingway' },
	{ q: 'You can\'t wait for inspiration. You have to go after it with a club.', a: 'Jack London' },
	{ q: 'The first draft is just you telling yourself the story.', a: 'Terry Pratchett' },
	{ q: 'Write what should not be forgotten.', a: 'Isabel Allende' },
	{ q: 'I write only when inspiration strikes. Fortunately it strikes every morning at nine o\'clock sharp.', a: 'W. Somerset Maugham' },
	{ q: 'A professional writer is an amateur who didn\'t quit.', a: 'Richard Bach' },
	{ q: 'The waste basket is a writer\'s best friend.', a: 'Isaac Bashevis Singer' },
];

export function Welcome() {
	const [quote] = React.useState(() => QUOTES[Math.floor(Math.random() * QUOTES.length)]);
	const { openProject } = useProjectContext();
	const session = useWritingSession();
	const [busy, setBusy] = React.useState(false);
	const [err, setErr] = React.useState<string | null>(null);
	const [diag, setDiag] = React.useState<string>('checking…');
	const [recent, setRecent] = React.useState<RecentEntry[]>([]);

	React.useEffect(() => {
		const native = (window as unknown as { inkwellNative?: unknown }).inkwellNative;
		if (!native) {
			setDiag('window.inkwellNative is UNDEFINED — preload did not load');
			return;
		}
		setDiag('bridge present, probing IPC…');
		getInkwellBridge().getEnv().then(env => {
			setDiag(`bridge OK · platform=${env.PLATFORM ?? '?'}`);
		}).catch(e => {
			setDiag('bridge present but IPC threw: ' + (e instanceof Error ? e.message : String(e)));
		});
		readRecent().then(setRecent);
	}, []);

	const handleOpen = async () => {
		setBusy(true); setErr(null);
		try {
			const res = await getInkwellBridge().openFolder();
			if (!res.canceled && res.filePaths[0]) {
				await openProject(res.filePaths[0]);
			}
		} catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
		finally { setBusy(false); }
	};

	const handleNew = async () => {
		setBusy(true); setErr(null);
		try {
			const res = await getInkwellBridge().newProject();
			if (!res.canceled && res.path) {
				await openProject(res.path);
			}
		} catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
		finally { setBusy(false); }
	};

	const handleImportMarkdownFolder = async () => {
		setBusy(true); setErr(null);
		try {
			const res = await getInkwellBridge().openFolder();
			if (res.canceled || !res.filePaths[0]) { setBusy(false); return; }
			const folder = res.filePaths[0];
			const out = await convertFolderToProject(getDefaultFileAdapter(), folder);
			await openProject(out.root);
		} catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
		finally { setBusy(false); }
	};

	const handleImportScrivener = async () => {
		setBusy(true); setErr(null);
		try {
			const res = await getInkwellBridge().openFolder();
			if (res.canceled || !res.filePaths[0]) { setBusy(false); return; }
			const scrivFolder = res.filePaths[0];
			if (!scrivFolder.toLowerCase().endsWith('.scriv') && !scrivFolder.toLowerCase().includes('.scriv')) {
				if (!await confirm('That folder doesn\'t look like a .scriv bundle. Try anyway?', { confirmLabel: 'Try anyway' })) { setBusy(false); return; }
			}
			// Ask user where to put the imported project.
			const newRes = await getInkwellBridge().newProject(getInkwellBridge as never);
			if (newRes.canceled || !newRes.path) { setBusy(false); return; }
			const { scenes } = await importScrivener(getDefaultFileAdapter(), scrivFolder, newRes.path);
			await openProject(newRes.path);
			await inkAlert(`Imported ${scenes} scene${scenes === 1 ? '' : 's'} from Scrivener.`);
		} catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
		finally { setBusy(false); }
	};

	return (
		<div className="welcome">
			<div className="welcome-card">
				<div className="nib-big">
					<svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
						<path d="M20 4 C 16 4, 8 8, 5 14 L 4 18 L 4.5 19.5 L 6 20 L 10 19 C 16 16, 20 8, 20 4 Z" />
						<path d="M5.5 16.5 L 9 13" />
					</svg>
				</div>
				<h1>Inkwell</h1>
				<div className="subtitle">A writing environment for novelists</div>

				<div className="actions">
					<button className="btn primary" disabled={busy} onClick={handleNew}>
						{busy ? 'Working…' : 'Start a new manuscript'}
					</button>
					<button className="btn" disabled={busy} onClick={handleOpen}>
						{busy ? 'Working…' : 'Open an existing manuscript'}
					</button>
				</div>

				{err && (
					<div style={{ marginTop: 16, color: 'var(--warn-red)', fontFamily: 'var(--mono)', fontSize: 11, textAlign: 'left', padding: 12, background: 'var(--paper-deep)', borderRadius: 4 }}>
						<strong>Error:</strong> {err}
					</div>
				)}

				<div style={{ marginTop: 14, color: 'var(--ink-faint)', fontFamily: 'var(--mono)', fontSize: 10, textAlign: 'center' }}>
					{diag}
				</div>

				{recent.length > 0 && (
					<div className="recent">
						<div className="recent-h">Recent</div>
						{recent.slice(0, 5).map(r => (
							<div key={r.path} className="recent-item" onClick={() => openProject(r.path)}>
								<span className="name">{r.title}</span>
								<span className="meta">{r.path}</span>
								<span className="when">{ago(r.opened)}</span>
							</div>
						))}
					</div>
				)}

				<div className="import-link">
					<a href="#" onClick={e => { e.preventDefault(); handleImportMarkdownFolder(); }}>
						Import a folder (.md, .markdown, .txt, .rtf)
					</a>
					&nbsp;·&nbsp;
					<a href="#" onClick={e => { e.preventDefault(); handleImportScrivener(); }}>
						Import a Scrivener (.scriv) bundle
					</a>
				</div>

				{session.activity && Object.keys(session.activity).length > 0 && (
					<div className="welcome-stats">
						<div className="ws-label">Writing days · streak {session.streak}</div>
						<MiniHeatmap activity={session.activity} dailyGoal={session.dailyGoal} />
					</div>
				)}
			</div>

			<div className="quote" style={{ position: 'fixed', bottom: 32, left: '50%', transform: 'translateX(-50%)' }}>
				<em>"{quote.q}"</em> — {quote.a}
			</div>
		</div>
	);
}

function MiniHeatmap({ activity, dailyGoal }: { activity: Record<string, { words: number; minutes: number }>; dailyGoal: number }) {
	const weeks = 12;
	const today = new Date();
	const grouped: Array<Array<{ key: string; words: number }>> = [];
	for (let w = 0; w < weeks; w++) {
		const week: Array<{ key: string; words: number }> = [];
		for (let d = 0; d < 7; d++) {
			const date = new Date(today);
			date.setDate(today.getDate() - ((weeks - 1 - w) * 7 + (6 - d)));
			const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
			week.push({ key, words: activity[key]?.words ?? 0 });
		}
		grouped.push(week);
	}
	const lvl = (w: number) => {
		if (w === 0) { return 0; }
		if (w < dailyGoal * 0.3) { return 1; }
		if (w < dailyGoal * 0.7) { return 2; }
		if (w < dailyGoal) { return 3; }
		return 4;
	};
	return (
		<div className="heatmap heatmap-mini">
			{grouped.map((week, i) => (
				<div key={i} className="heatmap-col">
					{week.map(c => (
						<div key={c.key} className={'heatmap-cell lvl-' + lvl(c.words)} title={`${c.key}: ${c.words} words`} />
					))}
				</div>
			))}
		</div>
	);
}

function ago(iso: string): string {
	const t = new Date(iso).getTime();
	const diff = Date.now() - t;
	const h = diff / 3_600_000;
	if (h < 1) { return 'just now'; }
	if (h < 24) { return `${Math.round(h)}h ago`; }
	const d = h / 24;
	if (d < 30) { return `${Math.round(d)}d ago`; }
	return new Date(iso).toLocaleDateString();
}

