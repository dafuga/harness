// Per-session LIVE READS v1 controller (second batch, excluding board cards list until paginated shape lands).
// Enforces: keep-last-good on later failure, visible-only refresh, openAsks() before send, close()+forget on sign-out.
import { buildChiefChatPayload } from './v12LiveContract';
import {
	describeLinkedReadState,
	sendLinkedAskAnswer,
	type HomeOpenAsk,
	type LinkedOpenAsks,
	type LinkedRead,
	type LinkedReadsClient,
	type LinkedSendReceipt,
	type LinkedSendResult
} from './v13LinkedReadsAdapter';

export interface LinkedBatchClient extends LinkedReadsClient {
	taskDetail(itemId: string): Promise<LinkedRead<{ task: Record<string, unknown> | null; readAt: string; changedAt: string }>>;
	chiefMessages(): Promise<LinkedRead<{ messages: Array<Record<string, unknown>>; readAt: string; changedAt: string; unreadable: number }>>;
	reminders(): Promise<LinkedRead<{ reminders: Array<Record<string, unknown>>; total: number; readAt: string; changedAt: string; unreadable: number }>>;
	agents(): Promise<LinkedRead<{ agents: Array<Record<string, unknown>>; total: number; readAt: string; changedAt: string; unreadable: number }>>;
	plans(): Promise<LinkedRead<{ plans: Array<Record<string, unknown>>; total: number; readAt: string; changedAt: string; unreadable: number }>>;
}

export type SessionReadOutcome<T> =
	| { status: 'ready'; value: T; linked: number; answered: number; staleNotice: null; error: null }
	| { status: 'stale'; value: T; staleNotice: string; error: NonNullable<ReturnType<typeof describeLinkedReadState>> }
	| { status: 'error'; value: null; staleNotice: null; error: NonNullable<ReturnType<typeof describeLinkedReadState>> };

export const LIVE_REFRESH_INTERVAL_MS = {
	openAsks: 20_000,
	taskDetail: 30_000,
	chiefMessages: 30_000,
	reminders: 30_000,
	agents: 30_000,
	plans: 30_000,
	tasksBoard: 120_000
} as const;

export function formatStaleAsOfNotice(isoTimestamp: string): string {
	const d = new Date(isoTimestamp);
	const hh = Number.isNaN(d.getTime()) ? '00' : String(d.getHours()).padStart(2, '0');
	const mm = Number.isNaN(d.getTime()) ? '00' : String(d.getMinutes()).padStart(2, '0');
	return `Shown as of ${hh}:${mm}. Your Mac did not answer just now.`;
}

