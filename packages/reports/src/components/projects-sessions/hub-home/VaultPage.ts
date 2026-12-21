import { projectRequests } from '../../../lib/projects-sessions/hub-home/VaultFactory';
import type { SecretRequirement, SecretSavedSummary } from './SecretForm.types';
import type { VaultProjectedRow, VaultRowInput, VaultSavedLogin } from './VaultPage.types';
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

export function projectRow(item: VaultRowInput, index: number): VaultProjectedRow {
	const raw = typeof item.status === 'string' ? item.status.trim().toLowerCase() : '';
	const status: VaultProjectedRow['status'] =
		raw === 'approved'
			? 'Approved'
			: raw === 'denied' || raw === 'rejected'
				? 'Denied'
				: 'Pending on iPhone';
	const out = typeof item.outcome === 'string' ? item.outcome.trim().toLowerCase() : '';
	const outcome =
		status === 'Pending on iPhone'
			? ''
			: out === 'expired'
				? 'Expired'
				: out === 'cancelled' || out === 'canceled'
					? 'Cancelled'
					: status === 'Approved'
						? 'Approved on iPhone'
						: 'Denied on iPhone';
	const kind: VaultProjectedRow['kind'] =
		item.kind === 'take' || item.kind === 'card' || item.kind === 'pass' ? item.kind : 'review';
	return {
		key: redactText(item.id) || `req-${index}`,
		agent: redactText(item.agent),
		task: redactText(item.task) || 'Vault request',
		status,
		time: redactText(item.time),
		outcome,
		kind,
		actionLabel: KIND_LABELS[kind]
	};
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
			description: redactText(row.description),
			lastUsed: redactText(row.lastUsed),
			enabled: row.enabled === true
		}));
}
