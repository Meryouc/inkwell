/*---------------------------------------------------------------------------------------------
 *  Inkwell preload script. CommonJS.
 *
 *  Runs in the renderer's preload context (sandbox-safe). Uses contextBridge
 *  to expose a small, explicit API to the React app as `window.inkwellNative`.
 *
 *  This is the bridge the GPT review insisted on: the renderer never sees
 *  raw electron / fs / path — it sees only this typed surface.
 *--------------------------------------------------------------------------------------------*/

const { contextBridge, ipcRenderer } = require('electron');
const fs = require('fs/promises');
const path = require('path');
const os = require('os');

// Keep privileged main-process actions explicit. A new `inkwell:*` handler is
// not renderer-callable until it is deliberately added here.
const INVOKE_CHANNELS = new Set([
	'inkwell:get-env',
	'inkwell:open-folder',
	'inkwell:save-dialog',
	'inkwell:new-project',
	'inkwell:print-to-pdf',
	'inkwell:show-in-folder',
	'inkwell:open-external',
	'inkwell:download-dictionary',
	'inkwell:ai-fetch',
	'inkwell:ai-stream',
	'inkwell:set-titlebar-theme',
	'inkwell:register-hotkey',
]);
const EVENT_CHANNELS = new Set([
	'inkwell:ai-stream-chunk',
	'inkwell:hotkey-fired',
]);

contextBridge.exposeInMainWorld('inkwellNative', {

	// ─── IPC to main ───
	ipc: {
		invoke(channel, ...args) {
			if (typeof channel !== 'string' || !INVOKE_CHANNELS.has(channel)) {
				return Promise.reject(new Error('IPC capability is not allowed.'));
			}
			return ipcRenderer.invoke(channel, ...args);
		},
		// Pub/sub for main → renderer events (capture-snippet, sprint events…)
		on(channel, handler) {
			if (typeof channel !== 'string' || !EVENT_CHANNELS.has(channel)) return () => { };
			const wrapper = (_event, payload) => handler(payload);
			ipcRenderer.on(channel, wrapper);
			return () => ipcRenderer.removeListener(channel, wrapper);
		},
	},

	// ─── File system ───
	fs: {
		readText(absPath) {
			return fs.readFile(absPath, 'utf8');
		},
		writeText(absPath, content) {
			// Atomic write: write to .tmp then rename.
			const tmp = absPath + '.inkwell-tmp';
			return fs.writeFile(tmp, content, 'utf8')
				.then(() => fs.rename(tmp, absPath));
		},
		writeBinary(absPath, base64) {
			const tmp = absPath + '.inkwell-tmp';
			return fs.writeFile(tmp, Buffer.from(base64, 'base64'))
				.then(() => fs.rename(tmp, absPath));
		},
		exists(absPath) {
			return fs.stat(absPath).then(() => true, () => false);
		},
		isDirectory(absPath) {
			return fs.stat(absPath).then(s => s.isDirectory(), () => false);
		},
		listEntries(absPath) {
			return fs.readdir(absPath).catch(() => []);
		},
		stat(absPath) {
			return fs.stat(absPath).then(
				s => ({ mtimeMs: s.mtimeMs, size: s.size, isDir: s.isDirectory() }),
				() => null,
			);
		},
		mkdir(absPath, recursive = true) {
			return fs.mkdir(absPath, { recursive });
		},
		rename(from, to) {
			return fs.rename(from, to);
		},
		remove(absPath) {
			return fs.rm(absPath, { recursive: true, force: true });
		},
		copy(from, to) {
			return fs.cp(from, to, { recursive: true, force: true });
		},
	},

	// ─── Path utilities ───
	path: {
		join(...parts) { return path.join(...parts); },
		basename(p) { return path.basename(p); },
		dirname(p) { return path.dirname(p); },
		extname(p) { return path.extname(p); },
		resolve(...parts) { return path.resolve(...parts); },
		isAbsolute(p) { return path.isAbsolute(p); },
		sep: path.sep,
	},

	// ─── OS info ───
	os: {
		homedir() { return os.homedir(); },
		tmpdir() { return os.tmpdir(); },
		platform: process.platform,
	},

	// ─── Secret storage (backed by electron safeStorage in main) ───
	// The renderer never touches plaintext on disk — everything goes through
	// main, which encrypts via OS keystore (DPAPI / Keychain / libsecret).
	secrets: {
		get(key) { return ipcRenderer.invoke('inkwell:secret-get', key); },
		set(key, value) { return ipcRenderer.invoke('inkwell:secret-set', { key, value }); },
		delete(key) { return ipcRenderer.invoke('inkwell:secret-delete', key); },
		available() { return ipcRenderer.invoke('inkwell:secret-available'); },
	},
});