export function createLinkedReadsSession(client: LinkedBatchClient) {
	const lastGood = new Map<string, { value: unknown; readAt: string }>();
	let hasReadOpenAsks = false;
	let hasReadReminders = false;
	let hasAnyRead = false;
	let closed = false;

	async function runRead<T extends { readAt: string }>(key: string, fn: () => Promise<LinkedRead<T>>): Promise<SessionReadOutcome<T>> {
		if (closed) {
			return { status: 'error', value: null, staleNotice: null, error: { state: 'not-connected', message: 'Not connected here yet', retryable: false } };
		}
		const res = await fn();
		if (res.state === 'ready') {
			lastGood.set(key, { value: res.value, readAt: res.value.readAt });
			hasAnyRead = true;
			if (key === 'openAsks') hasReadOpenAsks = true;
			if (key === 'reminders') hasReadReminders = true;
			return { status: 'ready', value: res.value, linked: res.linked, answered: res.answered, staleNotice: null, error: null };
		}
		const err = describeLinkedReadState(res)!;
		const cached = lastGood.get(key);
		if (cached) {
			return { status: 'stale', value: cached.value as T, staleNotice: formatStaleAsOfNotice(cached.readAt), error: err };
		}
		return { status: 'error', value: null, staleNotice: null, error: err };
	}

	const readOpenAsks = () => runRead<LinkedOpenAsks>('openAsks', () => client.openAsks());
	const readTaskDetail = (itemId: string) => runRead(`taskDetail:${itemId}`, () => client.taskDetail(itemId));
	const readChiefMessages = () => runRead('chiefMessages', () => client.chiefMessages());
	const readReminders = () => runRead('reminders', () => client.reminders());
	const readAgents = () => runRead('agents', () => client.agents());
	const readPlans = () => runRead('plans', () => client.plans());

	async function refreshIfVisible<T extends { readAt: string }>(
		key: string,
		fn: () => Promise<LinkedRead<T>>,
		isVisible: () => boolean
	): Promise<{ skipped: true } | { skipped: false; outcome: SessionReadOutcome<T> }> {
		if (closed || !isVisible()) return { skipped: true };
		return { skipped: false, outcome: await runRead(key, fn) };
	}

	async function sendAnswer(
		ask: HomeOpenAsk | null | undefined,
		input: { optionIndex?: number; freeText?: string; confirmed?: boolean; id?: string }
	): Promise<LinkedSendResult> {
		if (!hasReadOpenAsks) await readOpenAsks();
		return sendLinkedAskAnswer(client, ask, input);
	}

	async function sendChiefMessage(text: string): Promise<LinkedSendResult> {
		const payload = buildChiefChatPayload(text);
		if (!payload) return { ok: false, status: 'invalid', message: 'Enter a message before sending.', keepDraft: true };
		if (!hasAnyRead) await readChiefMessages();
		const receipt: LinkedSendReceipt | null = await client.send(payload);
		if (!receipt) return { ok: false, status: 'not-sent', id: payload.id, message: 'Not sent — no connected computer answered.', keepDraft: true };
		if (receipt.status === 'sent') return { ok: true, status: 'sent', id: receipt.id, message: 'Sent.', keepDraft: false };
		if (receipt.status === 'unconfirmed') return { ok: false, status: 'unconfirmed', id: receipt.id, message: 'Could not confirm delivery — check messages before sending again.', keepDraft: true };
		return { ok: false, status: 'refused', id: receipt.id, message: 'Not delivered.', keepDraft: true };
	}

	async function sendReminderAction(payload: Parameters<LinkedReadsClient['send']>[0]): Promise<LinkedSendReceipt | null> {
		if (!hasReadReminders) await readReminders();
		return client.send(payload);
	}

	function signOut(): void {
		closed = true;
		hasReadOpenAsks = false;
		hasReadReminders = false;
		hasAnyRead = false;
		lastGood.clear();
		client.close();
	}

	return {
		readOpenAsks,
		readTaskDetail,
		readChiefMessages,
		readReminders,
		readAgents,
		readPlans,
		refreshIfVisible,
		sendAnswer,
		sendChiefMessage,
		sendReminderAction,
		signOut,
		getCached: (key: string) => lastGood.get(key)?.value ?? null
	};
}

/** Per-page switch: switched pages ship ZERO sample data; unswitched pages keep sample data + Sample pill. */
export function resolvePageDataMode(pageName: string, liveSwitchedPages: ReadonlySet<string>): 'live-device' | 'sample' {
	return liveSwitchedPages.has(pageName) ? 'live-device' : 'sample';
}

export function findLeakedSampleStrings(bundleText: string, sampleMarkers: readonly string[]): string[] {
	return sampleMarkers.filter((marker) => marker.length > 0 && bundleText.includes(marker));
}

/** Project parts routes require a 40-char hex commit SHA from ReadProject (otherwise backend returns 400). */
export function buildProjectPartsUrl(projectId: string, subpath: string, commitSha: string | null | undefined): string | null {
	const sha = String(commitSha ?? '').trim();
	if (!/^[a-f0-9]{40}$/i.test(sha)) return null;
	const cleanSub = subpath.replace(/^\/+/, '');
	return `/api/projects/${encodeURIComponent(projectId)}/parts${cleanSub ? '/' + cleanSub : ''}?commit=${encodeURIComponent(sha)}`;
}

/** /api/hub-personal requires strict { action: 'set-scope', scope } and errors must be surfaced, not ignored. */
export async function submitScopeSwitch(
	fetcher: typeof fetch,
	scope: 'work' | 'personal' | 'both'
): Promise<{ ok: true } | { ok: false; error: string }> {
	try {
		const res = await fetcher('/api/hub-personal', {
			method: 'POST',
			credentials: 'include',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ action: 'set-scope', scope })
		});
		if (res.ok) return { ok: true };
		return { ok: false, error: 'Could not switch scope right now.' };
	} catch {
		return { ok: false, error: 'Could not switch scope right now.' };
	}
}

/** Feedback has no working live delivery route yet: never show "Feedback sent" in live mode. */
export function liveFeedbackUnavailableResult(): { ok: false; sent: false; message: string } {
	return { ok: false, sent: false, message: 'Feedback delivery is not connected in live mode yet.' };
}
