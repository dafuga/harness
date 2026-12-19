// @harness-uid u_bl6xl2h4a3
import type { TrackerAddressedCli } from '../../../adapters/projects-sessions/TrackerTmuxAdapter.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { Attempt, Deliver } from './trackerPaneDeliveryAttempt.types';

const retryAfterMs = 2 * 60_000;
const recoveryGraceMs = 15_000;
const retainMs = 24 * 60 * 60_000;
const metaKey = 'tracker_pane_delivery_attempts';

export function isAddressedTrackerCli(cli: string): cli is TrackerAddressedCli {
	return cli === 'claude' || cli === 'codex' || cli === 'gemini';
}

function deliveryAttempts(store: TrackerPersistenceService) {
	return JSON.parse(store.getMeta(metaKey) ?? '{}') as Record<string, Attempt>;
}

export function addressedDraftInFlight(
	store: TrackerPersistenceService,
	session: string,
	now: number
) {
	return Object.values(deliveryAttempts(store)).some(
		(attempt) => attempt.session === session && now - attempt.firstAt < retainMs
	);
}

export function recordedPaneKey(
	store: TrackerPersistenceService,
	runId: number
): string | undefined {
	const row = store.database
		.prepare(
			`SELECT coalesce(r.watch_pane, json_extract(m.v, '$.hostSessionId')) AS key
			FROM runs r LEFT JOIN meta m ON m.k = 'harness_dispatch_run:' || r.id
			WHERE r.id = ?`
		)
		.get(runId) as { key: string | null } | undefined;
	return row?.key?.includes(':%') ? row.key : undefined;
}

function shouldObserve(attempt: Attempt | undefined, at: number, exhausted?: boolean) {
	if (exhausted) return true;
	return Boolean(
		attempt && (attempt.retriedAt !== undefined || at - attempt.firstAt < retryAfterMs)
	);
}

/** Persist the send budget so restarting a watchdog cannot resend unconfirmed input indefinitely. */
export async function trackerPaneDeliveryAttempt(
	store: TrackerPersistenceService,
	deliver: Deliver,
	input: Parameters<Deliver>[0] & { identity: string; at: number; exhausted?: boolean },
	signal: AbortSignal
): Promise<'delivered' | 'pending' | 'failed'> {
	const { identity, at, exhausted, ...target } = input;
	const saved = deliveryAttempts(store);
	const retained = Object.fromEntries(
		Object.entries(saved).filter(([, attempt]) => at - attempt.firstAt < retainMs)
	);
	const attempt = retained[identity];
	const observeOnly = shouldObserve(attempt, at, exhausted);
	if (!observeOnly) {
		retained[identity] = attempt
			? { ...attempt, retriedAt: at }
			: { firstAt: at, session: target.session };
		store.writeMeta({ [metaKey]: JSON.stringify(retained) });
	}
	const result = await deliver({ ...target, observeOnly }, signal).catch(() => undefined);
	signal.throwIfAborted();
	if (result === 'delivered') {
		restoreAttempt(store, identity);
		return 'delivered';
	}
	if (target.waitForIdle && !observeOnly && result === 'busy') {
		// No keys were sent. An observation alone must never refund an earlier send.
		restoreAttempt(store, identity, attempt);
		return 'pending';
	}
	return pendingResult(attempt, at, exhausted);
}

function restoreAttempt(store: TrackerPersistenceService, identity: string, previous?: Attempt) {
	// Other deliveries can save their budgets while we watch the pane.
	const current = deliveryAttempts(store);
	if (previous) current[identity] = previous;
	else delete current[identity];
	store.writeMeta({ [metaKey]: JSON.stringify(current) });
}

function pendingResult(attempt: Attempt | undefined, at: number, exhausted?: boolean) {
	if (exhausted) return 'failed';
	if (attempt?.retriedAt === undefined) return 'pending';
	return at - attempt.retriedAt >= recoveryGraceMs ? 'failed' : 'pending';
}
