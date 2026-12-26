// @harness-uid u_bl6xl2h4a3
import { randomUUID } from 'node:crypto';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerSequencedOperation } from '../../../repositories/projects-sessions/TrackerOperationRepository.types';
import { hubMessageLine } from '../../../utils/projects-sessions/hubSessionMessages';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { checkHandoffOperation, executionContextForItem } from './trackerCheckHandoffs';
import {
	retroBrief,
	retroFields,
	suppressLiveTmuxOwnerRetro,
	writeStallAlert
} from './trackerRetroCreation';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import {
	readTrackerStall,
	recordLandingBlocker,
	recordReplicatedPaneDeliveryAlert,
	stallCause,
	stallDigest
} from './trackerStallEvents';
import {
	eligibleParent,
	linksExistingPrerequisite,
	matchingRetro,
	matchingSharedCauseRetro,
	rememberSharedCauseRetro,
	sharedStallCause
} from './trackerStallRetroEligibility';
import type {
	StallReportContext,
	TrackerRetroLaunch,
	TrackerStallEvent
} from './trackerStallRetros.types';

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
	recordLandingBlocker(store, items, op, recordWatchdogAlert);
	if (recordReplicatedPaneDeliveryAlert(store, items, op, recordWatchdogAlert)) return;
	const event = readTrackerStall(op);
	if (!event) return;
	const parent = items.getStored(op.item_id);
	if (suppressLiveTmuxOwnerRetro(store, items, { parent, event, actor: retroActor })) return;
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

function applyStallReport(context: StallReportContext) {
	const { store, items, parent, event, now, cause, receipt } = context;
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
	const sharedCause = sharedStallCause(event.kind, context.reason);
	const shared = sharedCause
		? matchingSharedCauseRetro(store, items, sharedCause, cause)
		: undefined;
	if (shared && shared.parent !== parent.id) return appendSharedRetro(context, shared, sharedCause);
	return writeLocalRetro(context, shared ?? matchingRetro(retros, cause, now), sharedCause);
}

function writeLocalRetro(
	context: StallReportContext,
	retro: TrackerItem | undefined,
	sharedCause: string | undefined
) {
	const { store, launch, op, parent, now, cause, summary, note, reason } = context;
	const itemId = retro?.id ?? randomUUID().replace(/-/g, '').slice(0, 10);
	const creation = retro
		? {}
		: {
				...retroFields(parent, { itemId, now, store }, launch),
				notes: `${retroBrief}\n\n${summary}`
			};
	if (sharedCause) rememberSharedCauseRetro(store, sharedCause, itemId);
	writeStallAlert(store, { itemId, parent, cause, reason, host: op.node }, now);
	return {
		result: undefined,
		operation: { itemId, fields: { ...creation, 'note+': note }, actor: retroActor }
	};
}

function appendSharedRetro(
	context: StallReportContext,
	shared: TrackerItem,
	sharedCause: string | undefined
) {
	const { store, parent, op, event, reason, cause, receipt } = context;
	if (
		shared.notes_log.some(
			({ text }) =>
				text.endsWith(`report ${receipt}`) ||
				(text.includes(`for ${parent.id.slice(0, 6)} (`) &&
					text.includes(`\nStall cause ${cause}, report `))
		)
	)
		return { result: undefined };
	if (sharedCause) rememberSharedCauseRetro(store, sharedCause, shared.id);
	const note = `Stall on ${op.node} (${event.kind}) for ${parent.id.slice(0, 6)} (${parent.title}): ${reason}\nStall cause ${cause}, report ${receipt}`;
	return {
		result: undefined,
		operation: { itemId: shared.id, fields: { 'note+': note }, actor: retroActor }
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
