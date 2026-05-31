/*---------------------------------------------------------------------------------------------
 *  Inkwell — auto-snapshot daemon (M10).
 *
 *  Every N minutes (default 30) of active writing, takes a snapshot. Only
 *  fires if the writer has actually added words since the last snapshot.
 *  Skipped if a manual snapshot was taken within the interval.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { useWritingSession } from '../state/WritingSession.js';
import { takeSnapshot, listSnapshots } from '../services/snapshotService.js';

const INTERVAL_MS = 30 * 60 * 1000; // 30 min
const MIN_WORDS = 50;

export function AutoSnapshotDaemon() {
	const { service } = useProjectContext();
	const session = useWritingSession();
	const lastSnapshotAt = React.useRef<number>(Date.now());
	const lastSnapshotWords = React.useRef<number>(session.wordsToday);

	// Mirror the live wordsToday into a ref so the interval can read it
	// without becoming a render-dep. The old [service, session.wordsToday]
	// dependency list rebuilt the interval on every word typed — sixty
	// clearInterval/setInterval cycles per minute under sprint conditions.
	const wordsTodayRef = React.useRef(session.wordsToday);
	React.useEffect(() => { wordsTodayRef.current = session.wordsToday; }, [session.wordsToday]);

	React.useEffect(() => {
		if (!service) { return; }
		const id = window.setInterval(async () => {
			if (Date.now() - lastSnapshotAt.current < INTERVAL_MS) { return; }
			const w = wordsTodayRef.current;
			if (w - lastSnapshotWords.current < MIN_WORDS) { return; }

			// Skip if a manual snapshot was already made within the interval.
			try {
				const list = await listSnapshots(service);
				const fresh = list.find(s => Date.now() - new Date(s.createdAt).getTime() < INTERVAL_MS);
				if (fresh) { lastSnapshotAt.current = Date.now(); return; }
			} catch { /* skip */ }

			try {
				const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
				await takeSnapshot(service, `auto-${stamp}`);
				lastSnapshotAt.current = Date.now();
				lastSnapshotWords.current = w;
				console.log('[inkwell] auto-snapshot taken');
			} catch (e) { console.warn('auto-snapshot failed', e); }
		}, 60_000);
		return () => window.clearInterval(id);
	}, [service]);

	return null;
}
