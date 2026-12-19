// @harness-uid u_bl6xl2h4a3
import { readPendingTrackerQuestion } from '../../../repositories/projects-sessions/tracker-operation-repository/readPendingTrackerQuestion';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { trackerFlagBlocksRecovery } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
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
	const reason = `Tracker recovery: ${detail} (${observedRecoveryOutcome(store, item.id)}).`;
	recordWatchdogAlert(
		store,
		{
			itemId: item.id,
			kind: 'recovery-failed',
			reason,
			identity: `${key}:${now}`,
			persist: () => saveRecovery(store, key, { ...state, token: null })
		},
		now,
		`${reason} On ${store.node}, Chief of Staff should inspect the launcher and unblock the item when retry is safe.`
	);
	return null;
}

export function saveRecovery(
	store: TrackerPersistenceService,
	key: string,
	state: TrackerRecoveryState
) {
	store.writeMeta({ [key]: JSON.stringify(state) });
}
