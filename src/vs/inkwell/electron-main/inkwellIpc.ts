/*---------------------------------------------------------------------------------------------
 *  Inkwell — main-process IPC handlers.
 *
 *  The Inkwell renderer is a custom React shell that does NOT use vscode's
 *  workbench, so vscode's IPC surface (commands, files, etc.) is not
 *  initialized for it. We register a small, explicit set of `inkwell:*`
 *  channels here for the things the renderer needs to ask main for.
 *
 *  Called once from windowImpl.ts at module load.
 *--------------------------------------------------------------------------------------------*/

import { ipcMain, dialog, BrowserWindow, app, shell, globalShortcut, safeStorage } from 'electron';
import * as fs from 'fs/promises';
import * as path from 'path';

let registered = false;

// Per-window record of registered hotkeys so we can clean them up on close.
const registeredHotkeys = new Map<string, { accelerator: string; webContentsId: number }>();

// ─── Secret storage (electron safeStorage) ───────────────────────────
// Encrypted secrets live in <userData>/inkwell-secrets.json as { key: base64 }
// where the base64 is the encryptString output. On Windows this uses DPAPI,
// on macOS Keychain, on Linux libsecret/kwallet/basic-text. If the platform
// has no encryption available, safeStorage.isEncryptionAvailable() returns
// false and the handlers return an error — we never persist plaintext.

function secretsPath(): string { return path.join(app.getPath('userData'), 'inkwell-secrets.json'); }

async function readSecretsFile(): Promise<Record<string, string>> {
	try { return JSON.parse(await fs.readFile(secretsPath(), 'utf8')); }
	catch { return {}; }
}

async function writeSecretsFile(map: Record<string, string>): Promise<void> {
	const tmp = secretsPath() + '.inkwell-tmp';
	await fs.writeFile(tmp, JSON.stringify(map), 'utf8');
	await fs.rename(tmp, secretsPath());
}

function isValidSecretKey(k: unknown): k is string {
	return typeof k === 'string' && /^[a-zA-Z0-9._-]{1,128}$/.test(k);
}

