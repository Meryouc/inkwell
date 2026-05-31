/*---------------------------------------------------------------------------------------------
 *  Inkwell — scene-open performance trace.
 *
 *  Captures a list of phase timestamps from the moment the user clicks a
 *  scene through to the spellcheck markers landing. Each phase records:
 *    - phase name
 *    - delta_ms : milliseconds since the previous mark
 *    - total_ms : milliseconds since the trace started
 *
 *  At trace-end, logs a single multi-line summary to console. The last N
 *  traces are kept on `window.__inkwellTrace` so they're inspectable from
 *  DevTools without having to scroll back through the log.
 *
 *  Tracing is unconditional but very cheap (one `performance.now()` per
 *  phase). Disable via `localStorage.setItem('inkwell.traceSceneOpen', '0')`
 *  if you want to silence the console output.
 *--------------------------------------------------------------------------------------------*/

export interface TracePhase {
	phase: string;
	deltaMs: number;
	totalMs: number;
	detail?: string;
}

export interface SceneTrace {
	scenePath: string;
	startedAt: number;          // performance.now() at start
	startedAtIso: string;        // ISO clock for cross-referencing logs
	phases: TracePhase[];
	finished: boolean;
}

const MAX_TRACES = 10;

class TraceStore {
	private active: SceneTrace | null = null;
	private last = performance.now();
	readonly history: SceneTrace[] = [];

	start(scenePath: string): void {
		// If a previous trace never closed (e.g. user reopened a different
		// scene before spellcheck ran), close it as "interrupted" so we don't
		// lose its data.
		if (this.active && !this.active.finished) {
			this.mark('interrupted-by-new-open');
			this.end();
		}
		this.active = {
			scenePath,
			startedAt: performance.now(),
			startedAtIso: new Date().toISOString(),
			phases: [],
			finished: false,
		};
		this.last = this.active.startedAt;
		this.mark('start');
	}

	mark(phase: string, detail?: string): void {
		if (!this.active) { return; }
		const now = performance.now();
		this.active.phases.push({
			phase,
			deltaMs: Math.round((now - this.last) * 10) / 10,
			totalMs: Math.round((now - this.active.startedAt) * 10) / 10,
			detail,
		});
		this.last = now;
	}

	end(reason?: string): SceneTrace | null {
		if (!this.active) { return null; }
		this.mark(reason ?? 'end');
		this.active.finished = true;
		const finished = this.active;
		this.active = null;
		this.history.unshift(finished);
		while (this.history.length > MAX_TRACES) { this.history.pop(); }
		this.log(finished);
		return finished;
	}

	private log(t: SceneTrace): void {
		if (!isEnabled()) { return; }
		const sceneName = t.scenePath.split(/[\\/]/).pop() ?? t.scenePath;
		const total = t.phases[t.phases.length - 1]?.totalMs ?? 0;
		const lines = [
			`[trace:scene] ${sceneName} — total ${total} ms (${t.startedAtIso})`,
			...t.phases.map(p =>
				`  +${pad(p.deltaMs, 6)} ms  @${pad(p.totalMs, 7)} ms   ${p.phase}${p.detail ? `   ${p.detail}` : ''}`,
			),
		];
		// eslint-disable-next-line no-console
		console.log(lines.join('\n'));
	}
}

function pad(n: number, w: number): string {
	const s = n.toFixed(1);
	return s.length >= w ? s : ' '.repeat(w - s.length) + s;
}

function isEnabled(): boolean {
	try {
		const v = localStorage.getItem('inkwell.traceSceneOpen');
		return v !== '0';
	} catch { return true; }
}

const store = new TraceStore();

export function traceStart(scenePath: string): void { store.start(scenePath); }
export function traceMark(phase: string, detail?: string): void { store.mark(phase, detail); }
export function traceEnd(reason?: string): SceneTrace | null { return store.end(reason); }
export function traceHistory(): SceneTrace[] { return store.history.slice(); }

// DevTools handle. Set unconditionally so the user can call __inkwellTrace.last()
// or __inkwellTrace.dump() from the console regardless of how the app was
// launched.
declare global {
	interface Window {
		__inkwellTrace?: {
			last: () => SceneTrace | null;
			dump: () => void;
			history: () => SceneTrace[];
			disable: () => void;
			enable: () => void;
		};
	}
}

(function attach() {
	if (typeof window === 'undefined') { return; }
	window.__inkwellTrace = {
		last: () => store.history[0] ?? null,
		dump: () => {
			const all = store.history;
			if (all.length === 0) { console.log('[trace:scene] no traces yet'); return; }
			for (const t of all.slice().reverse()) {
				const sceneName = t.scenePath.split(/[\\/]/).pop() ?? t.scenePath;
				const total = t.phases[t.phases.length - 1]?.totalMs ?? 0;
				console.log(`\n${sceneName} — ${total} ms — ${t.startedAtIso}`);
				console.table(t.phases.map(p => ({
					phase: p.phase,
					'delta (ms)': p.deltaMs,
					'total (ms)': p.totalMs,
					detail: p.detail ?? '',
				})));
			}
		},
		history: () => store.history.slice(),
		disable: () => { try { localStorage.setItem('inkwell.traceSceneOpen', '0'); } catch { /* skip */ } },
		enable: () => { try { localStorage.removeItem('inkwell.traceSceneOpen'); } catch { /* skip */ } },
	};
})();
