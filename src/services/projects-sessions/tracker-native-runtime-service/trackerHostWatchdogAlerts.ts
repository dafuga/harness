// @harness-uid u_bl6xl2h4a3
import {
	describeTrackerScheduleHold,
	trackerScheduleHold
} from '../../../utils/projects-sessions/trackerScheduleHold';
import { attemptKey } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerRunReceipt } from '../../agents-providers/TrackerDispatcherService.types';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { WatchdogStartupService } from '../WatchdogStartupService';
import type { WatchdogScan } from '../WatchdogPaneService.types';
import type { TrackerHandoffTarget } from './trackerWatchdogContext.types';
import { trackerContextLimits } from './trackerHandoffTarget';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { readCachedWatchdogAlert, writeWatchdogAlerts } from './watchdogAlertsCache';
import { watchdogAlertJournalFields } from './trackerStallEvents';

export const urgentQueueAlertKind = 'urgent-launch-queue-stuck';

/** Drop alerts of one kind that are no longer active; returns the alerts as they were. */
export function retainLaunchAlerts(
	store: TrackerPersistenceService,
	kind: string,
	active: Set<string>
) {
	const previous = readWatchdogAlerts(store);
	const retained = Object.entries(previous).filter(
		([key, alert]) => alert.kind !== kind || active.has(key)
	);
	if (retained.length !== Object.keys(previous).length)
		writeWatchdogAlerts(store, Object.fromEntries(retained));
	return previous;
}

export function recordStartupAlerts(
	store: TrackerPersistenceService,
	snapshot: WatchdogScan,
	startup: WatchdogStartupService
): void {
	const previousAlerts = Object.values(readWatchdogAlerts(store))
		.filter(({ kind }) => kind === 'startup')
		.map(({ item_id, reason, identity }) => ({ id: item_id, reason, identity }));
	const plan = startup.plan({ ...snapshot, previousAlerts });
	for (const action of plan.actions) {
		if (action.action !== 'alert' || !action.writeAlert) continue;
		const { id: itemId, reason, pane: session, identity } = action;
		recordWatchdogAlert(
			store,
			{ itemId, kind: 'startup', reason, session, identity },
			snapshot.now
		);
	}
	for (const cleared of plan.clearAlerts) clearStartupAlert(store, cleared);
}

function clearStartupAlert(
	store: TrackerPersistenceService,
	{ id, clearQuestion }: { id: string; clearQuestion: boolean }
): void {
	const alerts = readWatchdogAlerts(store);
	delete alerts[`${id}:startup`];
	const persist = () => writeWatchdogAlerts(store, alerts);
	if (clearQuestion)
		store.appendLocal({ itemId: id, fields: { needs_daniel: 0, question: null } }, persist);
	else persist();
}

/**
 * Record one alert on the Chief of Staff channel (`needs-attention` and the CoS tick), with a note
 * on the item. It never asks Daniel. An alert that must stop relaunches blocks the item instead.
 */
export function recordWatchdogAlert(
	store: TrackerPersistenceService,
	input: {
		itemId: string;
		kind: string;
		reason: string;
		identity: string;
		session?: string | null;
		key?: string;
		host?: string;
		localOnly?: boolean;
		persist?: () => void;
	},
	at: number,
	hold?: string
): void {
	const { itemId, kind, reason, identity, session, localOnly } = input;
	const key = input.key ?? `${itemId}:${kind}`;
	const current = readCachedWatchdogAlert(store, key);
	if (current?.identity === identity && current?.reason === reason) return;
	const alert = {
		id: `${store.node}:${key}:${at}`,
		item_id: itemId,
		kind,
		host: input.host ?? store.node,
		session,
		reason,
		identity,
		at
	};
	const fields = {
		'note+': `watchdog ${kind}: ${reason}`,
		...watchdogAlertJournalFields(kind, reason, identity, session),
		...(hold && { status: 'blocked', blocked_reason: hold })
	};
	const persist = () => {
		writeWatchdogAlerts(store, { ...readWatchdogAlerts(store), [key]: alert });
		input.persist?.();
	};
	if (localOnly) persist();
	else store.appendLocal({ itemId, fields }, persist);
}

export function contextAlert(
	store: TrackerPersistenceService,
	target: TrackerHandoffTarget,
	now: number,
	detail: string
) {
	const { pane, id, contextLimit } = target;
	const { soft } = trackerContextLimits(contextLimit);
	const reason = `Session ${pane.name} reached the ${soft.toLocaleString('en-US')} active context token limit. ${detail}`;
	recordWatchdogAlert(
		store,
		{ itemId: id, session: pane.name, kind: 'context', reason, identity: pane.key },
		now
	);
}

