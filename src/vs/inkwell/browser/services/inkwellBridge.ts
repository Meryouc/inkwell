/*---------------------------------------------------------------------------------------------
 *  Inkwell — renderer-side bridge to the main process.
 *
 *  Wraps `window.inkwellNative.ipc` (exposed by inkwell-preload.cjs) so React
 *  components never see raw electron / ipc surfaces.
 *--------------------------------------------------------------------------------------------*/

export interface InkwellBootEnv {
	INKWELL_PROJECT_PATH: string | null;
	INKWELL_SHELL: string | null;
	HOME: string | null;
	PLATFORM: string | null;
}

export interface InkwellBridge {
	getEnv(): Promise<InkwellBootEnv>;
	openFolder(): Promise<{ canceled: boolean; filePaths: string[] }>;
	newProject(title?: string): Promise<{ canceled: boolean; path: string | null }>;
	saveFileDialog(opts: { defaultPath?: string; filters?: Array<{ name: string; extensions: string[] }> }):
		Promise<{ canceled: boolean; filePath: string | null }>;
	printToPDF(html: string, outPath: string): Promise<{ ok: boolean; error?: string }>;
	showItemInFolder(absPath: string): Promise<void>;
	openExternal(url: string): Promise<void>;
	registerGlobalHotkey(accelerator: string, payloadId: string): Promise<{ ok: boolean }>;
	on(channel: string, handler: (payload: unknown) => void): () => void;
}

// NativeBridge type comes from fileAdapter.ts's global Window augmentation.
// We don't redeclare it here to avoid conflicting subtype declarations.
type NativeBridge = NonNullable<Window['inkwellNative']>;

class IpcInkwellBridge implements InkwellBridge {
	private get native(): NativeBridge | null {
		return (window.inkwellNative ?? null) as NativeBridge | null;
	}

	async getEnv(): Promise<InkwellBootEnv> {
		const n = this.native;
		if (!n) return { INKWELL_PROJECT_PATH: null, INKWELL_SHELL: null, HOME: null, PLATFORM: null };
		return (await n.ipc.invoke('inkwell:get-env')) as InkwellBootEnv;
	}

	async openFolder(): Promise<{ canceled: boolean; filePaths: string[] }> {
		const n = this.native;
		if (!n) return { canceled: true, filePaths: [] };
		return (await n.ipc.invoke('inkwell:open-folder')) as { canceled: boolean; filePaths: string[] };
	}

	async newProject(title?: string): Promise<{ canceled: boolean; path: string | null }> {
		const n = this.native;
		if (!n) return { canceled: true, path: null };
		return (await n.ipc.invoke('inkwell:new-project', { title })) as { canceled: boolean; path: string | null };
	}

	async saveFileDialog(opts: { defaultPath?: string; filters?: Array<{ name: string; extensions: string[] }> }) {
		const n = this.native;
		if (!n) return { canceled: true, filePath: null };
		const res = await n.ipc.invoke('inkwell:save-dialog', opts) as { canceled: boolean; filePath?: string };
		return { canceled: res.canceled, filePath: res.filePath ?? null };
	}

	async printToPDF(html: string, outPath: string) {
		const n = this.native;
		if (!n) return { ok: false, error: 'no bridge' };
		return (await n.ipc.invoke('inkwell:print-to-pdf', { html, outPath })) as { ok: boolean; error?: string };
	}

	async showItemInFolder(absPath: string) {
		const n = this.native;
		if (!n) return;
		await n.ipc.invoke('inkwell:show-in-folder', absPath);
	}

	async openExternal(url: string) {
		const n = this.native;
		if (!n) return;
		await n.ipc.invoke('inkwell:open-external', url);
	}

	async registerGlobalHotkey(accelerator: string, payloadId: string) {
		const n = this.native;
		if (!n) return { ok: false };
		return (await n.ipc.invoke('inkwell:register-hotkey', { accelerator, payloadId })) as { ok: boolean };
	}

	on(channel: string, handler: (payload: unknown) => void): () => void {
		const n = this.native;
		if (!n) return () => { };
		return n.ipc.on(channel, handler);
	}
}

let _default: InkwellBridge | null = null;

export function getInkwellBridge(): InkwellBridge {
	if (!_default) _default = new IpcInkwellBridge();
	return _default;
}

export function setInkwellBridge(b: InkwellBridge): void {
	_default = b;
}
