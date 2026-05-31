/*---------------------------------------------------------------------------------------------
 *  Inkwell — file adapter.
 *
 *  Backed by `window.inkwellNative.fs/path` from the preload script. Services
 *  depend on the adapter, never on raw fs.
 *--------------------------------------------------------------------------------------------*/

export interface InkwellFileAdapter {
	readText(absPath: string): Promise<string>;
	writeText(absPath: string, content: string): Promise<void>;
	writeBinary(absPath: string, base64: string): Promise<void>;
	exists(absPath: string): Promise<boolean>;
	isDirectory(absPath: string): Promise<boolean>;
	listEntries(absPath: string): Promise<string[]>;
	stat(absPath: string): Promise<{ mtimeMs: number; size: number; isDir: boolean } | null>;
	mkdir(absPath: string, recursive?: boolean): Promise<void>;
	rename(from: string, to: string): Promise<void>;
	remove(absPath: string): Promise<void>;
	copy(from: string, to: string): Promise<void>;
	join(...parts: string[]): string;
	basename(p: string): string;
	dirname(p: string): string;
	extname(p: string): string;
	homedir(): string;
}

interface NativeBridge {
	fs: {
		readText(absPath: string): Promise<string>;
		writeText(absPath: string, content: string): Promise<void>;
		writeBinary(absPath: string, base64: string): Promise<void>;
		exists(absPath: string): Promise<boolean>;
		isDirectory(absPath: string): Promise<boolean>;
		listEntries(absPath: string): Promise<string[]>;
		stat(absPath: string): Promise<{ mtimeMs: number; size: number; isDir: boolean } | null>;
		mkdir(absPath: string, recursive?: boolean): Promise<void>;
		rename(from: string, to: string): Promise<void>;
		remove(absPath: string): Promise<void>;
		copy(from: string, to: string): Promise<void>;
	};
	path: {
		join(...parts: string[]): string;
		basename(p: string): string;
		dirname(p: string): string;
		extname(p: string): string;
	};
	os: { homedir(): string };
	ipc: {
		invoke(channel: string, ...args: unknown[]): Promise<unknown>;
		on(channel: string, handler: (payload: unknown) => void): () => void;
	};
}
declare global {
	interface Window { inkwellNative?: NativeBridge; }
}

class PreloadAdapter implements InkwellFileAdapter {
	private get n(): NativeBridge {
		const native = window.inkwellNative;
		if (!native) throw new Error('Inkwell preload (window.inkwellNative) is not available. Did you launch with INKWELL_SHELL=1?');
		return native;
	}

	readText(absPath: string) { return this.n.fs.readText(absPath); }
	writeText(absPath: string, content: string) { return this.n.fs.writeText(absPath, content); }
	writeBinary(absPath: string, base64: string) { return this.n.fs.writeBinary(absPath, base64); }
	exists(absPath: string) { return this.n.fs.exists(absPath); }
	isDirectory(absPath: string) { return this.n.fs.isDirectory(absPath); }
	listEntries(absPath: string) { return this.n.fs.listEntries(absPath); }
	stat(absPath: string) { return this.n.fs.stat(absPath); }
	mkdir(absPath: string, recursive = true) { return this.n.fs.mkdir(absPath, recursive); }
	rename(from: string, to: string) { return this.n.fs.rename(from, to); }
	remove(absPath: string) { return this.n.fs.remove(absPath); }
	copy(from: string, to: string) { return this.n.fs.copy(from, to); }
	join(...parts: string[]) { return this.n.path.join(...parts); }
	basename(p: string) { return this.n.path.basename(p); }
	dirname(p: string) { return this.n.path.dirname(p); }
	extname(p: string) { return this.n.path.extname(p); }
	homedir() { return this.n.os.homedir(); }
}

let _default: InkwellFileAdapter | null = null;

export function getDefaultFileAdapter(): InkwellFileAdapter {
	if (!_default) _default = new PreloadAdapter();
	return _default;
}

export function setDefaultFileAdapter(adapter: InkwellFileAdapter): void {
	_default = adapter;
}
