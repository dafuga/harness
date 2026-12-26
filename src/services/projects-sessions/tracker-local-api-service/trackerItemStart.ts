// @harness-uid u_g7kdpz7bel
import type { TrackerItemInput } from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import type { TrackerItemAction } from '../../../utils/projects-sessions/planTrackerItemMutation.types';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerItemFields } from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import { buildTrackerManualPresence } from '../../../utils/projects-sessions/trackerManualPresence';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { handStartNote } from '../tracker-native-runtime-service/trackerManualLiveness';
import { guardTrackerItemStart } from './trackerLocalItemMutation';

const maxRunMs = 480 * 60_000;

export function guardTrackerStartAction(
	ports: { store: TrackerPersistenceService; items: TrackerItemReadRepository },
	action: TrackerItemAction | 'add' | undefined,
	{ itemId, body }: { itemId: string; body: TrackerItemInput }
) {
	if (action !== 'start') return;
	const item = ports.items.getStored(itemId);
	guardTrackerItemStart({ database: ports.store.database, item, sessionRun: body.session_run });
}

/**
 * A start that no managed run made is the hand session's first liveness signal. It joins the
 * start's own write, and withdraws a requested launch that no run has taken.
 */
const presenceClearingActions = new Set(['done', 'block', 'ignore']);

export function handStartFields(
	store: TrackerPersistenceService,
	action: TrackerItemAction | 'add' | undefined,
	{ itemId, body }: { itemId: string; body: TrackerItemInput }
): TrackerItemFields {
	if (body.manual_presence !== undefined) return {};
	if (action && presenceClearingActions.has(action)) return { manual_presence: null };
	if (action === 'note') return notePresenceFields(store, itemId, body);
	if (action !== 'start' || body.session_run || unfinishedRun(store, itemId)) return {};
	return manualStartFields(store, itemId);
}

function manualStartFields(store: TrackerPersistenceService, itemId: string): TrackerItemFields {
	const withdrawn = { auto: null, launch_target: null, launch_source: null, launch_pick: null };
	const presence = buildTrackerManualPresence({ itemId, host: store.node, now: store.now() });
	return {
		'note+': `${handStartNote} ${store.node}.`,
		manual_presence: JSON.stringify(presence),
		...withdrawn
	};
}

function notePresenceFields(
	store: TrackerPersistenceService,
	itemId: string,
	body: TrackerItemInput
): TrackerItemFields {
	if (body.session_run) return {};
	const note = typeof body.text === 'string' ? body.text : body.note;
	return typeof note === 'string' ? manualNotePresenceFields(store, itemId, note) : {};
}

function manualNotePresenceFields(
	store: TrackerPersistenceService,
	itemId: string,
	note: string
): TrackerItemFields {
	if (/^\s*stopped:/i.test(note)) return { manual_presence: null };
	const heartbeat = /^\s*session heartbeat:\s*(.*)$/i.exec(note);
	if (!heartbeat || unfinishedRun(store, itemId)) return {};
	const presence = buildTrackerManualPresence({
		itemId,
		host: store.node,
		now: store.now(),
		summary: heartbeat[1] || undefined
	});
	return { manual_presence: JSON.stringify(presence) };
}

function unfinishedRun(store: TrackerPersistenceService, itemId: string): boolean {
	const runs = new TrackerRunReadRepository(store.database, store.node).list({ itemId });
	const recent = store.now() - maxRunMs;
	return runs.some(
		(run) =>
			run.state !== 'finished' &&
			// Another computer's run that was never settled here stops counting after its limit.
			(run.node === store.node ||
				(run.resumed_at ?? run.started_at ?? run.queued_at ?? 0) >= recent)
	);
}
