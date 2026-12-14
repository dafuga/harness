// Pure live-data mapper, strict /api/hub-home/chat payload builders, and
// receipt status/polling helpers shared by the preview wrapper and tests.
import { resolveWorkStatus } from '../../../../reports/src/lib/projects-sessions/hub-home/workStatusCatalog';

const TIME_KEYS = new Set([
	'createdAt', 'updatedAt', 'syncedAt', 'dueAt', 'startedAt', 'at', 'time', 'since',
	'nextRunAt', 'lastRunAt', 'requestedAt', 'completedAt', 'armed', 'until'
]);

export function makeUuid(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
	return `00000000-0000-4000-8000-${String(Date.now()).padStart(12, '0').slice(-12)}`;
}

/** Convert epoch milliseconds (or ISO string) to an ISO timestamp string; never returns raw epoch ms. */
export function epochToIso(value: unknown): string {
	if (typeof value === 'number' && Number.isFinite(value) && value > 1e11) return new Date(value).toISOString();
	if (typeof value === 'string') {
		const t = value.trim();
		return /^\d{12,15}$/.test(t) ? new Date(Number(t)).toISOString() : t;
	}
	return '';
}

const STATUS_KEYS = new Set(['status', 'state', 'dueState']);

const EXTRA_STATUS_LABELS: Record<string, string> = {
	in_progress: 'In progress', 'in-progress': 'In progress',
	open: 'Open', todo: 'To do', working: 'Working', active: 'Active',
	idle: 'Idle', offline: 'Offline', needs_you: 'Needs you', 'needs-you': 'Needs you',
	upcoming: 'Upcoming', overdue: 'Past due', past_due: 'Past due', 'past-due': 'Past due',
	pending: 'Pending', approved: 'Approved', draft: 'Draft', denied: 'Denied', none: 'None'
};

/** Format a raw backend status/state token into readable words (never leaving underscores). */
export function formatLiveStatus(value: unknown): string {
	if (typeof value !== 'string') return '';
	const trimmed = value.trim();
	if (!trimmed) return '';
	const canonical = resolveWorkStatus(trimmed);
	if (canonical) return canonical.label;
	const mapped = EXTRA_STATUS_LABELS[trimmed.toLowerCase()];
	if (mapped) return mapped;
	const words = trimmed.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
	return words ? words[0].toUpperCase() + words.slice(1) : '';
}

/** Recursively convert epoch-ms timestamp fields to ISO and raw status/state tokens to readable words. */
export function normalizeLiveTimes<T>(value: T): T {
	if (Array.isArray(value)) return value.map((item) => normalizeLiveTimes(item)) as unknown as T;
	if (!value || typeof value !== 'object') return value;
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
		if (TIME_KEYS.has(k) && (typeof v === 'number' || (typeof v === 'string' && /^\d{12,15}$/.test(v.trim())))) {
			out[k] = epochToIso(v);
		} else if (STATUS_KEYS.has(k) && typeof v === 'string') {
			out[k] = formatLiveStatus(v);
		} else {
			out[k] = normalizeLiveTimes(v);
		}
	}
	return out as T;
}

/** Create an empty live-mode prop skeleton from SAMPLE_PROPS so sample values never leak into live mode. */
export function emptyLiveBase(sampleProps: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(sampleProps)) {
		if (k.startsWith('__sample')) continue;
		if (Array.isArray(v)) out[k] = [];
		else if (v && typeof v === 'object') out[k] = null;
		else if (typeof v === 'string') out[k] = '';
		else if (typeof v === 'number') out[k] = 0;
		else if (typeof v === 'boolean') out[k] = false;
		else out[k] = null;
	}
	return out;
}

export function formatUnreadableAsksMessage(unreadable: number, isAnswerPage = false): string | null {
	const count = Number.isFinite(unreadable) ? Math.max(0, Math.floor(unreadable)) : 0;
	if (count <= 0) return null;
	if (isAnswerPage) return 'This question cannot be shown here.';
	return count === 1 ? '1 question cannot be shown here.' : `${count} questions cannot be shown here.`;
}

