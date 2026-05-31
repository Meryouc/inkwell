/*---------------------------------------------------------------------------------------------
 *  Inkwell smoke-test triage.
 *
 *  Reads tests/inkwell/last-run.json. For each error, gathers a stack-trace
 *  context window from the bundled source map (if available) and prints a
 *  ranked triage list. If $ANTHROPIC_API_KEY is set, also asks Claude for a
 *  one-paragraph hypothesis + the file most likely to need editing.
 *
 *  Usage:
 *    node tests/inkwell/triage.mjs                    (heuristic only)
 *    ANTHROPIC_API_KEY=sk-... node tests/inkwell/triage.mjs  (AI-augmented)
 *--------------------------------------------------------------------------------------------*/

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const REPORT = path.join(ROOT, 'tests', 'inkwell', 'last-run.json');

if (!fs.existsSync(REPORT)) {
	console.error(`✗ No report at ${REPORT}. Run \`node tests/inkwell/smoke.mjs\` first.`);
	process.exit(2);
}

const report = JSON.parse(fs.readFileSync(REPORT, 'utf8'));
const errors = report.errors ?? [];

if (errors.length === 0) { console.log('✓ No errors in last run.'); process.exit(0); }

console.log(`Triaging ${errors.length} error${errors.length === 1 ? '' : 's'}:\n`);

// Group by message similarity (collapse repeats)
const buckets = new Map();
for (const e of errors) {
	const key = (e.kind + '::' + (e.msg ?? '')).slice(0, 200);
	const arr = buckets.get(key) ?? [];
	arr.push(e);
	buckets.set(key, arr);
}

for (const [key, arr] of buckets) {
	const e = arr[0];
	console.log('─'.repeat(70));
	console.log(`[${e.kind}] ×${arr.length}`);
	console.log(`  ${e.msg}`);
	if (e.extra) { console.log(`  ${e.extra}`); }

	// Heuristic: pull the first /src/.../file.ts:line from the stack
	const stackHint = e.extra?.match(/[a-zA-Z0-9_-]+\.(?:tsx?|jsx?|cjs|mjs):\d+/g);
	if (stackHint) { console.log(`  hint: ${stackHint.slice(0, 3).join(', ')}`); }

	// Known-pattern triage
	if (e.kind === 'ipc-missing' || /No handler registered/i.test(e.msg ?? '')) {
		console.log(`  → src/vs/inkwell/electron-main/inkwellIpc.ts — check channel name & registration timing`);
	} else if (/window\.inkwellNative.*undefined/i.test(e.msg ?? '')) {
		console.log(`  → src/vs/inkwell/electron-browser/inkwell-preload.cjs — preload not loaded; check contextIsolation/sandbox`);
	} else if (/Cannot read.*of (?:undefined|null)/i.test(e.msg ?? '')) {
		console.log(`  → typically a missing null guard before accessing a service / context value`);
	} else if (/Maximum update depth/i.test(e.msg ?? '')) {
		console.log(`  → infinite render loop; check useEffect dependency arrays`);
	}
}

console.log('─'.repeat(70));

const key = process.env.ANTHROPIC_API_KEY;
if (!key) {
	console.log('\nSet $ANTHROPIC_API_KEY to also get an AI hypothesis for each error.');
	process.exit(1);
}

console.log('\nAsking Claude for diagnostic hypotheses…\n');

const payload = {
	model: 'claude-sonnet-4-6',
	max_tokens: 2048,
	system: `You are a senior Electron + React debugging engineer for the Inkwell project.
Given a list of renderer/main-process errors with stack hints, output a numbered triage:
- one line per distinct error
- a one-sentence hypothesis
- the most likely file (paths under src/vs/inkwell/)
- the smallest change that might fix it
Be terse. Skip introductions.`,
	messages: [{
		role: 'user',
		content: 'Errors from the last smoke run:\n\n' +
			[...buckets.values()].map((arr, i) => {
				const e = arr[0];
				return `${i + 1}. [${e.kind} ×${arr.length}] ${e.msg}\n${e.extra ?? ''}`;
			}).join('\n\n'),
	}],
};

const res = await fetch('https://api.anthropic.com/v1/messages', {
	method: 'POST',
	headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
	body: JSON.stringify(payload),
});

if (!res.ok) { console.error(await res.text()); process.exit(2); }
const j = await res.json();
console.log(j.content?.[0]?.text ?? '(no content)');
process.exit(1);
