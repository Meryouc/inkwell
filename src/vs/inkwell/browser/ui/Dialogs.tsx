/*---------------------------------------------------------------------------------------------
 *  Inkwell — async dialog primitives.
 *
 *  Electron's renderer disables `window.prompt` (returns undefined). This
 *  module ships proper React dialogs that return promises, so every
 *  "ask the user for a name" or "are you sure?" flow works.
 *
 *  Imperative API used from anywhere:
 *
 *    const name = await prompt('New scene title?', 'Untitled');
 *    if (!name) return;
 *
 *    if (!await confirm('Delete this scene?')) return;
 *
 *    await notify('Saved.');
 *
 *  Mount <DialogHost /> once near the top of the React tree.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';

interface PromptRequest {
	id: number;
	kind: 'prompt';
	message: string;
	defaultValue: string;
	placeholder?: string;
	resolve: (value: string | null) => void;
}
interface ConfirmRequest {
	id: number;
	kind: 'confirm';
	message: string;
	confirmLabel: string;
	cancelLabel: string;
	danger: boolean;
	resolve: (value: boolean) => void;
}
interface AlertRequest {
	id: number;
	kind: 'alert';
	message: string;
	resolve: () => void;
}
interface ToastRequest {
	id: number;
	kind: 'toast';
	message: string;
	level: 'info' | 'success' | 'warn' | 'error';
}

type Request = PromptRequest | ConfirmRequest | AlertRequest;

let nextId = 1;
let pushRequest: ((r: Request) => void) | null = null;
let pushToast: ((t: ToastRequest) => void) | null = null;

/** Ask the user for a string. Returns null on cancel / empty. */
export function prompt(message: string, defaultValue = '', placeholder?: string): Promise<string | null> {
	return new Promise(resolve => {
		const id = nextId++;
		if (!pushRequest) { resolve(null); return; }
		pushRequest({ id, kind: 'prompt', message, defaultValue, placeholder, resolve });
	});
}

/** Ask for yes/no. Resolves true on confirm. */
export function confirm(message: string, opts?: { confirmLabel?: string; cancelLabel?: string; danger?: boolean }): Promise<boolean> {
	return new Promise(resolve => {
		const id = nextId++;
		if (!pushRequest) { resolve(false); return; }
		pushRequest({
			id, kind: 'confirm', message,
			confirmLabel: opts?.confirmLabel ?? 'OK',
			cancelLabel: opts?.cancelLabel ?? 'Cancel',
			danger: opts?.danger ?? false,
			resolve,
		});
	});
}

/** Show a notice the user must dismiss. */
export function alert(message: string): Promise<void> {
	return new Promise(resolve => {
		const id = nextId++;
		if (!pushRequest) { resolve(); return; }
		pushRequest({ id, kind: 'alert', message, resolve });
	});
}

/** Non-blocking toast notification. */
export function notify(message: string, level: ToastRequest['level'] = 'info'): void {
	const id = nextId++;
	if (!pushToast) { return; }
	pushToast({ id, kind: 'toast', message, level });
}

// ─── The host component ────────────────────────────────────────────

export function DialogHost(): React.ReactElement {
	const [queue, setQueue] = React.useState<Request[]>([]);
	const [toasts, setToasts] = React.useState<ToastRequest[]>([]);

	React.useEffect(() => {
		pushRequest = r => setQueue(q => [...q, r]);
		pushToast = t => {
			setToasts(ts => [...ts, t]);
			window.setTimeout(() => setToasts(ts => ts.filter(x => x.id !== t.id)), 4500);
		};
		// Override window.prompt / confirm / alert to call our async versions.
		// These are designed to be drop-in but become async. Where the original
		// callers used them synchronously, we've migrated to await.
		const originalAlert = window.alert.bind(window);
		// Don't override prompt/confirm globally — too much breakage for legacy
		// libs. Codebase has been migrated to use the named exports.
		void originalAlert;
		return () => { pushRequest = null; pushToast = null; };
	}, []);

	const current = queue[0];

	return (
		<>
			{current && (
				<DialogModal
					req={current}
					onClose={() => setQueue(q => q.slice(1))}
				/>
			)}
			{toasts.length > 0 && (
				<div className="ink-toast-host">
					{toasts.map(t => (
						<div key={t.id} className={'ink-toast ink-toast-' + t.level}>{t.message}</div>
					))}
				</div>
			)}
		</>
	);
}

function DialogModal({ req, onClose }: { req: Request; onClose: () => void }) {
	const [value, setValue] = React.useState(req.kind === 'prompt' ? req.defaultValue : '');
	const inputRef = React.useRef<HTMLInputElement>(null);

	React.useEffect(() => {
		if (req.kind === 'prompt') {
			setTimeout(() => { inputRef.current?.focus(); inputRef.current?.select(); }, 30);
		}
	}, [req.kind]);

	React.useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				if (req.kind === 'prompt') { req.resolve(null); }
				else if (req.kind === 'confirm') { req.resolve(false); }
				else if (req.kind === 'alert') { req.resolve(); }
				onClose();
			}
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [req, onClose]);

	const onCancel = () => {
		if (req.kind === 'prompt') { req.resolve(null); }
		else if (req.kind === 'confirm') { req.resolve(false); }
		else if (req.kind === 'alert') { req.resolve(); }
		onClose();
	};

	const onAccept = () => {
		if (req.kind === 'prompt') { req.resolve(value.trim() || null); }
		else if (req.kind === 'confirm') { req.resolve(true); }
		else if (req.kind === 'alert') { req.resolve(); }
		onClose();
	};

	return (
		<div className="ink-dialog-veil" onClick={onCancel}>
			<div className="ink-dialog" onClick={e => e.stopPropagation()} onKeyDown={e => {
				if (e.key === 'Enter' && req.kind !== 'alert') { e.preventDefault(); onAccept(); }
			}}>
				<div className="ink-dialog-message">{req.message}</div>
				{req.kind === 'prompt' && (
					<input
						ref={inputRef}
						className="ink-dialog-input"
						value={value}
						placeholder={req.placeholder}
						onChange={e => setValue(e.target.value)}
					/>
				)}
				<div className="ink-dialog-actions">
					{req.kind !== 'alert' && (
						<button className="btn ghost" onClick={onCancel}>
							{req.kind === 'confirm' ? req.cancelLabel : 'Cancel'}
						</button>
					)}
					<button
						className={'btn primary' + (req.kind === 'confirm' && req.danger ? ' danger' : '')}
						onClick={onAccept}
						autoFocus={req.kind === 'alert' || req.kind === 'confirm'}
					>
						{req.kind === 'confirm' ? req.confirmLabel : 'OK'}
					</button>
				</div>
			</div>
		</div>
	);
}
