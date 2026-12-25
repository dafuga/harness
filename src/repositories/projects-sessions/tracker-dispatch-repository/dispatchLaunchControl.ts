// @harness-uid u_ksy76trvsj
import type {
	TrackerDispatchSnapshot,
	TrackerRunReceipt
} from '../../../services/agents-providers/TrackerDispatcherService.types';
import type { TrackerPersistenceService } from '../../../services/projects-sessions/TrackerPersistenceService';
import {
	canonicalNode,
	minute
} from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import { finishRun } from '../../../services/agents-providers/tracker-dispatcher-service/runReceipt';
import { canMoveUnclaimedLaunch } from './dispatchItemFields';
import { managedDispatchRuns, persistDispatchRun } from './dispatchRunRows';
import { trackerStopControl } from './dispatchStopControl';

const automaticStartsKey = 'harness_automatic_launch_slots';

export function trackerDispatchControl(
	store: TrackerPersistenceService,
	node: string,
	snapshot: (id: string) => TrackerDispatchSnapshot,
	now: () => number
) {
	return {
		reserveAutomaticSlot(at: number) {
			return store.commitLocal(() => {
				const history = JSON.parse(store.getMeta(automaticStartsKey) ?? '[]') as number[];
				const recent = history.filter((entry) => at - entry < minute);
				if (recent.length >= 2) return { result: false };
				store.writeMeta({ [automaticStartsKey]: JSON.stringify([...recent, at]) });
				return { result: true };
			});
		},
		releaseAutomaticSlot(at: number) {
			return store.commitLocal(() => {
				const history = JSON.parse(store.getMeta(automaticStartsKey) ?? '[]') as number[];
				const index = history.lastIndexOf(at);
				if (index < 0) return { result: false };
				history.splice(index, 1);
				store.writeMeta({ [automaticStartsKey]: JSON.stringify(history) });
				return { result: true };
			});
		},
		moveUnclaimedLaunch(id: string, token: string, target: string, reason: string) {
			return store.commitLocal(() => {
				if (!canMoveUnclaimedLaunch(snapshot(id), node, token, now())) return { result: false };
				return {
					result: true,
					operation: {
						itemId: id,
						fields: {
							computer: target,
							launch_target: target,
							'note+': reason
						}
					}
				};
			});
		},
		...trackerStopControl(store, node, snapshot, now)
	};
}

/** Finish this computer's queued runs that no host was ever asked to start. */
export function cancelQueuedDispatchRuns(
	store: TrackerPersistenceService,
	itemId: string,
	now: number
) {
	if (!store.database.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'runs'").get()) return;
	const node = canonicalNode(store.node, {});
	for (const run of managedDispatchRuns(store.database, node)) {
		if (run.item_id !== itemId || run.revision < 0 || !neverDispatched(run)) continue;
		const reason = 'launch cancelled before startup';
		persistDispatchRun(
			store,
			finishRun(run, { outcome: 'abandoned', reason, now, startupPhase: 'cancelled' }),
			node
		);
	}
}

function neverDispatched({ state, dispatch_at, started_at }: TrackerRunReceipt) {
	return state === 'queued' && dispatch_at === undefined && started_at === null;
}
