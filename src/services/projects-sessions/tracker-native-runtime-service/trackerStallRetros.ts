// @harness-uid u_bl6xl2h4a3
import { randomUUID } from 'node:crypto';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerSequencedOperation } from '../../../repositories/projects-sessions/TrackerOperationRepository.types';
import { hubMessageLine } from '../../../utils/projects-sessions/hubSessionMessages';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { checkHandoffOperation, executionContextForItem } from './trackerCheckHandoffs';
import { retroBrief, retroFields, writeStallAlert } from './trackerRetroCreation';
import type { CheckHandoffInfo } from './trackerCheckHandoffs.types';
import { dependencyWaitFor, dependencyWaitHandlesReport } from './trackerDependencyWaits';
import { detachedCheckHandlesReport } from './trackerDetachedCheckAlerts';
import { expectedWait } from './trackerExpectedWait';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import {
	readTrackerStall,
	recordReplicatedPaneDeliveryAlert,
	stallCause,
	stallDigest
} from './trackerStallEvents';
import type { TrackerRetroLaunch, TrackerStallEvent } from './trackerStallRetros.types';

const day = 24 * 60 * 60_000;
const cursorKey = 'tracker_stall_retro_cursor';
const retroActor = 'Tracker retrospective';

/** The hub alone converts local and replicated stall observations into child items. */
export function watchTrackerStalls(store: TrackerPersistenceService, launch: TrackerRetroLaunch) {
	const items = new TrackerItemReadRepository(store.database, store.now);
	if (store.getMeta(cursorKey) === null) store.writeMeta({ [cursorKey]: String(store.maxSeq()) });
	let draining = false;
	const drain = () => {
		if (draining) return;
		draining = true;
		try {
			const upper = store.maxSeq();
			let cursor = Number(store.getMeta(cursorKey));
			while (cursor < upper) {
				const batch = store.opsSince(cursor, 100).filter(({ seq }) => seq <= upper);
				for (const op of batch) applyStallOperation(store, items, launch, op);
				cursor = batch.at(-1)?.seq ?? upper;
				store.writeMeta({ [cursorKey]: String(cursor) });
			}
		} catch (error) {
			// The source change is already committed. Leave the cursor behind for retry.
			console.error('tracker: failed to process stall reports', sanitizeTrackerText(String(error)));
		} finally {
			draining = false;
		}
	};
	store.subscribe(drain);
	drain();
}

function applyStallOperation(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	launch: TrackerRetroLaunch,
	op: TrackerSequencedOperation
) {
	if (recordReplicatedPaneDeliveryAlert(store, items, op, recordWatchdogAlert)) return;
	const event = readTrackerStall(op);
	if (!event) return;
	const parent = items.getStored(op.item_id);
	if (!eligibleParent(store, parent, event)) return;
	const now = store.now();
	const reason = hubMessageLine(sanitizeTrackerText(event.reason));
	const cause = stallCause(event.kind, reason);
	const receipt = stallDigest(`${op.node}:${event.kind}:${event.identity}:${cause}`);
	const summary = `Stall on ${op.node} (${event.kind}): ${reason}`;
	const note = `${summary}\nStall cause ${cause}, report ${receipt}`;
	const terminal = ['blocked', 'failed', 'abandoned', 'timed_out'].includes(event.kind);
	const handoffInfo = terminal ? executionContextForItem(parent, event.reason) : undefined;
	store.commitLocal(() =>
		applyStallReport({
			store,
			items,
			launch,
			op,
			parent,
			event,
			now,
			cause,
			receipt,
			summary,
			note,
			reason,
			handoffInfo
		})
	);
}

interface StallReportContext {
	store: TrackerPersistenceService;
	items: TrackerItemReadRepository;
	launch: TrackerRetroLaunch;
	op: TrackerSequencedOperation;
	parent: TrackerItem;
	event: TrackerStallEvent;
	now: number;
	cause: string;
	receipt: string;
	summary: string;
	note: string;
	reason: string;
	handoffInfo: CheckHandoffInfo | undefined;
}

