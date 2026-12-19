// @harness-uid u_bl6xl2h4a3
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerSequencedOperation } from '../../../repositories/projects-sessions/TrackerOperationRepository.types';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerDispatchSnapshot } from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { dependencyWaitHandlesReport } from './trackerDependencyWaits';
import { expectedWait } from './trackerExpectedWait';
import type { TrackerStallEvent } from './trackerStallRetros.types';

export const stallRetroActor = 'Tracker retrospective';

const recordedStallPattern =
	/Stall on \S+ \((blocked|failed|abandoned|timed_out|idle|overdue)\): ([^\n]*)\nStall cause ([0-9a-f]{24}), report ([0-9a-f]{24})/g;
const eligibilityFields = new Set([
	'status',
	'blocked_reason',
	'blocked_on',
	'blocked_owner',
	'blocked_recheck_at',
	'answer',
	'answered_at',
	'resolved',
	'needs_daniel',
	'question',
	'schedule_off',
	'schedule_never',
	'schedule_hold_reason',
	'deleted',
	'title',
	'chief_answer',
	'chief_review'
]);
const blockedKinds = new Set(['blocked', 'idle', 'overdue']);

interface RecordedStall extends TrackerStallEvent {
	cause: string;
	receipt: string;
}

interface StallEvaluation {
	store: TrackerPersistenceService;
	parent: TrackerItem | undefined;
	now: number;
	terminalOnly: boolean;
}

interface DiscardRequest {
	store: TrackerPersistenceService;
	items: TrackerItemReadRepository;
	retro: TrackerItem;
	cause: string;
	events: readonly RecordedStall[];
}

/** The stall reports a retro carries, read back from its journaled stall notes. */
export function recordedStallEvents(item: TrackerItem): RecordedStall[] {
	const events = new Map<string, RecordedStall>();
	for (const { text } of item.notes_log) {
		for (const [, kind, reason, cause, receipt] of text.matchAll(recordedStallPattern)) {
			if (!events.has(receipt))
				events.set(receipt, {
					kind: kind as TrackerStallEvent['kind'],
					reason,
					identity: receipt,
					cause,
					receipt
				});
		}
	}
	return [...events.values()];
}

/** Discard queued retros that a parent change just made obsolete. */
export function discardObsoleteStallRetros(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	op: Pick<TrackerSequencedOperation, 'item_id' | 'fields'>
): void {
	if (!Object.keys(op.fields).some((field) => eligibilityFields.has(field))) return;
	let parent: TrackerItem;
	try {
		parent = items.getStored(op.item_id);
	} catch {
		return;
	}
	if (parent.title?.startsWith('Retro: ')) return;
	for (const retro of items.list({ parent: parent.id, status: 'all', limit: -1 })) {
		discardStallRetro(store, items, retro, parent);
	}
}

/** Hold or discard a retro at dispatch time; return the reason it must not start now. */
export function stallRetroDispatchHold(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository
) {
	return (snapshot: TrackerDispatchSnapshot): string | undefined =>
		retroDispatchHold({ store, items, snapshot });
}

function retroDispatchHold(request: {
	store: TrackerPersistenceService;
	items: TrackerItemReadRepository;
	snapshot: TrackerDispatchSnapshot;
}): string | undefined {
	const { store, items, snapshot } = request;
	const queued = queuedRetro(items, snapshot);
	if (!queued) return undefined;
	const cause = obsoleteStallCause({
		store,
		parent: queued.parent,
		events: queued.events,
		now: store.now(),
		terminalOnly: false
	});
	if (cause) {
		discardRetro({ store, items, retro: queued.retro, cause, events: queued.events });
		return `Stall retro discarded before dispatch: ${cause}`;
	}
	return queued.parent?.schedule_hold || queued.parent?.schedule_off
		? 'Stall retro held while the parent launch is paused by the operator'
		: undefined;
}

