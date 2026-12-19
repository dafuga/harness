// @harness-uid u_bl6xl2h4a3
import { createHash, randomUUID } from 'node:crypto';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerSequencedOperation } from '../../../repositories/projects-sessions/TrackerOperationRepository.types';
import { hubMessageLine } from '../../../utils/projects-sessions/hubSessionMessages';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { isTrackerBlockedOnDaniel } from '../../../utils/projects-sessions/isTrackerBlockedOnDaniel';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { dependencyWaitHandlesReport } from './trackerDependencyWaits';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readTrackerStall, stallAlertKind, stallAlertWake } from './trackerStallEvents';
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
	if (item.status === 'done') return false;
	if (event.kind === 'failed') return true;
	return !expectedWait(item, event);
}

function expectedWait(item: TrackerItem, event: TrackerStallEvent) {
	// The hold was captured when the run finished; a later Chief of Staff answer
	// clears the public review state before this event is read.
	if (event.awaitingAnswer) return true;
	const text = event.reason.trim();
	const generic =
		['', 'awaiting answer'].includes(text) ||
		/^(?:run blocked|run ended blocked without a reason)$/i.test(text);
	const pendingFeedback =
		event.kind === 'blocked' &&
		generic &&
		Boolean(item.chief_answered) &&
		item.status === 'blocked';
	if (awaitingWait(item, event, generic) || pendingFeedback) return true;
	return isTrackerBlockedOnDaniel(event.reason) || namedExternalWait(event.reason);
}

function awaitingWait(item: TrackerItem, { kind, reason }: TrackerStallEvent, generic: boolean) {
	if (!isTrackerAwaitingAnswer(item)) return false;
	const directQuestion =
		reason === item.question || /unanswered question|without a reason$/i.test(reason);
	return directQuestion || generic || kind === 'idle' || kind === 'overdue';
}

function namedExternalWait(reason: string) {
	if (/^(?:please )?(?:choose|approve|confirm|decide|select)\b/i.test(reason)) return true;
	const wait = /^(?:waiting (?:on|for)|awaiting|pending|blocked on)\s+(.+)/i.exec(
		reason.trim()
	)?.[1];
	if (!wait) return false;
	return (
		/\bapproval(?:\s+(?:from|by)\s+|[.!]?\s*$)/i.test(wait) ||
		/^(?:@[\w.-]+|[A-Z][\w.-]*(?: [A-Z][\w.-]*){0,3})(?:['’]s| (?:to |for |(?:approval|review|response|reply|sign-off)\b)|[.!?](?:\s|$)|$)/.test(
			wait
		)
	);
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
