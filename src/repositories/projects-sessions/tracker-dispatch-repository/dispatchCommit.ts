// @harness-uid u_ksy76trvsj
import { randomUUID } from 'node:crypto';
import type {
	TrackerDispatchDecision,
	TrackerDispatchResult,
	TrackerDispatchSnapshot,
	TrackerRunReceipt
} from '../../../services/agents-providers/TrackerDispatcherService.types';
import { declinedHostLaunch } from '../../../services/agents-providers/tracker-dispatcher-service/runGiveUp';
import { finishRun } from '../../../services/agents-providers/tracker-dispatcher-service/runReceipt';
import type {
	TrackerDispatchCommitRequest,
	TrackerDispatchCommitTarget
} from './dispatchCommit.types';
import { dispatchJournalFields } from './dispatchJournalFields';
import { recordLaunchEvents } from './dispatchLaunchEvents';
import type { TrackerPersistenceService } from '../../../services/projects-sessions/TrackerPersistenceService';
import { legacyUnstarted, persistDispatchRun } from './dispatchRunRows';
import { recordWatchdogAlert } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import {
	trackerStallFields,
	trackerTerminalStall
} from '../../../services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { trackerLaunchOverlap } from './dispatchLaunchOverlap';

export { liveLaunchRun, trackerLaunchOverlap } from './dispatchLaunchOverlap';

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
		if (result.status === 'start' || result.status === 'requested') {
			const startToken = result.status === 'start' ? result.run.auto_token : result.intent.token;
			const reason = trackerLaunchOverlap(store, itemId, { now: now(), startToken });
			if (reason) return { result: { status: 'held', reason } };
		}
		for (const run of writes?.runs ?? []) persistDispatchRun(store, run, node);
		recordLaunchEvents(store.database, { snapshot, writes }, now());
		persistDecisionMeta(store, itemId, writes, now());
		const fields = operationFields(snapshot, writes);
		return { result, operation: fields && { itemId, fields } };
	});
}

function persistDecisionMeta(
	store: TrackerPersistenceService,
	itemId: string,
	writes: TrackerDispatchDecision['writes'],
	at: number
) {
	if (writes?.lastDueStartAt !== undefined)
		store.writeMeta({ [dueStartKey]: String(writes.lastDueStartAt) });
	if (writes?.cosAlert)
		recordWatchdogAlert(store, { ...writes.cosAlert, itemId, localOnly: true }, at);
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
		const waited = Math.max(0, Math.round((now - run.queued_at) / 60_000));
		const reason = `legacy launch expired before startup (phase: queued, waited ${waited}m)`;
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

/** Move a declined portable launch to another eligible host and mint a fresh auto token. */
export function rerouteDeclinedLaunch(
	store: TrackerPersistenceService,
	read: (id: string) => TrackerDispatchSnapshot,
	request: {
		node: string;
		id: string;
		token: string;
		target: string;
		reason: string;
		retry?: TrackerRunReceipt;
		now: number;
	}
): boolean {
	return store.commitLocal(() => commitDeclinedTransfer(store, read, request));
}

function commitDeclinedTransfer(
	store: TrackerPersistenceService,
	read: (id: string) => TrackerDispatchSnapshot,
	{ node, id, token, target, reason, retry, now }: Parameters<typeof rerouteDeclinedLaunch>[2]
) {
	const { item, runs } = read(id);
	if (!transferableDeclinedItem(item, token) || alreadyDeclinedHost(runs, target))
		return { result: false };
	const queued = retry && runs.find((entry) => entry.id === retry.id && entry.state === 'queued');
	if (queued)
		persistDispatchRun(store, finishRun(queued, { outcome: 'rejected', reason, now }), node);
	const gaveUp = item?.blockedReason?.startsWith('auto-launch gave up after');
	return {
		result: true,
		operation: {
			itemId: id,
			fields: {
				...(gaveUp && { status: 'open', blocked_reason: null, needs_daniel: 0, question: null }),
				computer: target,
				launch_target: target,
				auto: randomUUID(),
				'note+': reason
			}
		}
	};
}

function alreadyDeclinedHost(runs: TrackerDispatchSnapshot['runs'], target: string) {
	return runs.some(
		(entry) =>
			entry.node === target &&
			entry.outcome === 'rejected' &&
			declinedHostLaunch(entry.failure_reason)
	);
}

function transferableDeclinedItem(item: TrackerDispatchSnapshot['item'], token: string) {
	return Boolean(
		item && !item.deleted && !item.sensitive && !item.repo && item.launch?.token === token
	);
}