function queuedRetro(items: TrackerItemReadRepository, snapshot: TrackerDispatchSnapshot) {
	const item = snapshot.item;
	if (!item?.title.startsWith('Retro: ')) return undefined;
	if (snapshot.runs.some((run) => run.state !== 'finished')) return undefined;
	let retro: TrackerItem;
	try {
		retro = items.getStored(item.id);
	} catch {
		return undefined;
	}
	if (retro.status !== 'open' || !retro.parent) return undefined;
	const events = recordedStallEvents(retro);
	if (!events.length) return undefined;
	let parent: TrackerItem | undefined;
	try {
		parent = items.getStored(retro.parent);
	} catch {
		parent = undefined;
	}
	return { retro, parent, events };
}

function discardStallRetro(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	retro: TrackerItem,
	parent: TrackerItem
): void {
	if (retro.status !== 'open' || !retro.title?.startsWith('Retro: ') || retro.parent !== parent.id)
		return;
	const events = recordedStallEvents(retro);
	if (!events.length || hasActiveRun(store, retro.id)) return;
	// The watcher discards only terminal invalidation. A transient unblock may be
	// followed by a re-block that groups onto this retro; dispatch re-reads the
	// parent and discards there if it is still unblocked at claim time.
	const cause = obsoleteStallCause({ store, parent, events, now: store.now(), terminalOnly: true });
	if (cause) discardRetro({ store, items, retro, cause, events });
}

function discardRetro(request: DiscardRequest): void {
	const { store, items, retro, cause, events } = request;
	const receipts = [...new Set(events.map(({ receipt }) => receipt))];
	store.commitLocal(() => {
		let fresh: TrackerItem;
		try {
			fresh = items.getStored(retro.id);
		} catch {
			return { result: false };
		}
		if (fresh.status !== 'open') return { result: false };
		return {
			result: true,
			operation: {
				itemId: fresh.id,
				actor: stallRetroActor,
				fields: {
					status: 'ignored',
					ignored_reason: `obsolete stall report discarded: ${cause}`,
					ignored_by: stallRetroActor,
					ignored_at: new Date(store.now()).toISOString(),
					ignored_until: null,
					ignored_prev_status: fresh.status,
					auto: null,
					launch_target: null,
					launch_source: null,
					launch_pick: null,
					'note+': `Discarded obsolete stall report ${receipts.join(', ')}: ${cause}.`
				}
			}
		};
	});
}

function obsoleteStallCause(request: StallEvaluation & { events: readonly RecordedStall[] }) {
	const { store, parent, events, now, terminalOnly } = request;
	if (!events.length) return undefined;
	if (!parent) return 'parent item is missing';
	const causes = events.map((event) =>
		eventObsoleteCause({ store, parent, now, terminalOnly }, event)
	);
	return causes.some((cause) => !cause) ? undefined : causes[0];
}

function eventObsoleteCause(
	request: StallEvaluation & { parent: TrackerItem },
	event: TrackerStallEvent
) {
	const { store, parent, terminalOnly } = request;
	const terminal = terminalObsoleteCause(request);
	if (terminal) return terminal;
	if (event.kind === 'failed') return undefined;
	if (!terminalOnly && blockedKinds.has(event.kind) && parent.status !== 'blocked')
		return `parent is ${parent.status}, no longer blocked`;
	if (expectedWait(store, parent, event)) return 'the wait is now acknowledged as expected';
	return undefined;
}

function terminalObsoleteCause(
	request: StallEvaluation & { parent: TrackerItem }
): string | undefined {
	const { store, parent, now } = request;
	if (!parent.title || parent.title.startsWith('Retro: ')) return 'parent is no longer a work item';
	if (parent.deleted) return 'parent is deleted';
	if (parent.status === 'ignored') return 'parent is ignored';
	if (dependencyWaitHandlesReport(store, parent, now))
		return 'a verified dependency wait now handles the parent';
	if (parent.status === 'done') return 'parent is done';
	return undefined;
}

function hasActiveRun(store: TrackerPersistenceService, itemId: string): boolean {
	return new TrackerRunReadRepository(store.database, store.node)
		.list({ itemId })
		.some(({ state }) => state !== 'finished');
}
