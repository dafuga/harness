import { projectRequests } from '../../../lib/projects-sessions/hub-home/VaultFactory';
import type { SecretRequirement, SecretSavedSummary } from './SecretForm.types';
import type {
	VaultHistoryGroup,
	VaultPageProps,
	VaultProjectedRow,
	VaultRowInput,
	VaultSavedCard,
	VaultSavedLogin,
	VaultTab
} from './VaultPage.types';
import type { VaultRequestView } from './VaultRequest.types';

export function redactText(value: unknown): string {
	if (typeof value !== 'string') return '';
	return value
		.replace(/Bearer\s+\S+/gi, '[redacted]')
		.replace(/(?:sk|pk|ghp|gho|xox[baprs]|AKIA)[A-Za-z0-9_-]{8,}/g, '[redacted]')
		.replace(/(?:password|secret|token|cvv|pin|key)\s*[:=]\s*\S+/gi, '[redacted]')
		.replace(/\b\d{12,19}\b/g, '[redacted]')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 80);
}

const KIND_LABELS: Record<'review' | 'take' | 'card' | 'pass', string> = {
	review: 'Review on iPhone',
	take: 'Take over',
	card: 'Add card',
	pass: 'Add password'
};

const NO_ANSWER = new Set(['expired', 'no-answer', 'no answer']);
const REFUSED = new Set(['denied', 'rejected', 'refused']);

function resolveStatus(raw: string, out: string): VaultProjectedRow['status'] {
	if (NO_ANSWER.has(raw) || NO_ANSWER.has(out)) return 'No answer';
	if (raw === 'approved') return 'Approved';
	if (REFUSED.has(raw)) return 'Refused';
	return 'Pending on iPhone';
}

function resolveOutcome(status: VaultProjectedRow['status'], out: string): string {
	if (status === 'Pending on iPhone') return '';
	if (status === 'No answer') return 'No answer';
	if (out === 'cancelled' || out === 'canceled') return 'Cancelled';
	return status;
}

function resolveKind(kind: VaultRowInput['kind']): VaultProjectedRow['kind'] {
	if (kind === 'take' || kind === 'card' || kind === 'pass') return kind;
	return 'review';
}

export function projectRow(item: VaultRowInput, index: number): VaultProjectedRow {
	const raw = typeof item.status === 'string' ? item.status.trim().toLowerCase() : '';
	const out = typeof item.outcome === 'string' ? item.outcome.trim().toLowerCase() : '';
	const status = resolveStatus(raw, out);
	const kind = resolveKind(item.kind);
	const task = redactText(item.task) || 'Vault request';
	return {
		key: redactText(item.id) || `req-${index}`,
		title: redactText(item.title) || task,
		site: redactText(item.site),
		agent: redactText(item.agent),
		task,
		computer: redactText(item.computer),
		status,
		time: redactText(item.time),
		day: redactText(item.day),
		outcome: resolveOutcome(status, out),
		kind,
		actionLabel: KIND_LABELS[kind]
	};
}

export function groupHistoryByDay(rows: readonly VaultProjectedRow[]): VaultHistoryGroup[] {
	const order: string[] = [];
	const buckets = new Map<string, VaultProjectedRow[]>();
	for (const row of rows) {
		const day = row.day || 'Recent';
		const existing = buckets.get(day);
		if (existing) existing.push(row);
		else {
			order.push(day);
			buckets.set(day, [row]);
		}
	}
	return order.map((day) => ({ day, rows: buckets.get(day) ?? [] }));
}

export function pickPairing(rows: readonly unknown[] | undefined, now: number) {
	if (!Array.isArray(rows)) return [];
	try {
		return projectRequests([...rows], now);
	} catch {
		return [];
	}
}

export function pickRequest(raw: VaultRequestView | null | undefined): VaultRequestView | null {
	if (!raw || typeof raw !== 'object') return null;
	return {
		id: raw.id,
		who: raw.who,
		what: raw.what,
		duration: raw.duration,
		expiresAt: raw.expiresAt,
		broker: raw.broker,
		accountLabel: raw.accountLabel,
		reason: raw.reason,
		mode: raw.mode,
		status: raw.status,
		code: raw.code
	};
}

/** The fields VaultFactory turns into a decision intent; invalid values make it return null. */
export function decisionBody(request: VaultRequestView) {
	const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
	return { id: text(request.id), code: text(request.code), expiresAt: request.expiresAt };
}

export function pickSecret(raw: SecretRequirement | null | undefined): SecretRequirement | null {
	if (!raw || typeof raw !== 'object') return null;
	return {
		id: raw.id,
		kind: raw.kind,
		label: raw.label,
		site: raw.site,
		accountHint: raw.accountHint,
		reason: raw.reason,
		destination: raw.destination
	};
}

export function pickSaved(raw: SecretSavedSummary | null | undefined): SecretSavedSummary | null {
	if (!raw || typeof raw !== 'object') return null;
	return { id: raw.id, kind: raw.kind, label: raw.label, site: raw.site };
}

export function pickSavedLogins(rows: readonly VaultSavedLogin[] | undefined): VaultSavedLogin[] {
	if (!Array.isArray(rows)) return [];
	return rows
		.filter((row) => row && typeof row === 'object' && typeof row.id === 'string')
		.map((row) => ({
			id: redactText(row.id),
			title: redactText(row.title) || 'Saved login',
			site: redactText(row.site),
			description: redactText(row.description),
			lastUsed: redactText(row.lastUsed),
			enabled: row.enabled === true
		}));
}

export function resolveDefaultTab(
	initialTab: VaultPageProps['initialTab'],
	pendingCount: number
): VaultTab {
	if (initialTab === 'history') return 'history';
	if (initialTab === 'saved') return 'saved';
	if (initialTab === 'requests' || initialTab === 'pending') return 'requests';
	return pendingCount > 0 ? 'requests' : 'saved';
}

export function resolvePendingCount(
	isPaired: boolean,
	authorized: boolean | undefined,
	pending: number | undefined
): number | undefined {
	if (!isPaired || authorized === false) return undefined;
	if (typeof pending !== 'number' || !Number.isSafeInteger(pending) || pending < 0) return undefined;
	return pending;
}

export function resolveVaultSubtitle(verifiedPending: number | undefined): string {
	if (verifiedPending === undefined) {
		return 'Agents never see a password, card or key. Passwords, cards and keys stay on your paired iPhone.';
	}
	const noun = verifiedPending === 1 ? 'request' : 'requests';
	return `${verifiedPending} ${noun} waiting · Agents never see a password, card or key.`;
}

export function resolveStatusWord(verifiedPending: number | undefined): string {
	if (verifiedPending === undefined) return 'Unavailable';
	if (verifiedPending === 0) return 'Clear';
	return `${verifiedPending} pending`;
}

export function pickSavedCards(rows: readonly VaultSavedCard[] | undefined): VaultSavedCard[] {
	if (!Array.isArray(rows)) return [];
	return rows
		.filter((row) => row && typeof row === 'object' && typeof row.id === 'string')
		.map((row) => {
			const digits = typeof row.last4 === 'string' ? row.last4.replace(/\D/g, '').slice(-4) : '';
			return {
				id: redactText(row.id),
				label: redactText(row.label) || 'Saved card',
				last4: digits.length === 4 ? digits : '••••',
				usedFirst: row.usedFirst === true
			};
		});
}