/** Time Chief of Staff has to acknowledge a live-overdue alert before one escalation. */
export const overdueRecheckMs = 30 * 60_000;

/** One overdue notice per run: repeats coalesce onto the first deadline, and a pause stays silent. */
export function recordOverdueAlert(
	store: TrackerPersistenceService,
	run: TrackerRunReceipt,
	{ reason, at }: { reason: string; at: number }
) {
	const identity = attemptKey(run);
	const known = Object.values(readWatchdogAlerts(store)).some(
		(a) => a.kind === 'overdue' && a.identity === identity
	);
	if (known || scheduleHeld(store, run.item_id, at)) return;
	const stop = `tracker stop ${run.item_id.slice(0, 6)}`;
	const deadline = new Date(at + overdueRecheckMs).toISOString();
	const message = `Run #${run.id} ${reason}. Owner: Chief of Staff. Recheck deadline: ${deadline}. No retry is queued. Check the session, or end it with \`${stop}\`. Record a checkpoint (pending PRs, queue/approval dependency, next check) for a planned wait, or record a disposition (disposition: productive, disposition: expected wait, disposition: stop and recover) if the run is unexplained.`;
	recordWatchdogAlert(
		store,
		{ itemId: run.item_id, kind: 'overdue', reason: message, identity, session: run.tmux },
		at
	);
}

function scheduleHeld(store: TrackerPersistenceService, itemId: string, at: number): boolean {
	const row = store.database.prepare('SELECT * FROM items WHERE id = ?').get(itemId) as
		| (Parameters<typeof trackerScheduleHold>[0] & { clocks?: string | null })
		| undefined;
	return Boolean(row && trackerScheduleHold({ ...row, clocks: row.clocks ?? '{}' }, at));
}

export function blockMissingItem(
	store: TrackerPersistenceService,
	{ item, candidate, reason }: { item: TrackerItem; candidate?: TrackerItem; reason: string }
) {
	if (candidate?.auto !== item.auto || candidate?.updated_at !== item.updated_at) return;
	const pause = item.schedule_hold;
	const scheduledHold = Boolean(pause && reason === describeTrackerScheduleHold(pause));
	const clearedLaunch = { auto: null, launch_target: null, launch_source: null, launch_pick: null };
	store.commitLocal(() => {
		const recoverable =
			item.status === 'in_progress' ||
			(item.status === 'open' && item.launch_source === 'recovery');
		if (!recoverable) return { result: false };
		const runs = new TrackerRunReadRepository(store.database, store.node);
		if (runs.list({ itemId: item.id }).some(({ state }) => state !== 'finished'))
			return { result: false };
		return {
			result: true,
			operation: {
				itemId: item.id,
				fields: {
					status: scheduledHold ? 'open' : 'blocked',
					blocked_reason: scheduledHold ? null : reason,
					...(scheduledHold && clearedLaunch),
					'note+': `Tracker recovery held: ${reason}`
				}
			}
		};
	});
}

/** Count only consecutive observations of the same blocker. A stale poll cannot keep a wait alive. */
export function observeTrackerWait(
	store: TrackerPersistenceService,
	wait: {
		id: string;
		stage: 'claim' | 'landing queue';
		identity: string;
		holders?: string[];
		reason: string;
	},
	now: number
) {
	const { id, stage, identity, holders, reason } = wait;
	const key = 'coordination-wait:' + stage + ':' + id;
	const raw = store.getMeta(key);
	if (!holders) {
		if (raw !== null) store.writeMeta({ [key]: '{}' });
		return;
	}
	const prior = JSON.parse(raw ?? '{}');
	const current =
		prior.identity === identity && prior.reason === reason && now - prior.last < 120000
			? prior
			: { identity, reason, since: now };
	current.last = now;
	if (!current.sent && now - current.since > 600000) {
		const alertReason = `${id} ${stage} wait over 10 minutes: ${reason}`;
		const alertIdentity = `${identity}:${current.since}`;
		for (const itemId of new Set([id, ...holders])) {
			const keyForItem = `${itemId}:wait:${id}:${stage}`;
			recordWatchdogAlert(
				store,
				{
					itemId,
					kind: 'cos-message',
					key: keyForItem,
					identity: alertIdentity,
					reason: alertReason
				},
				now
			);
		}
		current.sent = true;
	}
	store.writeMeta({ [key]: JSON.stringify(current) });
}