function applyStallReport(context: StallReportContext) {
	const { store, items, launch, op, parent, event, now, cause, receipt, summary, note, reason } =
		context;
	const fresh = items.getStored(parent.id) ?? parent;
	const handoff = checkHandoffOperation({
		store,
		fresh,
		itemId: parent.id,
		info: context.handoffInfo,
		now,
		actor: retroActor
	});
	if (handoff)
		return { result: undefined, ...(handoff.operation && { operation: handoff.operation }) };
	if (transitionSeen(store, parent.id, cause, now)) return { result: undefined };
	const retros = items
		.list({ parent: parent.id, status: 'all', limit: -1 })
		.filter(({ title }) => title?.startsWith('Retro: '));
	if (alreadyReported({ store, parent, fresh, retros, receipt, cause, event, now }))
		return { result: undefined };
	const retro = matchingRetro(retros, cause, now);
	const itemId = retro?.id ?? randomUUID().replace(/-/g, '').slice(0, 10);
	const creation = retro
		? {}
		: {
				...retroFields(parent, { itemId, now, store }, launch),
				notes: `${retroBrief}\n\n${summary}`
			};
	writeStallAlert(store, { itemId, parent, cause, reason, host: op.node }, now);
	return {
		result: undefined,
		operation: { itemId, fields: { ...creation, 'note+': note }, actor: retroActor }
	};
}

/**
 * The block transition and the run-exit report of one cause report once. The window is
 * keyed by cause alone: twins can differ in case or formatting, or arrive after hub
 * processing lag far beyond the window, with the same normalized cause.
 */
function transitionSeen(
	store: TrackerPersistenceService,
	itemId: string,
	cause: string,
	now: number
): boolean {
	const key = `stall_transition:${itemId}:${stallDigest(cause)}`;
	const seenAt = Number(store.getMeta(key) ?? 0);
	if (seenAt && now - seenAt < 60_000) return true;
	store.writeMeta({ [key]: String(now) });
	return false;
}

/**
 * One actionable report per unresolved cause: an exact receipt seen before, an active
 * retro already carrying this cause while the parent stays blocked, or bookkeeping that
 * links an existing prerequisite, all suppress later twins.
 */
function alreadyReported({
	store,
	parent,
	fresh,
	retros,
	receipt,
	cause,
	event,
	now
}: {
	store: TrackerPersistenceService;
	parent: TrackerItem;
	fresh: TrackerItem;
	retros: readonly TrackerItem[];
	receipt: string;
	cause: string;
	event: TrackerStallEvent;
	now: number;
}): boolean {
	if (
		retros.some(({ notes_log }) => notes_log.some(({ text }) => text.endsWith(`report ${receipt}`)))
	)
		return true;
	const causeSeen = retros.some(
		({ status, notes_log }) =>
			status !== 'done' &&
			status !== 'ignored' &&
			notes_log.some(({ text }) => text.includes(`\nStall cause ${cause}, report `))
	);
	if (causeSeen && fresh.status === 'blocked') return true;
	return linksExistingPrerequisite(store, parent, matchingRetro(retros, cause, now), event);
}
/**
 * Linking an existing prerequisite to an already-reported stall is bookkeeping, not a new
 * stall: a pending wait without a recheck checkpoint still escapes the gate above, so the
 * duplicate report is suppressed here instead of appending a second cause to the retro.
 */
function linksExistingPrerequisite(
	store: TrackerPersistenceService,
	parent: TrackerItem,
	retro: TrackerItem | undefined,
	event: TrackerStallEvent
): boolean {
	return Boolean(
		retro &&
		retro.status !== 'done' &&
		retro.status !== 'ignored' &&
		event.kind === 'blocked' &&
		dependencyWaitFor(store.database, parent)?.upstreamId
	);
}

function eligibleParent(
	store: TrackerPersistenceService,
	item: TrackerItem,
	event: TrackerStallEvent
): boolean {
	if (!item.title || item.title.startsWith('Retro: ') || item.deleted || item.status === 'ignored')
		return false;
	// A verified dependency wait owns both the block and the run-exit report (see the waits
	// module). A closed item (done) never retros, duplicate or canonical.
	if (dependencyWaitHandlesReport(store, item, store.now(), event.reason)) return false;
	// A detached-verification handoff (shared check + GitHub checks, then merge owner) is an
	// expected wait while active; failed or superseded handoffs alert once via the monitor.
	if (detachedCheckHandlesReport(store, item, store.now())) return false;
	if (item.status === 'done') return false;
	if (event.kind === 'failed') return true;
	return !expectedWait(item, event);
}

function matchingRetro(retros: readonly TrackerItem[], cause: string, now: number) {
	const active = retros.find(
		({ status, notes_log }) =>
			status !== 'done' &&
			status !== 'ignored' &&
			notes_log.some(({ text }) => text.includes(`\nStall cause ${cause}, report `))
	);
	return active ?? retros.find(({ created_at }) => now - Date.parse(created_at ?? '') < day);
}
