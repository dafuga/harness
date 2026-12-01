// @harness-uid u_ksy76trvsj
import type {
	TrackerDispatchDecision,
	TrackerDispatchResult,
	TrackerDispatchSnapshot,
	TrackerRunReceipt
} from '../../../services/agents-providers/TrackerDispatcherService.types';
import type {
	TrackerDispatchCommitRequest,
	TrackerDispatchCommitTarget
} from './dispatchCommit.types';
import { dispatchJournalFields } from './dispatchJournalFields';
import { recordLaunchEvents } from './dispatchLaunchEvents';
import type { TrackerPersistenceService } from '../../../services/projects-sessions/TrackerPersistenceService';
import { legacyUnstarted, persistDispatchRun } from './dispatchRunRows';
import {
	trackerStallFields,
	trackerTerminalStall
} from '../../../services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';

export const dueStartKey = 'due_scheduler_last_grant';

/** Commit one decision's runs, launch events and item change in a single journal transaction. */
export function commitDecision(
	target: TrackerDispatchCommitTarget,
	request: TrackerDispatchCommitRequest,
	decide: (snapshot: TrackerDispatchSnapshot) => TrackerDispatchDecision
): TrackerDispatchResult {
	const { store, node, now = Date.now } = target;
	const { itemId, read } = request;
	return store.commitLocal(() => {
		const snapshot = read(itemId);
		const { result, writes } = decide(snapshot);
		for (const run of writes?.runs ?? []) persistDispatchRun(store, run, node);
		recordLaunchEvents(store.database, { snapshot, writes }, now());
		if (writes?.lastDueStartAt !== undefined)
			store.writeMeta({ [dueStartKey]: String(writes.lastDueStartAt) });
		const fields = operationFields(snapshot, writes);
		return { result, operation: fields && { itemId, fields } };
	});
}

function operationFields(
	snapshot: TrackerDispatchSnapshot,
	writes: TrackerDispatchDecision['writes']
) {
	const finished = writes?.runs?.find((run) => newlyFinished(run, snapshot.runs));
	const fields = {
		...(writes?.item && dispatchJournalFields(writes.item)),
		...(finished && finishedRunFields(finished, snapshot.runs, writes?.recoveryPending))
	};
	return Object.keys(fields).length ? fields : undefined;
}

function finishedRunFields(
	run: TrackerRunReceipt,
	previous: readonly TrackerRunReceipt[],
	recoveryPending: boolean | undefined
) {
	const release = previous.some((old) => old.node === run.node && old.id === run.id);
	return {
		...(release && { area_release: run.auto_token, area_attempt: run.attempt }),
		...(!recoveryPending && trackerTerminalStall(run))
	};
}

function newlyFinished(run: TrackerRunReceipt, previous: readonly TrackerRunReceipt[]) {
	return (
		run.state === 'finished' &&
		!previous.some((old) => old.node === run.node && old.id === run.id && old.state === 'finished')
	);
}

export function retireLegacyRun(
	store: TrackerPersistenceService,
	run: TrackerRunReceipt,
	now: number
) {
	store.commitLocal(() => {
		const reason = 'legacy launch expired before startup';
		const { changes } = store.database
			.prepare(
				`UPDATE runs AS r SET state = 'finished', outcome = 'abandoned',
				failure_reason = ?, ended_at = ?
			WHERE r.id = ? AND r.item_id = ? AND r.auto_token = ? AND r.queued_at = ?
			AND ${legacyUnstarted}
			AND NOT EXISTS (SELECT 1 FROM meta WHERE k = 'harness_dispatch_run:' || r.id)`
			)
			.run(reason, now, run.id, run.item_id, run.auto_token, run.queued_at);
		const fields = trackerStallFields('abandoned', reason, String(run.id));
		return { result: undefined, operation: changes ? { itemId: run.item_id, fields } : undefined };
	});
}
