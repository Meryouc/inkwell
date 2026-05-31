/*---------------------------------------------------------------------------------------------
 *  Inkwell — read-aloud (M20).
 *
 *  Browser SpeechSynthesis. Walks the editor's <p>/<h*> children sentence by
 *  sentence, highlighting each as it speaks. Supports play / pause / stop /
 *  next-sentence and a "mark awkward" hotkey while playing.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';

interface Props {
	editorRef: React.RefObject<HTMLElement>;
	onMarkAwkward?: (sentence: string) => void;
}

interface Sentence { node: Element; range: Range; text: string }

function collectSentences(root: HTMLElement): Sentence[] {
	const out: Sentence[] = [];
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	let node = walker.nextNode();
	while (node) {
		const text = node.nodeValue ?? '';
		const re = /[^.!?]+[.!?]+["”']?/g;
		let m: RegExpExecArray | null;
		while ((m = re.exec(text))) {
			const range = document.createRange();
			range.setStart(node, m.index);
			range.setEnd(node, m.index + m[0].length);
			out.push({ node: node.parentElement ?? root, range, text: m[0].trim() });
		}
		node = walker.nextNode();
	}
	return out;
}

export function ReadAloudControl({ editorRef, onMarkAwkward }: Props) {
	const [playing, setPlaying] = React.useState(false);
	const [rate, setRate] = React.useState(1.0);
	const [idx, setIdx] = React.useState(-1);
	const [clickToPosition, setClickToPosition] = React.useState(false);
	const sentencesRef = React.useRef<Sentence[]>([]);
	const utterRef = React.useRef<SpeechSynthesisUtterance | null>(null);

	const stop = React.useCallback(() => {
		window.speechSynthesis.cancel();
		setPlaying(false);
		setIdx(-1);
		clearHighlights();
	}, []);

	const clearHighlights = () => {
		document.querySelectorAll('.ink-tts-current').forEach(el => el.classList.remove('ink-tts-current'));
	};

	const speakAt = React.useCallback((i: number) => {
		const list = sentencesRef.current;
		if (i < 0 || i >= list.length) { stop(); return; }
		clearHighlights();
		const s = list[i];
		(s.node as HTMLElement).classList.add('ink-tts-current');
		setIdx(i);
		const u = new SpeechSynthesisUtterance(s.text);
		u.rate = rate;
		u.onend = () => { speakAt(i + 1); };
		u.onerror = () => { speakAt(i + 1); };
		utterRef.current = u;
		window.speechSynthesis.speak(u);
	}, [rate, stop]);

	const play = () => {
		if (!editorRef.current) { return; }
		const list = collectSentences(editorRef.current);
		if (list.length === 0) { return; }
		sentencesRef.current = list;
		setPlaying(true);
		// Determine start: if a selection is inside the editor, jump there.
		const sel = window.getSelection();
		let start = 0;
		if (sel && sel.rangeCount > 0 && editorRef.current.contains(sel.anchorNode)) {
			const anchor = sel.anchorNode;
			const offset = sel.anchorOffset;
			for (let i = 0; i < list.length; i++) {
				if (list[i].range.startContainer === anchor && list[i].range.startOffset >= offset) { start = i; break; }
			}
		}
		speakAt(start);
	};

	const pause = () => {
		window.speechSynthesis.pause();
		setPlaying(false);
	};

	const resume = () => {
		window.speechSynthesis.resume();
		setPlaying(true);
	};

	const next = () => speakAt(idx + 1);

	React.useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'm' && (e.metaKey || e.ctrlKey) && e.shiftKey) {
				e.preventDefault();
				if (onMarkAwkward && idx >= 0 && sentencesRef.current[idx]) {
					onMarkAwkward(sentencesRef.current[idx].text);
				}
			}
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [idx, onMarkAwkward]);

	React.useEffect(() => () => stop(), [stop]);

	// Click-to-position: when armed, intercept clicks inside the editor and
	// start playback from the sentence under the click point.
	React.useEffect(() => {
		if (!clickToPosition || !editorRef.current) { return; }
		const root = editorRef.current;
		const onClick = (e: MouseEvent) => {
			// Refresh sentence list every click (the prose may have changed).
			const list = collectSentences(root);
			sentencesRef.current = list;
			const cr = (document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null })
				.caretRangeFromPoint?.(e.clientX, e.clientY);
			if (!cr) { return; }
			const anchor = cr.startContainer;
			const offset = cr.startOffset;
			for (let i = 0; i < list.length; i++) {
				const r = list[i].range;
				// In the same text node, the click landed between range start and end
				if (r.startContainer === anchor && offset >= r.startOffset && offset <= r.endOffset) {
					window.speechSynthesis.cancel();
					setPlaying(true);
					speakAt(i);
					return;
				}
			}
			// Fall-through: pick the closest sentence by document order.
			for (let i = 0; i < list.length; i++) {
				const cmp = list[i].range.startContainer.compareDocumentPosition(anchor);
				if (cmp & Node.DOCUMENT_POSITION_PRECEDING) {
					window.speechSynthesis.cancel();
					setPlaying(true);
					speakAt(Math.max(0, i - 1));
					return;
				}
			}
		};
		root.addEventListener('click', onClick);
		return () => root.removeEventListener('click', onClick);
	}, [clickToPosition, editorRef, speakAt]);

	return (
		<div className="tts-bar">
			<button className="tts-btn" onClick={playing ? pause : (idx >= 0 ? resume : play)} title={playing ? 'Pause read-aloud' : 'Play read-aloud (TTS)'}>
				{playing ? '❚❚' : '▶'}
			</button>
			<button className="tts-btn" onClick={next} title="Next sentence" disabled={idx < 0}>↦</button>
			<button className="tts-btn" onClick={stop} title="Stop" disabled={idx < 0}>■</button>
			<button
				className={'tts-btn' + (clickToPosition ? ' on' : '')}
				onClick={() => setClickToPosition(v => !v)}
				title="Click-to-position — when on, click any sentence in the prose to start TTS from there.">
				⟿
			</button>
			<select className="tts-rate" value={rate} onChange={e => setRate(Number(e.target.value))} title="Reading speed">
				<option value="0.8">0.8×</option>
				<option value="1">1×</option>
				<option value="1.2">1.2×</option>
				<option value="1.5">1.5×</option>
				<option value="1.8">1.8×</option>
			</select>
		</div>
	);
}
