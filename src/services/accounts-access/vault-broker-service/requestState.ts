// @harness-uid u_hfim4j5obl
import type { VaultAuditRepository } from '../../../repositories/accounts-access/VaultAuditRepository';
import type {
	VaultAuditEvent,
	VaultAuditEventName
} from '../../../repositories/accounts-access/VaultAuditRepository.types';
import { VaultBrokerError } from '../../../validators/accounts-access/VaultBrokerError';
import { vaultPasswordAction } from '../../../validators/accounts-access/VaultWireValidator';
import type { VaultSessionRequest } from '../../../validators/accounts-access/VaultWireValidator.types';
import type {
	VaultHistoryEntry,
	VaultPasswordPreparation,
	VaultRequestEntry,
	VaultRequestStatus
} from '../VaultBrokerService.types';

export function assertDecisionMatches(
	decision: { runnerFingerprint: string; recipeDigest: string },
	binding: { runnerFingerprint: string; recipeDigest: string }
): void {
	if (
		decision.runnerFingerprint !== binding.runnerFingerprint ||
		decision.recipeDigest !== binding.recipeDigest
	) {
		throw new VaultBrokerError(409, 'The decision is for another runner or recipe.');
	}
}

export function assertQueueCapacity(
	entries: readonly VaultRequestEntry[],
	runnerFingerprint: string,
	maxQueue: number,
	isLive: (entry: VaultRequestEntry) => boolean
): void {
	const active = entries.filter((entry) => isLive(entry) || entry.status === 'executing');
	if (active.length >= maxQueue) {
		throw new VaultBrokerError(429, 'The broker queue is full.');
	}
	if (entries.some((entry) => entry.runnerFingerprint === runnerFingerprint)) {
		throw new VaultBrokerError(409, 'Use a fresh runner key for each request.');
	}
}

export function preparePasswordOperation(
	input: VaultSessionRequest,
	prepare?: VaultPasswordPreparation
) {
	if (input.action !== vaultPasswordAction) return undefined;
	const execute = input.method === 'browser' && input.mode === 'write' && prepare?.(input);
	if (!execute)
		throw new VaultBrokerError(403, 'The reviewed password generation executor is unavailable.');
	return execute;
}

export async function runApprovedPassword(entry: VaultRequestEntry, audit: VaultAuditRepository) {
	if (!entry.generatePassword) throw new VaultBrokerError(409, 'This is not a password request.');
	if (['executing', 'completed', 'failed'].includes(entry.status)) return entry.status;
	if (entry.status !== 'approved') throw new VaultBrokerError(409, 'Approval is unavailable.');
	endVaultRequest(entry, audit, 'executing', 'password-start');
	try {
		await entry.generatePassword();
	} catch {
		return endVaultRequest(entry, audit, 'failed', 'password-failed');
	}
	return endVaultRequest(entry, audit, 'completed', 'password-complete');
}

export function endVaultRequest(
	entry: VaultRequestEntry,
	audit: VaultAuditRepository,
	status: VaultRequestStatus,
	event: VaultAuditEventName
) {
	audit.append(vaultAuditFields(entry), event);
	entry.status = status;
	entry.approval = undefined;
	return status;
}

/** The journal fields of a request: identifiers and digests only. */
export function vaultAuditFields(entry: VaultRequestEntry) {
	const { item, site, action, method, recipe, host } = entry.input;
	return { request: entry.id, item, site, action, method, recipeDigest: recipe.digest, host };
}

interface HistoryAccumulator {
	entry: VaultHistoryEntry;
	decided: boolean;
	approved: boolean;
}

function entryFrom(ev: VaultAuditEvent, outcome: VaultHistoryEntry['outcome'], time = ev.time): VaultHistoryEntry {
	return {
		id: ev.request,
		item: ev.item,
		site: ev.site,
		action: ev.action,
		method: ev.method,
		host: ev.host,
		outcome,
		time
	};
}

function applyDecisionEvent(state: HistoryAccumulator | undefined, ev: VaultAuditEvent): HistoryAccumulator | undefined {
	if (ev.event === 'approval') return { entry: entryFrom(ev, 'approved'), decided: true, approved: true };
	if (ev.event === 'denial') return { entry: entryFrom(ev, 'refused'), decided: true, approved: false };
	if (ev.event === 'delivery' || ev.event === 'password-complete') {
		return state?.approved ? state : { entry: entryFrom(ev, 'approved'), decided: true, approved: true };
	}
	return undefined;
}

const FOLLOWUP_OUTCOMES: Partial<Record<VaultAuditEventName, VaultHistoryEntry['outcome']>> = {
	revoke: 'ended',
	'password-failed': 'failed'
};

function applyFollowupEvent(state: HistoryAccumulator | undefined, ev: VaultAuditEvent): HistoryAccumulator | undefined {
	const mapped = FOLLOWUP_OUTCOMES[ev.event];
	if (mapped) {
		const time = state?.decided ? state.entry.time : ev.time;
		return { entry: entryFrom(ev, mapped, time), decided: true, approved: Boolean(state?.approved) };
	}
	if (ev.event === 'expiry' && !state?.decided) {
		return { entry: entryFrom(ev, 'no-answer'), decided: true, approved: false };
	}
	return state;
}

function applyAuditEvent(state: HistoryAccumulator | undefined, ev: VaultAuditEvent): HistoryAccumulator | undefined {
	return applyDecisionEvent(state, ev) ?? applyFollowupEvent(state, ev);
}

/**
 * Project completed audit records newest-first by decision time.
 * The person's decision wins: approval followed by expiry stays approved; refusal is only denial;
 * revoke or failure after approval gets its own outcome ('ended' / 'failed').
 */
export function projectAuditHistory(
	events: readonly VaultAuditEvent[],
	limit = 50
): VaultHistoryEntry[] {
	const capped = Math.max(1, Math.min(100, Math.floor(limit)));
	const byRequest = new Map<string, HistoryAccumulator>();
	for (const ev of events) {
		const next = applyAuditEvent(byRequest.get(ev.request), ev);
		if (next) byRequest.set(ev.request, next);
	}
	return [...byRequest.values()]
		.map((item) => item.entry)
		.sort((left, right) => {
			const diff = Date.parse(right.time) - Date.parse(left.time);
			return diff !== 0 ? diff : right.id.localeCompare(left.id);
		})
		.slice(0, capped);
}
