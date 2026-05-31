/*---------------------------------------------------------------------------------------------
 *  Inkwell — submission tracker dialog.
 *
 *  Browne calls the slush pile a one-shot crucible; Bingham gives the agent-query
 *  workflow that this dialog implements: log a query the day it goes out, mark
 *  the response, follow up at six weeks if silence.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import {
	listSubmissions, addSubmission, updateSubmission, deleteSubmission,
	needsFollowUp, daysSinceSent, type Submission, type SubmissionStatus,
} from '../services/submissionsService.js';
import { useProject } from '../state/ProjectContext.js';
import { X } from './icons.js';
import { confirm } from './Dialogs.js';

const STATUSES: SubmissionStatus[] = ['drafted', 'queried', 'partial', 'full', 'offer', 'rejection', 'withdrawn'];

interface Props { onClose: () => void; }

export function SubmissionsDialog({ onClose }: Props) {
	const project = useProject();
	const [subs, setSubs] = React.useState<Submission[]>([]);
	const [busy, setBusy] = React.useState(true);
	const [editing, setEditing] = React.useState<Submission | null>(null);
	const [adding, setAdding] = React.useState(false);

	const refresh = React.useCallback(async () => {
		setBusy(true);
		try { setSubs(await listSubmissions()); }
		finally { setBusy(false); }
	}, []);

	React.useEffect(() => { refresh(); }, [refresh]);

	const followUps = subs.filter(s => needsFollowUp(s));
	const active = subs.filter(s => !['rejection', 'withdrawn', 'offer'].includes(s.status));
	const closed = subs.filter(s => ['rejection', 'withdrawn', 'offer'].includes(s.status));

	const offers = subs.filter(s => s.status === 'offer').length;
	const rejections = subs.filter(s => s.status === 'rejection').length;

	return (
		<div className="modal-veil" onClick={onClose}>
			<div className="modal subs-modal" onClick={e => e.stopPropagation()}>
				<div className="mh">
					<div className="label">submissions</div>
					<h2>Querying log</h2>
					<button className="x" onClick={onClose} aria-label="Close"><X size={14} /></button>
				</div>
				<div className="modal-body subs-body">
					<div className="subs-summary">
						<div><strong>{active.length}</strong> active</div>
						<div><strong>{offers}</strong> offers</div>
						<div><strong>{rejections}</strong> rejections</div>
						<div className={followUps.length ? 'subs-followups' : ''}>
							<strong>{followUps.length}</strong> need a follow-up
						</div>
					</div>

					{followUps.length > 0 && (
						<div className="subs-section">
							<h3>Follow up — six weeks have passed</h3>
							<SubList subs={followUps} onEdit={setEditing} flagFollowUp />
						</div>
					)}

					<div className="subs-section">
						<div className="subs-section-head">
							<h3>Active ({active.length})</h3>
							<button className="btn primary" onClick={() => setAdding(true)}>+ Log a query</button>
						</div>
						{busy && <div style={{ color: 'var(--ink-mute)' }}>Loading…</div>}
						{!busy && active.length === 0 && (
							<div style={{ color: 'var(--ink-mute)', fontStyle: 'italic' }}>
								No active queries. When you send one out, log it here so the
								six-week follow-up clock starts ticking.
							</div>
						)}
						{active.length > 0 && <SubList subs={active} onEdit={setEditing} />}
					</div>

					{closed.length > 0 && (
						<div className="subs-section">
							<h3>Closed ({closed.length})</h3>
							<SubList subs={closed} onEdit={setEditing} />
						</div>
					)}
				</div>
			</div>
			{(adding || editing) && (
				<SubmissionEditor
					initial={editing}
					projectTitle={project?.title ?? ''}
					onSave={async sub => {
						if (editing) { await updateSubmission(editing.id, sub); }
						else { await addSubmission(sub); }
						setEditing(null); setAdding(false);
						await refresh();
					}}
					onDelete={editing ? async () => {
						if (await confirm(`Delete submission to ${editing.agentName}?`, { confirmLabel: 'Delete', danger: true })) {
							await deleteSubmission(editing.id);
							setEditing(null);
							await refresh();
						}
					} : undefined}
					onClose={() => { setEditing(null); setAdding(false); }}
				/>
			)}
		</div>
	);
}

function SubList({ subs, onEdit, flagFollowUp }: { subs: Submission[]; onEdit: (s: Submission) => void; flagFollowUp?: boolean }) {
	return (
		<table className="subs-table">
			<thead>
				<tr>
					<th>Agent</th><th>Manuscript</th><th>Status</th><th>Sent</th><th>Days</th>
				</tr>
			</thead>
			<tbody>
				{subs.map(s => (
					<tr key={s.id} className={flagFollowUp ? 'follow-up-row' : ''} onClick={() => onEdit(s)}>
						<td>
							<div className="agent-name">{s.agentName}</div>
							{s.agency && <div className="agent-agency">{s.agency}</div>}
						</td>
						<td>{s.manuscript}</td>
						<td><span className={'status-pill status-' + s.status}>{s.status}</span></td>
						<td>{s.sentDate.slice(0, 10)}</td>
						<td>{daysSinceSent(s)}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

function SubmissionEditor({ initial, projectTitle, onSave, onDelete, onClose }: {
	initial: Submission | null;
	projectTitle: string;
	onSave: (s: Omit<Submission, 'id'>) => void;
	onDelete?: () => void;
	onClose: () => void;
}) {
	const [agentName, setAgentName] = React.useState(initial?.agentName ?? '');
	const [agency, setAgency] = React.useState(initial?.agency ?? '');
	const [manuscript, setManuscript] = React.useState(initial?.manuscript ?? projectTitle);
	const [queryType, setQueryType] = React.useState(initial?.queryType ?? 'Query letter + first 10 pages');
	const [status, setStatus] = React.useState<SubmissionStatus>(initial?.status ?? 'queried');
	const [sentDate, setSentDate] = React.useState(initial?.sentDate?.slice(0, 10) ?? new Date().toISOString().slice(0, 10));
	const [responseDate, setResponseDate] = React.useState(initial?.responseDate?.slice(0, 10) ?? '');
	const [notes, setNotes] = React.useState(initial?.notes ?? '');
	const [guidelinesUrl, setGuidelinesUrl] = React.useState(initial?.guidelinesUrl ?? '');

	const canSave = agentName.trim().length > 0 && manuscript.trim().length > 0;

	return (
		<div className="modal-veil" style={{ zIndex: 2000 }} onClick={onClose}>
			<div className="modal sub-edit-modal" onClick={e => e.stopPropagation()}>
				<div className="mh">
					<h2>{initial ? 'Edit submission' : 'Log a query'}</h2>
					<button className="x" onClick={onClose} aria-label="Close"><X size={14} /></button>
				</div>
				<div className="modal-body">
					<div className="codex-row">
						<div className="codex-row-label">Agent</div>
						<div className="codex-row-input">
							<input value={agentName} onChange={e => setAgentName(e.target.value)} placeholder="Agent name" />
						</div>
					</div>
					<div className="codex-row">
						<div className="codex-row-label">Agency</div>
						<div className="codex-row-input">
							<input value={agency} onChange={e => setAgency(e.target.value)} placeholder="Optional" />
						</div>
					</div>
					<div className="codex-row">
						<div className="codex-row-label">Manuscript</div>
						<div className="codex-row-input">
							<input value={manuscript} onChange={e => setManuscript(e.target.value)} />
						</div>
					</div>
					<div className="codex-row">
						<div className="codex-row-label">Sent</div>
						<div className="codex-row-input">
							<input type="date" value={sentDate} onChange={e => setSentDate(e.target.value)} />
						</div>
					</div>
					<div className="codex-row">
						<div className="codex-row-label">Status</div>
						<div className="codex-row-input">
							<select value={status} onChange={e => setStatus(e.target.value as SubmissionStatus)}>
								{STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
							</select>
						</div>
					</div>
					<div className="codex-row">
						<div className="codex-row-label">Response</div>
						<div className="codex-row-input">
							<input type="date" value={responseDate} onChange={e => setResponseDate(e.target.value)} />
						</div>
					</div>
					<div className="codex-row">
						<div className="codex-row-label">What you sent</div>
						<div className="codex-row-input">
							<input value={queryType} onChange={e => setQueryType(e.target.value)} />
						</div>
					</div>
					<div className="codex-row">
						<div className="codex-row-label">Guidelines</div>
						<div className="codex-row-input">
							<input value={guidelinesUrl} onChange={e => setGuidelinesUrl(e.target.value)} placeholder="URL" />
						</div>
					</div>
					<div className="codex-row">
						<div className="codex-row-label">Notes</div>
						<div className="codex-row-input">
							<textarea value={notes} onChange={e => setNotes(e.target.value)} rows={4} placeholder="Personalisations, comp titles you used, anything the agent said." />
						</div>
					</div>
				</div>
				<div className="modal-footer">
					{onDelete && <button className="btn ghost" onClick={onDelete}>Delete</button>}
					<div className="spacer" />
					<button className="btn" onClick={onClose}>Cancel</button>
					<button className="btn primary" disabled={!canSave} onClick={() => onSave({
						agentName: agentName.trim(),
						agency: agency.trim() || undefined,
						manuscript: manuscript.trim(),
						queryType: queryType.trim() || undefined,
						status,
						sentDate: new Date(sentDate).toISOString(),
						responseDate: responseDate ? new Date(responseDate).toISOString() : undefined,
						notes: notes.trim() || undefined,
						guidelinesUrl: guidelinesUrl.trim() || undefined,
					})}>{initial ? 'Save' : 'Log query'}</button>
				</div>
			</div>
		</div>
	);
}
