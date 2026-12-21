// @harness-uid u_bl6xl2h4a3
import { describeTrackerScheduleHold } from '../../../utils/projects-sessions/trackerScheduleHold';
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
import { clearStartupAlert, recordWatchdogAlert } from './trackerWatchdogAlertWrite';

export { recordWatchdogAlert, retainLaunchAlerts } from './trackerWatchdogAlertWrite';

export const urgentQueueAlertKind = 'urgent-launch-queue-stuck';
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
		recordWatchdogAlert(
			store,
			{
				itemId: action.id,
				kind: 'startup',
				reason: action.reason,
				session: action.pane,
				identity: action.identity
			},
			snapshot.now
		);
	}
	for (const cleared of plan.clearAlerts) clearStartupAlert(store, cleared);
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

export function recordOverdueAlert(
	store: TrackerPersistenceService,
	run: TrackerRunReceipt,
	{ reason, at }: { reason: string; at: number }
) {
	const stop = `tracker stop ${run.item_id.slice(0, 6)}`;
	recordWatchdogAlert(
		store,
		{
			itemId: run.item_id,
			kind: 'overdue',
			reason: `Run #${run.id} ${reason}. Owner: Chief of Staff. Recheck deadline: ${new Date(at + overdueRecheckMs).toISOString()}. No retry is queued. Check the session, or end it with \`${stop}\`.`,
			identity: attemptKey(run),
			session: run.tmux
		},
		at
	);
}

export function blockMissingItem(
	store: TrackerPersistenceService,
	{ item, candidate, reason }: { item: TrackerItem; candidate?: TrackerItem; reason: string }
) {
	if (candidate?.auto !== item.auto || candidate?.updated_at !== item.updated_at) return;
	const pause = item.schedule_hold;
	const scheduledHold = Boolean(pause && reason === describeTrackerScheduleHold(pause));
	store.commitLocal(() => {
		if (
			item.status !== 'in_progress' &&
			!(item.status === 'open' && item.launch_source === 'recovery')
		)
			return { result: false };
		const history = new TrackerRunReadRepository(store.database, store.node).list({
			itemId: item.id
		});
		if (history.some(({ state }) => state !== 'finished')) return { result: false };
		return {
			result: true,
			operation: {
				itemId: item.id,
				fields: {
					status: scheduledHold ? 'open' : 'blocked',
					blocked_reason: scheduledHold ? null : reason,
					...(scheduledHold && {
						auto: null,
						launch_target: null,
						launch_source: null,
						launch_pick: null
					}),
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
		for (const itemId of new Set([id, ...holders])) {
			recordWatchdogAlert(
				store,
				{
					itemId,
					kind: 'cos-message',
					key: itemId + ':wait:' + id + ':' + stage,
					identity: identity + ':' + current.since,
					reason: `${id} ${stage} wait over 10 minutes: ${reason}`
				},
				now
			);
		}
		current.sent = true;
	}
	store.writeMeta({ [key]: JSON.stringify(current) });
}
