/*---------------------------------------------------------------------------------------------
 *  Inkwell — settings dialog.
 *
 *  Theme, accessibility, API keys, daily goal, beat template — and a calendar
 *  heatmap of writing days (part of M18).
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { useProjectContext } from '../state/ProjectContext.js';
import { useWritingSession } from '../state/WritingSession.js';
import { applyTheme, readTheme, ThemeName } from '../state/Theme.js';
// i18n module exists but no UI strings have been routed through t() yet, so
// exposing an "interface language" picker would lie to the user. The
// manuscript language picker below is what's actually wired up.
import { readWellness, writeWellness, WellnessState } from '../state/Wellness.js';
import { isCrashOptIn, setCrashOptIn } from '../state/CrashReporter.js';
import { readBanned, writeBanned } from '../state/BannedPhrases.js';
import { readAuthor, writeAuthor, AuthorIdentity } from '../state/AuthorIdentity.js';
import { ALL_LANGS, listInstalledLanguages, downloadLanguage, removeLanguage, type SpellLang } from '../services/spellcheck.js';
import { GENRES, TONES, getGenre, setGenre, getTone, setTone, type GenreId } from '../services/aiPresets.js';
import { PROVIDER_PRESETS, presetFor, testProviderConnection, fetchProviderModels, readCachedModels, type ProviderConfigV2 } from '../services/aiProviders.js';
import { getMonthlyCap, setMonthlyCap, thisMonthCost } from '../services/costMeter.js';
import { getSecret, setSecret, deleteSecret, SECRET_KEYS } from '../services/secretStore.js';
import { X } from './icons.js';

const THEMES: Array<{ id: ThemeName; label: string; tip: string }> = [
	{ id: 'cream', label: 'Cream', tip: 'Warm paper. The default Inkwell look.' },
	{ id: 'white', label: 'White', tip: 'Clean white background, blue-black ink.' },
	{ id: 'dark', label: 'Dark', tip: 'Slate background, light ink — easy on the eyes at night.' },
	{ id: 'amoled', label: 'AMOLED Black', tip: 'True black for OLED displays.' },
];

export function SettingsDialog({ onClose }: { onClose: () => void }) {
	const { project, updateManifest } = useProjectContext();
	const session = useWritingSession();
	const initialTheme = React.useRef(readTheme()).current;
	const [theme, setThemeState] = React.useState(() => readTheme());

	// Revert the theme to its starting value if the user closes without applying.
	const cancelAndRevert = React.useCallback(() => {
		applyTheme(initialTheme);
		onClose();
	}, [initialTheme, onClose]);
	const [dailyGoal, setDailyGoalLocal] = React.useState(session.dailyGoal);
	const [wordGoal, setWordGoal] = React.useState(project?.wordGoal ?? 80000);
	const [genre, setGenre] = React.useState(project?.genre ?? '');
	const [manuscriptLang, setManuscriptLang] = React.useState<string>(() => project?.language ?? 'en');
	React.useEffect(() => { if (project?.language) { setManuscriptLang(project.language); } }, [project?.language]);
	const [wellness, setWellness] = React.useState<WellnessState>(() => readWellness());
	const [crashOptIn, setCrashOptInState] = React.useState<boolean>(() => isCrashOptIn());
	const [banned, setBanned] = React.useState<string>('');
	React.useEffect(() => { readBanned().then(arr => setBanned(arr.join('\n'))); }, []);
	const [aiGenre, setAiGenre] = React.useState<GenreId>(() => getGenre());
	const [aiTone, setAiTone] = React.useState<string>(() => getTone());
	const [monthlyCap, setMonthlyCapLocal] = React.useState<number>(() => getMonthlyCap());
	const [currentSpend, setCurrentSpend] = React.useState(0);
	React.useEffect(() => { thisMonthCost().then(r => setCurrentSpend(r.usd)); }, []);
	const [author, setAuthor] = React.useState<AuthorIdentity>(() => readAuthor());
	// Single AI-provider config. Used for every AI call regardless of weight —
	// the old heavy/light split was overengineered for a single-author tool.
	const [aiProv, setAiProv] = React.useState<ProviderConfigV2>(() => readProviderConfigLocal());
	React.useEffect(() => {
		getSecret(SECRET_KEYS.aiApiKey).then(k => setAiProv(c => c.apiKey ? c : { ...c, apiKey: k }));
	}, []);
	const [bannedOpen, setBannedOpen] = React.useState(false);
	const [langStatus, setLangStatus] = React.useState<Partial<Record<SpellLang, 'bundled' | 'downloaded' | 'missing'>>>({});
	const [langBusy, setLangBusy] = React.useState<SpellLang | null>(null);
	const [langError, setLangError] = React.useState<string | null>(null);
	const refreshLanguages = React.useCallback(async () => {
		try { setLangStatus(await listInstalledLanguages()); } catch { /* skip */ }
	}, []);
	React.useEffect(() => { refreshLanguages(); }, [refreshLanguages]);

	const onApply = async () => {
		applyTheme(theme);
		writeWellness(wellness);
		setCrashOptIn(crashOptIn);
		await writeBanned(banned.split('\n').map(s => s.trim()).filter(Boolean));
		setGenre(aiGenre);
		setTone(aiTone);
		setMonthlyCap(monthlyCap);
		writeAuthor(author);
		await writeProviderConfigLocal(aiProv);
		await session.setDailyGoal(dailyGoal);
		if (project) {
			await updateManifest(m => ({ ...m, wordGoal, genre, language: manuscriptLang }));
		}
		onClose();
	};

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
				<div className="mh">
					<div className="label">Settings</div>
					<h2>Preferences</h2>
					<button className="x" onClick={onClose}><X size={14} /></button>
				</div>
				<div className="modal-body" style={{ maxHeight: '60vh' }}>
					<Section title="Appearance">
						<div className="theme-grid">
							{THEMES.map(t => (
								<label key={t.id} className={'theme-swatch ' + t.id + (theme.name === t.id ? ' on' : '')}>
									<input type="radio" name="theme" checked={theme.name === t.id}
										onChange={() => {
											const next = { ...theme, name: t.id };
											setThemeState(next);
											applyTheme(next);   // live preview — the whole UI re-skins instantly
										}} />
									<div className="theme-preview" />
									<div className="theme-label">{t.label}</div>
									<div className="theme-tip">{t.tip}</div>
								</label>
							))}
						</div>
					</Section>

					<Section title="Manuscript language">
						<label className="opt-row">
							<div style={{ flex: 1 }}>
								<div>Primary language</div>
								<div className="sub">Used by spellcheck, French typography, and the Insights NLP analyzer when a scene doesn't override it via its own <code>language:</code> frontmatter. Stored in <code>inkwell.json</code>.</div>
							</div>
							<select value={manuscriptLang} onChange={e => setManuscriptLang(e.target.value)} style={{ width: 180 }} disabled={!project}>
								{ALL_LANGS.map(L => <option key={L.id} value={L.id}>{L.label}</option>)}
							</select>
						</label>
					</Section>

					<Section title="Spellcheck dictionaries">
						<div className="sub" style={{ marginBottom: 10 }}>
							Offline spellcheck — runs entirely on your machine, no network calls during use. English, French, and Spanish ship bundled. Other languages download once (1-5 MB each) and stay available offline forever after.
						</div>
						{langError && <div className="export-error" style={{ marginBottom: 8 }}>{langError}</div>}
						<div className="lang-installed">
							{ALL_LANGS.filter(L => (langStatus[L.id] ?? 'missing') !== 'missing').map(L => {
								const status = langStatus[L.id] ?? 'missing';
								return (
									<div key={L.id} className={'lang-chip lang-' + status}>
										<strong>{L.label}</strong>
										<span className="lang-id">{L.id}</span>
										{status === 'bundled' && <span className="lang-tag lang-tag-bundled">Bundled</span>}
										{status === 'downloaded' && (
											<>
												<span className="lang-tag lang-tag-downloaded">Downloaded</span>
												<button className="btn ghost btn-tiny" disabled={langBusy !== null} onClick={async () => {
													setLangBusy(L.id);
													try { await removeLanguage(L.id); await refreshLanguages(); }
													finally { setLangBusy(null); }
												}}>Remove</button>
											</>
										)}
									</div>
								);
							})}
						</div>
						<div className="opt-row" style={{ marginTop: 10 }}>
							<div style={{ flex: 1 }}>
								<div>Add a language</div>
								<div className="sub">Pick from the list to download. {langBusy && <span>Downloading {ALL_LANGS.find(l => l.id === langBusy)?.label}…</span>}</div>
							</div>
							<select
								disabled={langBusy !== null}
								value=""
								onChange={async e => {
									const id = e.target.value as SpellLang;
									if (!id) { return; }
									setLangBusy(id); setLangError(null);
									try {
										await downloadLanguage(id);
										await refreshLanguages();
									} catch (err) {
										setLangError(err instanceof Error ? err.message : String(err));
									} finally { setLangBusy(null); }
								}}
								style={{ width: 220 }}
							>
								<option value="">— pick a language —</option>
								{ALL_LANGS.filter(L => (langStatus[L.id] ?? 'missing') === 'missing').map(L => (
									<option key={L.id} value={L.id}>{L.label} (~{L.sizeKB} KB)</option>
								))}
							</select>
						</div>
					</Section>

					<Section title="Accessibility">
						<label className="opt-row">
							<input type="checkbox" checked={theme.dyslexic}
								onChange={e => { const n = { ...theme, dyslexic: e.target.checked }; setThemeState(n); applyTheme(n); }} />
							<div>
								<div>Dyslexia-friendly font</div>
								<div className="sub">Switches body text to OpenDyslexic / Atkinson Hyperlegible.</div>
							</div>
						</label>
						<label className="opt-row">
							<input type="checkbox" checked={theme.colorblind}
								onChange={e => { const n = { ...theme, colorblind: e.target.checked }; setThemeState(n); applyTheme(n); }} />
							<div>
								<div>Color-blind safe palette</div>
								<div className="sub">Replaces red/green accents with deuteranopia-safe pairs.</div>
							</div>
						</label>
					</Section>

					<Section title="AI Assistant">
						<ProviderEditor cfg={aiProv} onChange={setAiProv}
							hint="Used only when you invoke an AI action. Advisory readings and manuscript chat do not alter prose; drafting alternatives are explicit opt-in actions. Local providers (Ollama / LM Studio) are free; cloud providers may charge per request." />
						<label className="opt-row">
							<div style={{ flex: 1 }}>
								<div>AI genre preset</div>
								<div className="sub">Provides a genre lens for advisory reading and drafting. It is context, not a rule for normalizing your voice.</div>
							</div>
							<select value={aiGenre} onChange={e => setAiGenre(e.target.value as GenreId)} style={{ width: 220 }}>
								{GENRES.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
							</select>
						</label>
						<label className="opt-row">
							<div style={{ flex: 1 }}>
								<div>Default tone</div>
								<div className="sub">Applied only when you explicitly request a drafting alternative.</div>
							</div>
							<select value={aiTone} onChange={e => setAiTone(e.target.value)} style={{ width: 220 }}>
								{TONES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
							</select>
						</label>
						<label className="opt-row">
							<div style={{ flex: 1 }}>
								<div>Monthly spend cap (USD)</div>
								<div className="sub">When this month's spend hits the cap, AI calls automatically fall back to the local provider. 0 disables the cap. <strong>This month so far: ${currentSpend.toFixed(2)}</strong></div>
							</div>
							<input type="number" min="0" step="5" value={monthlyCap} onChange={e => setMonthlyCapLocal(Number(e.target.value))} style={{ width: 100 }} />
						</label>
						<label className="opt-row">
							<div style={{ flex: 1 }}>
								<div>Banned phrases</div>
								<div className="sub">Phrases the AI must never use, and that are flagged in your own prose as you type. Empty by default.</div>
							</div>
							<button className="btn ghost" onClick={() => setBannedOpen(true)}>
								{(() => { const n = banned.split('\n').map(s => s.trim()).filter(Boolean).length; return n === 0 ? 'Add phrases…' : `Edit (${n})`; })()}
							</button>
						</label>
					</Section>

					<Section title="Author identity">
						<div className="sub" style={{ marginBottom: 10 }}>
							Used by the Shunn manuscript-format exporter and the query-letter generator. Stored locally on this machine, never sent anywhere on its own.
						</div>
						<label className="opt-row">
							<div style={{ flex: 1 }}><div>Legal name</div><div className="sub">Appears in the manuscript header.</div></div>
							<input value={author.legalName} onChange={e => setAuthor(a => ({ ...a, legalName: e.target.value }))} style={{ width: 240 }} />
						</label>
						<label className="opt-row">
							<div style={{ flex: 1 }}><div>Pen name</div><div className="sub">If different. Printed as "by Pen Name" on the title page.</div></div>
							<input value={author.penName} onChange={e => setAuthor(a => ({ ...a, penName: e.target.value }))} style={{ width: 240 }} />
						</label>
						<label className="opt-row">
							<div style={{ flex: 1 }}><div>Address</div></div>
							<input value={author.addressLine1} onChange={e => setAuthor(a => ({ ...a, addressLine1: e.target.value }))} style={{ width: 240 }} />
						</label>
						<label className="opt-row">
							<div style={{ flex: 1 }}><div>Address line 2</div></div>
							<input value={author.addressLine2} onChange={e => setAuthor(a => ({ ...a, addressLine2: e.target.value }))} style={{ width: 240 }} />
						</label>
						<label className="opt-row">
							<div style={{ flex: 1 }}><div>City · region · postal</div></div>
							<div style={{ display: 'flex', gap: 6 }}>
								<input value={author.city} placeholder="City" onChange={e => setAuthor(a => ({ ...a, city: e.target.value }))} style={{ width: 100 }} />
								<input value={author.stateRegion} placeholder="State/region" onChange={e => setAuthor(a => ({ ...a, stateRegion: e.target.value }))} style={{ width: 80 }} />
								<input value={author.postalCode} placeholder="Postal" onChange={e => setAuthor(a => ({ ...a, postalCode: e.target.value }))} style={{ width: 60 }} />
							</div>
						</label>
						<label className="opt-row">
							<div style={{ flex: 1 }}><div>Country</div></div>
							<input value={author.country} onChange={e => setAuthor(a => ({ ...a, country: e.target.value }))} style={{ width: 240 }} />
						</label>
						<label className="opt-row">
							<div style={{ flex: 1 }}><div>Email · phone</div></div>
							<div style={{ display: 'flex', gap: 6 }}>
								<input value={author.email} placeholder="email" onChange={e => setAuthor(a => ({ ...a, email: e.target.value }))} style={{ width: 140 }} />
								<input value={author.phone} placeholder="phone" onChange={e => setAuthor(a => ({ ...a, phone: e.target.value }))} style={{ width: 100 }} />
							</div>
						</label>
						<label className="opt-row">
							<div style={{ flex: 1 }}><div>Agency</div><div className="sub">If represented. Replaces the address block with "c/o Agency".</div></div>
							<input value={author.agency ?? ''} onChange={e => setAuthor(a => ({ ...a, agency: e.target.value }))} style={{ width: 240 }} />
						</label>
					</Section>

					<Section title="Goals">
						<label className="opt-row">
							<div style={{ flex: 1 }}>
								<div>Daily word goal</div>
								<div className="sub">Used for the streak counter & sprint targets.</div>
							</div>
							<input type="number" min="0" step="50" value={dailyGoal} onChange={e => setDailyGoalLocal(Number(e.target.value))} style={{ width: 100 }} />
						</label>
						{project && (
							<>
								<label className="opt-row">
									<div style={{ flex: 1 }}>
										<div>Manuscript target ({project.title})</div>
										<div className="sub">Long-form word goal for this project. Persisted to <code>inkwell.json</code>.</div>
									</div>
									<input type="number" min="0" step="1000" value={wordGoal} onChange={e => setWordGoal(Number(e.target.value))} style={{ width: 100 }} />
								</label>
								<label className="opt-row">
									<div style={{ flex: 1 }}>
										<div>Genre</div>
										<div className="sub">Used to compare diagnostics against genre averages.</div>
									</div>
									<input type="text" value={genre} onChange={e => setGenre(e.target.value)} style={{ width: 200 }} />
								</label>
							</>
						)}
					</Section>

					<Section title="Wellness">
						<label className="opt-row">
							<input type="checkbox" checked={wellness.noComparison}
								onChange={e => setWellness(w => ({ ...w, noComparison: e.target.checked }))} />
							<div>
								<div>No-comparison mode</div>
								<div className="sub">Hides "vs. canon" charts in Review. Compare to yesterday-you instead of Hemingway.</div>
							</div>
						</label>
						<label className="opt-row">
							<input type="checkbox" checked={wellness.antiDoomscroll}
								onChange={e => setWellness(w => ({ ...w, antiDoomscroll: e.target.checked }))} />
							<div>
								<div>Anti-doomscroll break prompt</div>
								<div className="sub">After 90 minutes of editor focus, a gentle overlay invites you to stretch. Dismissable.</div>
							</div>
						</label>
						<label className="opt-row">
							<input type="checkbox" checked={wellness.compassionQuote}
								onChange={e => setWellness(w => ({ ...w, compassionQuote: e.target.checked }))} />
							<div>
								<div>Compassion quotes</div>
								<div className="sub">Show a writer-friendly quote on the welcome screen and after sprints.</div>
							</div>
						</label>
					</Section>

					<Section title="Privacy">
						<label className="opt-row">
							<input type="checkbox" checked={crashOptIn}
								onChange={e => setCrashOptInState(e.target.checked)} />
							<div>
								<div>Local crash log</div>
								<div className="sub">When something breaks, append the stack to <code>~/.inkwell/crashes.log</code>. No network, no telemetry. Useful when you want to file a bug report.</div>
							</div>
						</label>
					</Section>

					<Section title="Writing days">
						<HeatmapCalendar activity={session.activity} dailyGoal={session.dailyGoal} />
						<div className="sub" style={{ marginTop: 8 }}>
							Streak: <strong>{session.streak}</strong> day{session.streak === 1 ? '' : 's'}. (2-day leniency: missing a single day doesn't break it.)
						</div>
					</Section>
				</div>
				<div className="modal-footer">
					<div className="spacer" />
					<button className="btn" onClick={cancelAndRevert}>Cancel</button>
					<button className="btn primary" onClick={onApply}>Apply</button>
				</div>
			</div>
			{bannedOpen && (
				<div className="modal-veil" onClick={() => setBannedOpen(false)} style={{ zIndex: 12 }}>
					<div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
						<div className="mh">
							<div className="label">AI Assistant</div>
							<h2>Banned phrases</h2>
							<button className="x" onClick={() => setBannedOpen(false)}><X size={14} /></button>
						</div>
						<div className="modal-body" style={{ maxHeight: '50vh' }}>
							<div className="sub" style={{ marginBottom: 10 }}>
								One per line. Phrases listed here are flagged in your own prose as you type and appended to every AI prompt as "do not use these". Apply the settings dialog to save.
							</div>
							<textarea
								value={banned}
								onChange={e => setBanned(e.target.value)}
								rows={16}
								placeholder={'ghost of a smile\nbreath hitched\neyes like storms'}
								style={{ width: '100%', fontFamily: 'var(--mono)', fontSize: 12, padding: 8 }}
							/>
						</div>
						<div className="modal-footer">
							<div className="spacer" />
							<button className="btn primary" onClick={() => setBannedOpen(false)}>Done</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
	return (
		<div className="settings-section">
			<div className="settings-section-h">{title}</div>
			{children}
		</div>
	);
}

function readProviderConfigLocal(): ProviderConfigV2 {
	// New single-slot key, with fallback to the legacy heavy/light blobs so
	// users with an existing config don't lose it on upgrade.
	try {
		const raw = localStorage.getItem('inkwell.aiProvider');
		if (raw) {
			const parsed = JSON.parse(raw) as ProviderConfigV2;
			if (parsed?.id) { return parsed; }
		}
	} catch { /* skip */ }
	try {
		const legacy = localStorage.getItem('inkwell.aiProvider.heavy') ?? localStorage.getItem('inkwell.aiProvider.light');
		if (legacy) {
			const parsed = JSON.parse(legacy) as ProviderConfigV2;
			if (parsed?.id) { return parsed; }
		}
	} catch { /* skip */ }
	return { id: 'local' };
}

async function writeProviderConfigLocal(cfg: ProviderConfigV2): Promise<void> {
	const { apiKey, ...rest } = cfg;
	try { localStorage.setItem('inkwell.aiProvider', JSON.stringify(rest)); } catch { /* skip */ }
	// Clean up legacy blobs so they don't shadow the new single config on
	// the next launch.
	try { localStorage.removeItem('inkwell.aiProvider.heavy'); localStorage.removeItem('inkwell.aiProvider.light'); } catch { /* skip */ }
	if (apiKey && apiKey.length > 0) { await setSecret(SECRET_KEYS.aiApiKey, apiKey); }
	else { await deleteSecret(SECRET_KEYS.aiApiKey); }
	// Also drop legacy secrets so nothing lingers in safeStorage.
	try { await deleteSecret(SECRET_KEYS.heavyApiKey); await deleteSecret(SECRET_KEYS.lightApiKey); await deleteSecret(SECRET_KEYS.anthropicLegacy); } catch { /* skip */ }
}

function ProviderEditor({ label, cfg, onChange, hint }: {
	label?: string; cfg: ProviderConfigV2; onChange: (c: ProviderConfigV2) => void; hint: string;
}) {
	const [keyVisible, setKeyVisible] = React.useState(false);
	const [testing, setTesting] = React.useState(false);
	const [testResult, setTestResult] = React.useState<{ ok: boolean; message: string } | null>(null);
	const [refreshing, setRefreshing] = React.useState(false);
	const [refreshMsg, setRefreshMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
	const [liveModels, setLiveModels] = React.useState<string[] | null>(() => {
		const cached = readCachedModels(cfg.id);
		return cached?.models ?? null;
	});
	// Re-read cache when provider switches.
	React.useEffect(() => {
		const cached = readCachedModels(cfg.id);
		setLiveModels(cached?.models ?? null);
		setRefreshMsg(null);
	}, [cfg.id]);

	const preset = presetFor(cfg.id);
	const modelChoices: string[] = liveModels && liveModels.length > 0
		? liveModels
		: (preset?.suggestedModels ?? []);

	const refreshModels = async () => {
		setRefreshing(true); setRefreshMsg(null);
		const res = await fetchProviderModels(cfg);
		if (res.ok) {
			setLiveModels(res.models);
			setRefreshMsg({ ok: true, text: `${res.models.length} model${res.models.length === 1 ? '' : 's'} fetched` });
		} else {
			setRefreshMsg({ ok: false, text: res.message });
		}
		setRefreshing(false);
	};

	const onProviderChange = (id: string) => {
		// Switching provider — clear model + baseUrl so we pick up the new defaults
		const next = presetFor(id);
		onChange({
			id,
			model: next?.defaultModel,
			apiKey: cfg.id === id ? cfg.apiKey : '',
			baseUrl: next?.defaultBaseUrl,
		});
		setTestResult(null);
	};

	const runTest = async () => {
		setTesting(true); setTestResult(null);
		try { setTestResult(await testProviderConnection(cfg)); }
		finally { setTesting(false); }
	};

	return (
		<div className="provider-editor">
			<div className="provider-editor-h">
				{label && <strong>{label}</strong>}
				<span className="provider-editor-hint">{hint}</span>
			</div>
			<div className="provider-editor-row">
				<select value={cfg.id} onChange={e => onProviderChange(e.target.value)} style={{ width: 220 }}>
					{PROVIDER_PRESETS.map(p => (
						<option key={p.id} value={p.id}>{p.label}{p.isLocal ? '' : ''}</option>
					))}
				</select>
				{preset?.requiresApiKey && (
					<>
						<input
							type={keyVisible ? 'text' : 'password'}
							placeholder={preset.keyHint || 'API key'}
							value={cfg.apiKey ?? ''}
							onChange={e => onChange({ ...cfg, apiKey: e.target.value })}
							style={{ width: 180 }}
						/>
						<button className="provider-key-toggle" onClick={() => setKeyVisible(v => !v)} title={keyVisible ? 'Hide' : 'Show'}>
							{keyVisible ? '○' : '●'}
						</button>
					</>
				)}
				<button className="btn ghost" onClick={runTest} disabled={testing}>
					{testing ? 'Testing…' : 'Test'}
				</button>
			</div>
			{(preset?.defaultBaseUrl !== undefined || preset?.kind === 'ollama') && (
				<div className="provider-editor-row" style={{ marginTop: 6 }}>
					<label style={{ fontSize: 10.5, color: 'var(--ink-mute)', minWidth: 50 }}>Base URL</label>
					<input
						type="text"
						placeholder={preset?.defaultBaseUrl || 'http://localhost:11434'}
						value={cfg.baseUrl ?? ''}
						onChange={e => onChange({ ...cfg, baseUrl: e.target.value })}
						style={{ flex: 1 }}
					/>
				</div>
			)}
			{preset && preset.kind !== 'local' && (
				<>
					<div className="provider-editor-row" style={{ marginTop: 6 }}>
						<label style={{ fontSize: 10.5, color: 'var(--ink-mute)', minWidth: 50 }}>Model</label>
						{modelChoices.length > 0 ? (
							<select
								value={modelChoices.includes(cfg.model ?? '') ? cfg.model : 'CUSTOM'}
								onChange={e => onChange({ ...cfg, model: e.target.value === 'CUSTOM' ? cfg.model : e.target.value })}
								style={{ width: 220 }}
							>
								{modelChoices.map(m => <option key={m} value={m}>{m}</option>)}
								<option value="CUSTOM">— custom (enter below) —</option>
							</select>
						) : null}
						<input
							type="text"
							placeholder={preset.defaultModel || 'model name'}
							value={cfg.model ?? ''}
							onChange={e => onChange({ ...cfg, model: e.target.value })}
							style={{ flex: 1 }}
						/>
						<button
							className="btn ghost"
							onClick={refreshModels}
							disabled={refreshing}
							title="Fetch the current list of models from the provider's API. Cached locally so you don't pay this round-trip every time."
						>
							{refreshing ? 'Refreshing…' : 'Refresh'}
						</button>
					</div>
					{refreshMsg && (
						<div className={'provider-test-result ' + (refreshMsg.ok ? 'ok' : 'err')}>
							{refreshMsg.ok ? '✓' : '✗'} {refreshMsg.text}
						</div>
					)}
					{liveModels && liveModels.length > 0 && (
						<div className="provider-editor-notes" style={{ marginTop: 2 }}>
							Showing {liveModels.length} live model{liveModels.length === 1 ? '' : 's'} from {preset.label}.
						</div>
					)}
				</>
			)}
			{preset?.notes && (
				<div className="provider-editor-notes">
					{preset.notes}
					{preset.keyDocsUrl && (
						<> · <a href={preset.keyDocsUrl} target="_blank" rel="noopener noreferrer" onClick={e => e.preventDefault()}>Get a key →</a></>
					)}
				</div>
			)}
			{testResult && (
				<div className={'provider-test-result ' + (testResult.ok ? 'ok' : 'err')}>
					{testResult.ok ? '✓' : '✗'} {testResult.message}
				</div>
			)}
		</div>
	);
}

function HeatmapCalendar({ activity, dailyGoal }: { activity: Record<string, { words: number; minutes: number }>; dailyGoal: number }) {
	const weeks = 26;
	const today = new Date();
	const cells: Array<{ key: string; words: number }> = [];
	for (let i = 0; i < weeks * 7; i++) {
		const d = new Date(today);
		d.setDate(today.getDate() - (weeks * 7 - 1 - i));
		const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
		cells.push({ key, words: activity[key]?.words ?? 0 });
	}
	const grouped: Array<Array<{ key: string; words: number }>> = [];
	for (let w = 0; w < weeks; w++) {
		grouped.push(cells.slice(w * 7, (w + 1) * 7));
	}
	const lvl = (w: number) => {
		if (w === 0) { return 0; }
		if (w < dailyGoal * 0.3) { return 1; }
		if (w < dailyGoal * 0.7) { return 2; }
		if (w < dailyGoal) { return 3; }
		return 4;
	};
	return (
		<div className="heatmap">
			{grouped.map((week, i) => (
				<div key={i} className="heatmap-col">
					{week.map(c => (
						<div key={c.key} className={'heatmap-cell lvl-' + lvl(c.words)} title={`${c.key}: ${c.words.toLocaleString()} words`} />
					))}
				</div>
			))}
		</div>
	);
}
