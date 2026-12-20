// @harness-uid u_bl6xl2h4a3
import { createHash, randomUUID } from 'node:crypto';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerSequencedOperation } from '../../../repositories/projects-sessions/TrackerOperationRepository.types';
import { hubMessageLine } from '../../../utils/projects-sessions/hubSessionMessages';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { dependencyWaitFor, dependencyWaitHandlesReport } from './trackerDependencyWaits';
import { detachedCheckHandlesReport } from './trackerDetachedCheckAlerts';
import { expectedWait } from './trackerExpectedWait';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import {
	readTrackerStall,
	recordReplicatedPaneDeliveryAlert,
	stallAlertKind,
	stallAlertWake
} from './trackerStallEvents';
import type { TrackerRetroLaunch, TrackerStallEvent } from './trackerStallRetros.types';

const day = 24 * 60 * 60_000;
const cursorKey = 'tracker_stall_retro_cursor';
const retroActor = 'Tracker retrospective';
const retroModel = 'gpt-6.2-sol:low';
const retroBrief = [
	'Identify what stalled and determine the root cause from the parent item and run evidence.',
	'Explain why Tracker monitoring and Chief of Staff did not catch or resolve the stall sooner.',
	'Ship prevention through a PR, a rule in both Claude and Codex skills, or a follow-up Tracker item. Verify it and record the evidence.',
	'Unblock and relaunch the parent when safe. Check for an existing run, respect approvals and holds, and record the result or remaining blocker.'
].join('\n');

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
	const receipt = digest(`${op.node}:${event.kind}:${event.identity}:${cause}`);
	const summary = `Stall on ${op.node} (${event.kind}): ${reason}`;
	const note = `${summary}\nStall cause ${cause}, report ${receipt}`;
	store.commitLocal(() => {
		// The block transition and the run-exit report of one cause arrive together; report once.
		const transitionKey = `stall_transition:${parent.id}:${digest(`${cause}:${reason}`)}`;
		const seenAt = Number(store.getMeta(transitionKey) ?? 0);
		if (seenAt && now - seenAt < 60_000) return { result: undefined };
		store.writeMeta({ [transitionKey]: String(now) });
		const retros = items
			.list({ parent: parent.id, status: 'all', limit: -1 })
			.filter(({ title }) => title?.startsWith('Retro: '));
		if (
			retros.some(({ notes_log }) =>
				notes_log.some(({ text }) => text.endsWith(`report ${receipt}`))
			)
		)
			return { result: undefined };
		const retro = matchingRetro(retros, cause, now);
		if (linksExistingPrerequisite(store, parent, retro, event)) return { result: undefined };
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
	});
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
	if (dependencyWaitHandlesReport(store, item, store.now())) return false;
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

function retroFields(
	parent: TrackerItem,
	{ itemId, now, store }: { itemId: string; now: number; store: TrackerPersistenceService },
	launch: TrackerRetroLaunch
) {
	const body = {
		title: `Retro: ${parent.title}`,
		parent: parent.id,
		owner: 'Chief of Staff',
		agent: 'harness',
		project: 'harness',
		priority: 'low',
		computer: store.node
	};
	const context = { node: store.node, now, candidates: [], launchNonce: randomUUID() };
	const { planLaunch, validateModel } = launch;
	const queued = planLaunch &&
		validateModel && {
			body: { ...body, auto: true, model: retroModel },
			context: {
				...context,
				validateModel,
				planLaunch: (fields: Parameters<typeof planLaunch>[0]) =>
					planLaunch(fields, undefined, 'automatic')
			}
		};
	if (queued) {
		try {
			return planTrackerItemMutation({ action: 'add', itemId, body: queued.body }, queued.context)
				.fields;
		} catch (error) {
			console.error('tracker: could not queue retrospective', sanitizeTrackerText(String(error)));
		}
	}
	const plan = planTrackerItemMutation({ action: 'add', itemId, body }, context);
	return { ...plan.fields, model: retroModel, explicit_model: retroModel };
}

function writeStallAlert(
	store: TrackerPersistenceService,
	{
		itemId,
		parent,
		cause,
		reason,
		host
	}: { itemId: string; parent: TrackerItem; cause: string; reason: string; host: string },
	now: number
) {
	recordWatchdogAlert(
		store,
		{
			itemId: parent.id,
			kind: stallAlertKind,
			key: `${parent.id}:${stallAlertKind}:${cause}`,
			reason: `${reason} · Retro ${itemId.slice(0, 6)}`,
			identity: `${itemId}:${reason}`,
			host,
			localOnly: true,
			persist: () => store.writeMeta({ [stallAlertWake]: randomUUID() })
		},
		now
	);
}

function stallCause(kind: TrackerStallEvent['kind'], reason: string): string {
	if (kind === 'idle' || /idle at (?:the|its) composer/i.test(reason))
		return digest('idle composer');
	return digest(
		reason
			.toLowerCase()
			.replace(/\brun #\d+\b/g, 'run')
			.replace(/\s+/g, ' ')
	);
}

function digest(value: string) {
	return createHash('sha256').update(value).digest('hex').slice(0, 24);
}