/** Map a live API response into page props starting strictly from emptyLiveBase (zero sample bleed). */
export function mapLivePageResponse(
	pageName: string,
	rawData: unknown,
	sampleProps: Record<string, unknown>,
	params: { id?: string; itemId?: string; partId?: string },
	responseKey?: string
): Record<string, unknown> {
	const merged = emptyLiveBase(sampleProps);
	const data = normalizeLiveTimes(rawData) as Record<string, unknown> | null;
	if (!data || typeof data !== 'object') return merged;

	if (pageName === 'NeedsYouAnswer') {
		const list = Array.isArray(data.asks) ? data.asks : [];
		const want = String(params.itemId ?? '').trim();
		const match = list.find((a: any) => String(a?.itemId ?? a?.id ?? '') === want) ?? null;
		merged.ask = match;
		merged.unreadable = Math.max(0, Number(data.unreadable ?? 0) || 0);
		return merged;
	}
	if (pageName === 'NeedsYouList') {
		const list = Array.isArray(data.asks) ? data.asks : [];
		for (const [k, v] of Object.entries(merged)) {
			if (Array.isArray(v)) merged[k] = list;
		}
		merged.unreadable = Math.max(0, Number(data.unreadable ?? 0) || 0);
		return merged;
	}
	if (pageName === 'Reminders') {
		const list = Array.isArray(data.liveReminders)
			? data.liveReminders
			: Array.isArray(data.reminders)
				? data.reminders
				: [];
		for (const [k, v] of Object.entries(merged)) {
			if (Array.isArray(v)) merged[k] = list;
		}
		return merged;
	}
	if (pageName === 'TaskDetail') {
		const taskObj = data.task && typeof data.task === 'object' ? (data.task as Record<string, unknown>) : null;
		if (taskObj) {
			Object.assign(merged, taskObj, { task: taskObj });
		}
		if ('latestNote' in data) merged.latestNote = data.latestNote;
		return merged;
	}
	if (responseKey && Array.isArray(data[responseKey])) {
		for (const [k, v] of Object.entries(merged)) {
			if (Array.isArray(v)) merged[k] = data[responseKey];
		}
	} else {
		for (const [k, v] of Object.entries(data)) {
			if (!k.startsWith('__')) merged[k] = v;
		}
	}
	const liveProjectName =
		(data.projectName as string | undefined) ??
		((data.overview as Record<string, unknown> | undefined)?.projectName as string | undefined) ??
		((data.project as Record<string, unknown> | undefined)?.name as string | undefined);
	if (liveProjectName) merged.projectName = liveProjectName;
	return merged;
}

export type ChatDeliveryState = 'queued' | 'sent' | 'refused' | 'unconfirmed';

export type ChatReceiptOutcome = {
	state: ChatDeliveryState;
	label: string;
	detail: string;
};

export function buildChiefChatPayload(text: string, id = makeUuid()) {
	const trimmed = text.trim();
	if (!trimmed) return null;
	return { id, agentId: 'cos', itemId: 'cos', kind: 'message' as const, question: null, text: trimmed };
}

export function buildAnswerChatPayload(
	ask: { agentId?: string; itemId?: string; question?: string; confirm?: string | null; options?: Array<{ label?: string }> } | null | undefined,
	optionIndexZeroBased: number,
	confirmed?: boolean,
	id = makeUuid()
) {
	if (!ask?.agentId || !ask?.itemId || !ask?.question) return null;
	const options = Array.isArray(ask.options) ? ask.options : [];
	if (!Number.isInteger(optionIndexZeroBased) || optionIndexZeroBased < 0 || optionIndexZeroBased >= options.length) {
		return null;
	}
	const label = String(options[optionIndexZeroBased]?.label ?? '').trim();
	if (!label) return null;
	return {
		id,
		agentId: String(ask.agentId),
		itemId: String(ask.itemId),
		kind: 'answer' as const,
		question: String(ask.question),
		text: label,
		option: optionIndexZeroBased + 1,
		...(ask.confirm && confirmed ? { confirmed: true as const } : {})
	};
}

export function interpretChatReceipt(
	httpStatus: number,
	body: Record<string, unknown> | null | undefined,
	outcomeHeader?: string | null
): ChatReceiptOutcome {
	const status = typeof body?.status === 'string' ? body.status.trim().toLowerCase() : '';
	const reason =
		(typeof outcomeHeader === 'string' && outcomeHeader.trim()) ||
		(typeof body?.reason === 'string' && body.reason.trim()) ||
		(typeof body?.error === 'string' && body.error.trim()) ||
		'';
	if (httpStatus >= 400 || status === 'refused' || Boolean(body?.error)) {
		const why = reason || 'service unavailable';
		return { state: 'refused', label: 'Not delivered', detail: `Not delivered (${why}).` };
	}
	if (status === 'sent') {
		return { state: 'sent', label: 'Sent', detail: 'Sent.' };
	}
	if (status === 'queued') {
		return { state: 'queued', label: 'Queued', detail: 'Queued — waiting for delivery…' };
	}
	return { state: 'unconfirmed', label: 'Not delivered', detail: `Not delivered (${reason || 'unconfirmed'}).` };
}

export function classifyLiveUnavailableError(status: number, bodyText: string, isProjectRoute: boolean): string | null {
	const lower = bodyText.toLowerCase();
	if (isProjectRoute && (lower.includes('collaboration-disabled') || (status === 503 && lower.includes('collaboration')))) return 'Projects are not connected here';
	const cacheMissing = lower.includes('cache') && (status === 503 || /missing|not configured|unavailable|binding/.test(lower));
	if (status === 403 || lower.includes('no such table') || lower.includes('owner-only') || lower.includes('owner_only') || cacheMissing) return 'Live data is not connected here yet';
	return null;
}
