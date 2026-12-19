// @harness-uid u_ksy76trvsj
import { randomUUID } from 'node:crypto';
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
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
import { TrackerRunReadRepository } from '../TrackerRunReadRepository';
import type { TrackerListedRun } from '../TrackerRunReadRepository.types';
import { recordWatchdogAlert } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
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
		if (result.status === 'start') {
			const reason = trackerLaunchOverlap(store, itemId, {
				now: now(),
				startToken: result.run.auto_token
			});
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
	const awaiting = snapshot.item?.awaitingAnswer;
	const fields = {
		...(writes?.item && dispatchJournalFields(writes.item)),
		...(finished && finishedRunFields(finished, snapshot.runs, writes?.recoveryPending, awaiting))
	};
	return Object.keys(fields).length ? fields : undefined;
}

function finishedRunFields(
	run: TrackerRunReceipt,
	previous: readonly TrackerRunReceipt[],
	recoveryPending: boolean | undefined,
	awaitingAnswer: boolean | undefined
) {
	const release = previous.some((old) => old.node === run.node && old.id === run.id);
	return {
		...(release && { area_release: run.auto_token, area_attempt: run.attempt }),
		...(!recoveryPending && trackerTerminalStall(run, awaitingAnswer))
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

/** Compare linked requests against known runs and order simultaneous pending intents. */
export function trackerLaunchOverlap(
	{ database, node }: Pick<TrackerPersistenceService, 'database' | 'node'>,
	itemId: string,
	{ now, startToken }: { now: number; startToken?: string }
) {
	if (startToken && /#force-[\da-f-]{36}$/.test(startToken)) return undefined;
	const runs = new TrackerRunReadRepository(database, node);
	for (const match of launchRelations(database, itemId)) {
		const history = runs.list({ itemId: match.id });
		const active = history.find((run) => liveLaunchRun(run, node, now));
		if (match.id === itemId && reusesLaunch(match, startToken)) continue;
		if (active)
			return `Item ${match.id} already has run #${active.id} (${active.state}) on ${active.node}`;
		if (match.id !== itemId && pendingLaunchBefore(match, history, Boolean(startToken)))
			return `Item ${match.id} already has a pending launch`;
	}
	return undefined;
}

function reusesLaunch(match: ReturnType<typeof launchRelations>[number], startToken?: string) {
	return startToken !== undefined || Boolean(match.auto && match.status !== 'done');
}

export function liveLaunchRun(run: TrackerListedRun, node: string, now: number) {
	const seenAt = run.resumed_at ?? run.started_at ?? run.queued_at ?? 0;
	return (
		run.state !== 'finished' &&
		run.ended_at == null &&
		(run.node === node || now - seenAt <= 8 * 60 * 60_000)
	);
}

function launchRelations(database: SqliteDatabase, itemId: string) {
	return database
		.prepare(
			`SELECT related.id, related.auto, related.status,
			coalesce(json_extract(related.clocks, '$.auto'), '') || related.id
				< coalesce(json_extract(item.clocks, '$.auto'), '') || item.id AS first
		FROM items item JOIN items related ON related.deleted = 0 AND
			(related.id = item.id OR (related.parent != '' AND substr(item.id, 1, length(related.parent)) = related.parent)
			OR (item.parent != '' AND substr(related.id, 1, length(item.parent)) = item.parent))
		WHERE item.id = ? ORDER BY related.id`
		)
		.all(itemId) as { id: string; auto: string | null; status: string | null; first: number }[];
}

function pendingLaunchBefore(
	match: ReturnType<typeof launchRelations>[number],
	history: TrackerListedRun[],
	dispatching: boolean
) {
	return Boolean(
		match.auto &&
		match.status !== 'done' &&
		match.status !== 'ignored' &&
		(!dispatching || match.first) &&
		!history.some(({ auto_token }) => auto_token === match.auto)
	);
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