export function registerInkwellIpc(): void {
	if (registered) { return; }
	registered = true;

	ipcMain.handle('inkwell:get-env', () => ({
		INKWELL_PROJECT_PATH: process.env.INKWELL_PROJECT_PATH ?? null,
		INKWELL_SHELL: process.env.INKWELL_SHELL ?? null,
		HOME: process.env.HOME || process.env.USERPROFILE || null,
		PLATFORM: process.platform,
	}));

	ipcMain.handle('inkwell:open-folder', async (event, options?: Electron.OpenDialogOptions) => {
		const win = BrowserWindow.fromWebContents(event.sender);
		const opts: Electron.OpenDialogOptions = {
			title: 'Open manuscript folder',
			buttonLabel: 'Open',
			properties: ['openDirectory'],
			...(options || {}),
		};
		return win
			? await dialog.showOpenDialog(win, opts)
			: await dialog.showOpenDialog(opts);
	});

	ipcMain.handle('inkwell:save-dialog', async (event, options?: Electron.SaveDialogOptions) => {
		const win = BrowserWindow.fromWebContents(event.sender);
		const opts: Electron.SaveDialogOptions = {
			title: 'Save',
			buttonLabel: 'Save',
			...(options || {}),
		};
		return win
			? await dialog.showSaveDialog(win, opts)
			: await dialog.showSaveDialog(opts);
	});

	ipcMain.handle('inkwell:new-project', async (event, options?: { title?: string }) => {
		const win = BrowserWindow.fromWebContents(event.sender);
		const result = await (win
			? dialog.showOpenDialog(win, {
				title: 'Choose folder for the new manuscript',
				buttonLabel: 'Create here',
				properties: ['openDirectory', 'createDirectory'],
			})
			: dialog.showOpenDialog({
				title: 'Choose folder for the new manuscript',
				buttonLabel: 'Create here',
				properties: ['openDirectory', 'createDirectory'],
			}));
		if (result.canceled || !result.filePaths[0]) { return { canceled: true, path: null }; }

		const root = result.filePaths[0];
		const fs = await import('fs/promises');
		const path = await import('path');

		const dirs = [
			'manuscript', 'codex/characters', 'codex/places', 'codex/items', 'codex/lore', 'codex/factions',
			'outline', 'notes', 'drafts', '.inkwell/snapshots',
		];
		for (const d of dirs) {
			await fs.mkdir(path.join(root, d), { recursive: true });
		}

		const manifestPath = path.join(root, 'inkwell.json');
		try {
			await fs.access(manifestPath);
		} catch {
			const manifest = {
				title: options?.title ?? path.basename(root),
				createdAt: new Date().toISOString(),
				wordGoal: 80000,
				dailyGoal: 500,
				beatTemplate: 'save-the-cat',
			};
			await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
		}

		const firstScene = path.join(root, 'manuscript', '01-opening.md');
		try {
			await fs.access(firstScene);
		} catch {
			const stub = `---\ntitle: Opening\nchapter: 1\norder: 1\nstatus: draft\n---\n\nBegin here.\n`;
			await fs.writeFile(firstScene, stub, 'utf8');
		}

		const inboxPath = path.join(root, 'notes', 'inbox.md');
		try {
			await fs.access(inboxPath);
		} catch {
			await fs.writeFile(inboxPath, `# Inbox\n\nQuick captures land here.\n`, 'utf8');
		}

		return { canceled: false, path: root };
	});

	ipcMain.handle('inkwell:print-to-pdf', async (event, args: { html: string; outPath: string }) => {
		try {
			// Render the HTML in a hidden BrowserWindow and print to PDF.
			const win = new BrowserWindow({
				show: false,
				webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
			});
			const dataUrl = 'data:text/html;charset=utf-8,' + encodeURIComponent(args.html);
			await win.loadURL(dataUrl);
			const pdf = await win.webContents.printToPDF({
				printBackground: true,
				pageSize: 'Letter',
				margins: { marginType: 'custom', top: 1, bottom: 1, left: 1, right: 1 },
			});
			win.destroy();
			const fs = await import('fs/promises');
			await fs.writeFile(args.outPath, pdf);
			return { ok: true };
		} catch (e) {
			return { ok: false, error: e instanceof Error ? e.message : String(e) };
		}
	});

	ipcMain.handle('inkwell:show-in-folder', async (_event, absPath: string) => {
		shell.showItemInFolder(absPath);
	});

	ipcMain.handle('inkwell:open-external', async (_event, url: string) => {
		const parsed = new URL(url);
		if (parsed.protocol !== 'https:' && parsed.protocol !== 'mailto:') {
			throw new Error('External URL scheme is not allowed');
		}
		await shell.openExternal(url);
	});

	// Download a pair of spellcheck-dictionary files (aff + dic) into a target
	// folder. Runs in main so it bypasses the renderer's CORS / web-security
	// constraints and gives us a single retry layer with explicit error reporting.
	ipcMain.handle('inkwell:download-dictionary', async (_event, args: { lang: string; pkg: string; destDir: string }): Promise<{ ok: boolean; bytes?: number; error?: string }> => {
		try {
			if (!args || typeof args.lang !== 'string' || typeof args.pkg !== 'string' || typeof args.destDir !== 'string') {
				return { ok: false, error: 'invalid-args' };
			}
			// Only allow dictionary-* packages to keep this surface tight.
			if (!/^dictionary-[a-z0-9_-]+$/.test(args.pkg)) {
				return { ok: false, error: 'package-not-allowed' };
			}
			await fs.mkdir(args.destDir, { recursive: true });
			const fetchOne = async (urls: string[]): Promise<string | null> => {
				for (const u of urls) {
					try {
						const r = await fetch(u, { redirect: 'follow' });
						if (r.ok) { return await r.text(); }
					} catch { /* try next */ }
				}
				return null;
			};
			const affUrls = [
				`https://unpkg.com/${args.pkg}/index.aff`,
				`https://cdn.jsdelivr.net/npm/${args.pkg}/index.aff`,
			];
			const dicUrls = [
				`https://unpkg.com/${args.pkg}/index.dic`,
				`https://cdn.jsdelivr.net/npm/${args.pkg}/index.dic`,
			];
			const aff = await fetchOne(affUrls);
			if (!aff) { return { ok: false, error: 'aff-fetch-failed' }; }
			const dic = await fetchOne(dicUrls);
			if (!dic) { return { ok: false, error: 'dic-fetch-failed' }; }
			await fs.writeFile(path.join(args.destDir, 'index.aff'), aff, 'utf8');
			await fs.writeFile(path.join(args.destDir, 'index.dic'), dic, 'utf8');
			return { ok: true, bytes: aff.length + dic.length };
		} catch (e) {
			return { ok: false, error: e instanceof Error ? e.message : String(e) };
		}
	});

	// ─── AI provider proxy ─────────────────────────────────────────────
	//
	// The renderer runs on a vscode-file:// (or file://) origin. Many AI
	// provider APIs either don't send CORS headers for those origins or
	// reject the preflight on custom auth headers like `x-goog-api-key`.
	// Routing the request through main bypasses CORS entirely (Node fetch
	// doesn't enforce it). Two channels:
	//   inkwell:ai-fetch      — non-streaming: request/response in one shot
	//   inkwell:ai-stream     — streaming: chunks are forwarded as events
	//                            inkwell:ai-stream-chunk { streamId, type, … }
	//
	// Hosts are allow-listed to a known set of providers + localhost (for
	// Ollama / LM Studio / llama.cpp / user-custom local endpoints).

	const AI_HOST_ALLOW = new Set([
		'api.anthropic.com',
		'api.openai.com',
		'generativelanguage.googleapis.com',
		'api.cohere.ai',
		'api.cohere.com',
		'api.mistral.ai',
		'api.deepseek.com',
		'api.groq.com',
		'api.x.ai',
		'openrouter.ai',
	]);
	function isAllowedAiHost(rawUrl: string): boolean {
		try {
			const u = new URL(rawUrl);
			if (AI_HOST_ALLOW.has(u.hostname)) { return u.protocol === 'https:'; }
			// Allow local addresses for Ollama / LM Studio / llama.cpp / custom.
			if (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1') { return true; }
			// RFC 1918 private ranges — for LAN ollama hosts.
			if (/^10\./.test(u.hostname) || /^192\.168\./.test(u.hostname) || /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(u.hostname)) { return true; }
		} catch { /* fall through */ }
		return false;
	}

	ipcMain.handle('inkwell:ai-fetch', async (_event, args: { url: string; method?: string; headers?: Record<string, string>; body?: string }): Promise<{ ok: boolean; status?: number; body?: string; error?: string }> => {
		try {
			if (!args || typeof args.url !== 'string') { return { ok: false, error: 'invalid-args' }; }
			if (!isAllowedAiHost(args.url)) { return { ok: false, error: 'host-not-allowed' }; }
			const r = await fetch(args.url, {
				method: args.method ?? 'GET',
				headers: args.headers ?? {},
				body: args.body,
			});
			const body = await r.text();
			return { ok: r.ok, status: r.status, body };
		} catch (e) {
			return { ok: false, error: e instanceof Error ? e.message : String(e) };
		}
	});

	ipcMain.handle('inkwell:ai-stream', async (event, args: { url: string; method?: string; headers?: Record<string, string>; body?: string; streamId: string }): Promise<{ ok: boolean; status?: number; error?: string }> => {
		const wc = event.sender;
		const sid = args?.streamId;
		const send = (payload: unknown) => { if (!wc.isDestroyed()) { wc.send('inkwell:ai-stream-chunk', payload); } };
		try {
			if (!args || typeof args.url !== 'string' || typeof sid !== 'string') { return { ok: false, error: 'invalid-args' }; }
			if (!isAllowedAiHost(args.url)) { return { ok: false, error: 'host-not-allowed' }; }
			const r = await fetch(args.url, {
				method: args.method ?? 'POST',
				headers: args.headers ?? {},
				body: args.body,
			});
			if (!r.ok || !r.body) {
				const errBody = await r.text().catch(() => '');
				send({ streamId: sid, type: 'error', status: r.status, error: errBody.slice(0, 400) });
				return { ok: false, status: r.status, error: errBody.slice(0, 400) };
			}
			const reader = r.body.getReader();
			const decoder = new TextDecoder();
			while (true) {
				const { value, done } = await reader.read();
				if (done) { break; }
				if (wc.isDestroyed()) { break; }
				send({ streamId: sid, type: 'chunk', data: decoder.decode(value, { stream: true }) });
			}
			send({ streamId: sid, type: 'end' });
			return { ok: true, status: r.status };
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			send({ streamId: sid, type: 'error', error: msg });
			return { ok: false, error: msg };
		}
	});

	// Update the Windows title-bar overlay colors so the native min/max/close
	// buttons match the active theme. No-op on non-Windows.
	ipcMain.handle('inkwell:set-titlebar-theme', async (event, args: { bg: string; fg: string }) => {
		const wc = event.sender;
		const win = BrowserWindow.fromWebContents(wc);
		if (!win) { return { ok: false }; }
		try {
			// setTitleBarOverlay is Windows-only; throws on macOS/Linux.
			(win as unknown as { setTitleBarOverlay?: (o: { color: string; symbolColor: string }) => void })
				.setTitleBarOverlay?.({ color: args.bg, symbolColor: args.fg });
			// Also keep the background color in sync so we don't flash white on resize.
			win.setBackgroundColor(args.bg);
			return { ok: true };
		} catch {
			return { ok: false };
		}
	});

	// Secret storage handlers — back the renderer's `secrets` bridge with safeStorage.
	ipcMain.handle('inkwell:secret-get', async (_event, key: unknown): Promise<string | null> => {
		if (!isValidSecretKey(key)) { throw new Error('Invalid secret key'); }
		if (!safeStorage.isEncryptionAvailable()) { return null; }
		const map = await readSecretsFile();
		const enc = map[key];
		if (!enc) { return null; }
		try { return safeStorage.decryptString(Buffer.from(enc, 'base64')); }
		catch { return null; }
	});

	ipcMain.handle('inkwell:secret-set', async (_event, args: { key: unknown; value: unknown }): Promise<{ ok: boolean; reason?: string }> => {
		if (!isValidSecretKey(args?.key)) { return { ok: false, reason: 'invalid-key' }; }
		if (typeof args.value !== 'string') { return { ok: false, reason: 'invalid-value' }; }
		if (!safeStorage.isEncryptionAvailable()) { return { ok: false, reason: 'no-encryption' }; }
		const map = await readSecretsFile();
		if (args.value === '') {
			delete map[args.key];
		} else {
			map[args.key] = safeStorage.encryptString(args.value).toString('base64');
		}
		await writeSecretsFile(map);
		return { ok: true };
	});

	ipcMain.handle('inkwell:secret-delete', async (_event, key: unknown): Promise<{ ok: boolean }> => {
		if (!isValidSecretKey(key)) { return { ok: false }; }
		const map = await readSecretsFile();
		if (map[key] !== undefined) {
			delete map[key];
			await writeSecretsFile(map);
		}
		return { ok: true };
	});

	ipcMain.handle('inkwell:secret-available', async (): Promise<boolean> => safeStorage.isEncryptionAvailable());

	ipcMain.handle('inkwell:register-hotkey', async (event, args: { accelerator: string; payloadId: string }) => {
		const wc = event.sender;
		const existing = registeredHotkeys.get(args.payloadId);
		if (existing) {
			globalShortcut.unregister(existing.accelerator);
			registeredHotkeys.delete(args.payloadId);
		}
		const ok = globalShortcut.register(args.accelerator, () => {
			if (!wc.isDestroyed()) {
				wc.send('inkwell:hotkey-fired', { payloadId: args.payloadId });
				const win = BrowserWindow.fromWebContents(wc);
				if (win) { win.show(); win.focus(); }
			}
		});
		if (ok) { registeredHotkeys.set(args.payloadId, { accelerator: args.accelerator, webContentsId: wc.id }); }
		wc.once('destroyed', () => {
			const rec = registeredHotkeys.get(args.payloadId);
			if (rec && rec.webContentsId === wc.id) {
				globalShortcut.unregister(rec.accelerator);
				registeredHotkeys.delete(args.payloadId);
			}
		});
		return { ok };
	});
}

app.whenReady().then(() => registerInkwellIpc()).catch(() => { /* ignore */ });
app.on('will-quit', () => { globalShortcut.unregisterAll(); });
