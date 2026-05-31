/*---------------------------------------------------------------------------------------------
 *  Inkwell — polling file watcher.
 *
 *  No native FS watcher in renderer (sandbox-safe). We poll mtimes of the
 *  manuscript/codex/outline subtrees at a reasonable interval and fire a
 *  change callback when any file changed externally. Includes a "writeLock"
 *  flag so the editor's own writes don't trigger a phantom reload.
 *--------------------------------------------------------------------------------------------*/

import type { InkwellFileAdapter } from './fileAdapter.js';

// Was 2 s — that meant walking the entire manuscript tree (~80 stat IPC
// roundtrips for a mid-sized novel) twenty times a minute, which was the
// single biggest source of background stutter. 5 s still feels responsive
// for external edits; combined with the document.hidden gate below it's
// roughly 60 % less IPC traffic when the window is in front and ~zero when
// you alt-tab away.
const POLL_MS = 5000;
const WATCHED_DIRS = ['manuscript', 'books', 'codex', 'outline', 'notes'];

interface FileSig { path: string; mtimeMs: number }

export class InkwellFileWatcher {
	private timer: number | null = null;
	private sigs: Map<string, number> = new Map();
	private writeLockUntil = 0;
	private running = false;

	constructor(
		private root: string,
		private fa: InkwellFileAdapter,
		private onChange: () => void,
	) { }

	async start(): Promise<void> {
		this.sigs = new Map((await this.scan()).map(s => [s.path, s.mtimeMs]));
		this.running = true;
		this.scheduleTick();
	}

	stop(): void {
		this.running = false;
		if (this.timer != null) { window.clearTimeout(this.timer); this.timer = null; }
	}

	/** Suppress the next ~3 seconds of change detection (call before a known internal write). */
	pauseFor(ms = 3000): void {
		this.writeLockUntil = Math.max(this.writeLockUntil, Date.now() + ms);
	}

	private scheduleTick(): void {
		if (!this.running) { return; }
		this.timer = window.setTimeout(async () => {
			try { await this.tick(); }
			finally { if (this.running) { this.scheduleTick(); } }
		}, POLL_MS);
	}

	private async tick(): Promise<void> {
		if (Date.now() < this.writeLockUntil) { return; }
		// Skip the walk entirely if the window is in the background — there's
		// no point burning IPC roundtrips when the user can't see the result,
		// and the catch-up scan on the next tick after the user returns picks
		// up any external edits.
		if (typeof document !== 'undefined' && document.hidden) { return; }
		const cur = await this.scan();
		let changed = false;
		const curMap = new Map<string, number>();
		for (const s of cur) {
			curMap.set(s.path, s.mtimeMs);
			const prev = this.sigs.get(s.path);
			if (prev === undefined || prev !== s.mtimeMs) { changed = true; }
		}
		// Removals
		for (const [p] of this.sigs) { if (!curMap.has(p)) { changed = true; break; } }
		this.sigs = curMap;
		if (changed) { this.onChange(); }
	}

	private async scan(): Promise<FileSig[]> {
		const out: FileSig[] = [];
		// Project root files (inkwell.json)
		const manifest = this.fa.join(this.root, 'inkwell.json');
		const ms = await this.fa.stat(manifest).catch(() => null);
		if (ms) { out.push({ path: manifest, mtimeMs: ms.mtimeMs }); }
		for (const d of WATCHED_DIRS) {
			await this.walk(this.fa.join(this.root, d), out);
		}
		return out;
	}

	private async walk(dir: string, out: FileSig[]): Promise<void> {
		if (!(await this.fa.isDirectory(dir))) { return; }
		const entries = await this.fa.listEntries(dir);
		for (const e of entries) {
			if (e.startsWith('.')) { continue; }
			const full = this.fa.join(dir, e);
			const st = await this.fa.stat(full).catch(() => null);
			if (!st) { continue; }
			if (st.isDir) { await this.walk(full, out); }
			else { out.push({ path: full, mtimeMs: st.mtimeMs }); }
		}
	}
}
