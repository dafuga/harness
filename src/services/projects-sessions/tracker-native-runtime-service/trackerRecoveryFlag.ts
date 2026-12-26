// @harness-uid u_bl6xl2h4a3
import { readPendingTrackerQuestion } from '../../../repositories/projects-sessions/tracker-operation-repository/readPendingTrackerQuestion';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { trackerFlagBlocksRecovery } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { overdueRecheckMs, recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { manualSessionLiveness, type ManualLiveness } from './trackerManualLiveness';
import { continuesStartedWork, recoveryEligibleAt } from './trackerRecoveryHistory';
import type { TrackerRecoveryState } from './trackerSessionRecovery.types';

function observedRecoveryOutcome(store: TrackerPersistenceService, itemId: string): string {
	const latest = new TrackerRunReadRepository(store.database, store.node)
		.list({ itemId })
		.filter(({ node }) => node === store.node)
		.at(-1);
	if (!latest) return 'observed: no run started; item blocked';
	const state = latest.outcome ?? latest.state;
	return `observed: run #${latest.id} (${latest.model}) ${state}; item blocked`;
}

/** Alerts Chief of Staff once when an item's session cannot be recovered. */
export function flagRecovery(
	store: TrackerPersistenceService,
	{ item, key, state }: { item: TrackerItem; key: string; state: TrackerRecoveryState },
	now: number,
	detail: string
): null {
	const current = new TrackerItemReadRepository(store.database, () => now).getStored(item.id);
	if (
		current.deleted ||
		(current.status !== 'in_progress' &&
			!(current.status === 'open' && current.launch_source === 'recovery')) ||
		current.auto !== item.auto ||
		(isTrackerAwaitingAnswer(current) &&
			trackerFlagBlocksRecovery(
				current.question ?? readPendingTrackerQuestion(store.database, current.id)
			))
	)
		return null;
	const history = new TrackerRunReadRepository(store.database, store.node).list({
		itemId: item.id
	});
	const observed = observedRecoveryOutcome(store, item.id);
	const liveness = manualSessionLiveness(current, history, now);
	const mode = launchModeText(store, current, liveness);
	const continuing = continuesStartedWork(history, store.node);
	const next = nextCheckText(current, { continuing }, now);
	const recheckAt = now + overdueRecheckMs;
	const deadline = new Date(recheckAt).toISOString();
	const identity = `${key}:${now}`;
	const reason = `Tracker recovery: ${detail}. Launch mode: ${mode}. Evidence: ${observed}; manual liveness ${livenessText(liveness)}. Owner: Chief of Staff. Recheck deadline: ${deadline}. Next eligible check: ${next}. On ${store.node}, Chief of Staff should inspect the launcher and unblock the item when retry is safe.`;
	const fallback = {
		owner: 'Chief of Staff' as const,
		recheckAt,
		state: 'active' as const,
		identity
	};
	recordWatchdogAlert(
		store,
		{
			itemId: item.id,
			kind: 'recovery-failed',
			reason,
			identity,
			persist: () => saveRecovery(store, key, { ...state, token: null, fallback })
		},
		now,
		reason
	);
	return null;
}

function launchModeText(
	store: TrackerPersistenceService,
	current: TrackerItem,
	liveness: ManualLiveness
): string {
	if (liveness.state !== 'none') return 'manual desktop';
	const latest = new TrackerRunReadRepository(store.database, store.node)
		.list({ itemId: current.id })
		.filter(({ node }) => node === store.node)
		.at(-1);
	if (latest) return 'managed run';
	return current.launch_source ?? 'unknown';
}

function nextCheckText(
	current: TrackerItem,
	{ continuing }: { continuing: boolean },
	now: number
): string {
	const eligibleAt = recoveryEligibleAt(current, now, continuing);
	if (eligibleAt !== null) return new Date(eligibleAt).toISOString();
	return 'when Chief of Staff unblocks the item';
}

function livenessText(liveness: ManualLiveness): string {
	if (liveness.state === 'live')
		return `live (last signal ${new Date(liveness.signalAt).toISOString()})`;
	if (liveness.state === 'stopped')
		return `stopped (at ${new Date(liveness.stoppedAt).toISOString()})`;
	if (liveness.state === 'unknown') return 'unknown (no current start or heartbeat)';
	return 'not recorded';
}

export function saveRecovery(
	store: TrackerPersistenceService,
	key: string,
	state: TrackerRecoveryState
) {
	store.writeMeta({ [key]: JSON.stringify(state) });
}
