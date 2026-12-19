// @harness-uid u_bl6xl2h4a3
import type { TrackerDispatchRepository } from '../../../repositories/projects-sessions/TrackerDispatchRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { trackerStoredSchedulingHold } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import { dispatchRunRows } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchRunRows';
import type { TrackerDispatchSchedulerOptions } from '../TrackerDispatchSchedulerService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerResourceHoldPrefix } from '../../../utils/projects-sessions/trackerHostResourceHold';
import { trackerTimeZone } from '../../../utils/projects-sessions/normalizeTrackerDue';
import { trackerHostCapacityHold } from './trackerHostAdmission';
import type {
	TrackerDispatchEvent,
	TrackerDispatchItem,
	TrackerDispatchSnapshot,
	TrackerDispatchPolicy,
	TrackerDispatchResult,
	TrackerDuePolicy,
	TrackerLaunchIntent,
	TrackerRunReceipt
} from '../../agents-providers/TrackerDispatcherService';
import {
	declinedHostLaunch,
	manualMapFallback
} from '../../agents-providers/tracker-dispatcher-service/runGiveUp';
import {
	automaticRequestHold,
	canonicalNode,
	continuesStartedRun,
	isDueNow
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { retryStart } from '../../agents-providers/tracker-dispatcher-service/providerRedirect';

export function automaticQueueHold(
	item: TrackerDispatchItem | null,
	{
		policy,
		intent,
		now,
		queued,
		runs = [],
		due
	}: {
		policy?: TrackerDispatchPolicy;
		intent: TrackerLaunchIntent;
		now: number;
		queued?: TrackerRunReceipt;
		runs?: readonly TrackerRunReceipt[];
		due?: TrackerDuePolicy;
	}
) {
	if (!item || item.launch?.token !== intent.token) return 'launch request changed or is missing';
	if (!policy) return null;
	const held =
		automaticRequestHold(item, policy, now, continuesStartedRun(intent.source, runs, policy)) ??
		pausedQueueHold(intent.source, due, Boolean(queued));
	if (held) return held;
	// Admit with the model, so a held provider never takes a fleet slot from another one.
	const retrying = queued && queuedRung(item, queued, { runs, policy });
	return policy.admit(item, intent, retrying ?? intendedRung(item, intent, policy));
}

export function automaticHostHold(
	store: TrackerPersistenceService,
	item: TrackerItem,
	run: TrackerRunReceipt,
	{
		now,
		automaticEnabled,
		paused
	}: { now: () => number; automaticEnabled?: () => boolean; paused?: () => boolean }
) {
	if (run.launch_source === 'manual' && run.attempt <= 1) return false;
	const at = now();
	if (trackerStoredSchedulingHold(item, at)) return true;
	if (manualMapFallback(run)) return false;
	if (hostAutomaticDisabled(automaticEnabled, paused)) return true;
	if (!item.due || isDueNow(item.due, trackerTimeZone, at)) return false;
	if (run.launch_source !== 'recovery') return true;
	const runs = dispatchRunRows(store.database, store.node, item.id);
	return !continuesStartedRun(run.launch_source, runs, { node: store.node });
}

function pausedQueueHold(
	source: TrackerLaunchIntent['source'],
	due: TrackerDuePolicy | undefined,
	retry: boolean
) {
	if (!due?.paused || (source === 'manual' && !retry)) return null;
	return source === 'due' ? 'due scheduling is paused' : 'automatic launch is paused';
}

function hostAutomaticDisabled(automaticEnabled?: () => boolean, paused?: () => boolean) {
	return automaticEnabled?.() === false || paused?.() === true;
}

function intendedRung(
	item: TrackerDispatchItem,
	intent: TrackerLaunchIntent,
	policy: TrackerDispatchPolicy
) {
	const pick = intent.scheduledPick ?? policy.pickModel(item);
	return 'error' in pick ? null : pick.rung;
}

/** A queued retry is admitted for the model it will start, so an old provider's hold cannot trap it. */
function queuedRung(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	{ runs, policy }: { runs: readonly TrackerRunReceipt[]; policy: TrackerDispatchPolicy }
) {
	const { cli } = run;
	return cli === 'none' ? undefined : retryStart(item, { ...run, cli }, { runs, policy }).rung;
}

/** Only the current owner may move a portable request and only before a run exists. */
export function transferHeldTrackerLaunch(
	repository: TrackerDispatchRepository,
	options: TrackerDispatchSchedulerOptions,
	{
		item,
		intent,
		hold
	}: { item: TrackerDispatchItem | null; intent: TrackerLaunchIntent; hold: string }
) {
	const { policy, alternateAdapterHost } = options;
	if (!item || !policy || !isHostPlacementHold(hold)) return undefined;
	const local = canonicalNode(policy.node, policy);
	const alternate = alternateLaunchNode({ policy, alternateAdapterHost, local }, item, intent);
	if (!alternate || canonicalNode(alternate, policy) === local) return undefined;
	const reason = `Automatic launch moved from ${local} to ${alternate} (${hold})`;
	return repository.launches.moveUnclaimedLaunch(item.id, intent.token, alternate, reason)
		? reason
		: undefined;
}

function alternateLaunchNode(
	{
		policy,
		alternateAdapterHost,
		local
	}: {
		policy: TrackerDispatchPolicy;
		alternateAdapterHost: TrackerDispatchSchedulerOptions['alternateAdapterHost'];
		local: string;
	},
	item: TrackerDispatchItem,
	intent: TrackerLaunchIntent
) {
	if (!hasPortableSource(intent.source)) return undefined;
	if (item.adapterDueOwner) return alternateAdapterHost?.(item, item.launch ?? intent);
	return policy.chooseHost(item, { source: intent.source, requestedNode: local }).node;
}

function isHostPlacementHold(hold: string) {
	return hold === trackerHostCapacityHold || hold.startsWith(trackerResourceHoldPrefix);
}

function hasPortableSource(source: TrackerLaunchIntent['source']): source is 'due' | 'automatic' {
	return source === 'due' || source === 'automatic';
}

/** Route a host-declined portable launch to another eligible host when one is available. */
export function transferDeclinedRetry(
	repository: TrackerDispatchRepository,
	options: TrackerDispatchSchedulerOptions,
	{
		run,
		event,
		observed
	}: {
		run: TrackerRunReceipt;
		event: TrackerDispatchEvent;
		observed: Extract<TrackerDispatchResult, { status: 'recorded' }>;
	}
): boolean {
	const { policy, alternateAdapterHost } = options;
	if (event.type !== 'startup-failed' || !declinedHostLaunch(event.reason) || !policy) return false;
	const { item } = repository.readSnapshot(run.item_id);
	if (item?.launch?.token !== run.auto_token) return false;
	const local = canonicalNode(policy.node, policy);
	const alternate = alternateLaunchNode({ policy, alternateAdapterHost, local }, item, item.launch);
	if (!alternate || canonicalNode(alternate, policy) === local) return false;
	const reason = `Automatic launch moved from ${local} to ${alternate} (${event.reason})`;
	return repository.transferDeclinedLaunch({
		id: item.id,
		token: run.auto_token,
		target: alternate,
		reason,
		retry: observed.retry
	});
}

export interface QueueRefusalContext {
	waits: Map<string, { token: string; reason: string }>;
	repository: TrackerDispatchRepository;
	options: TrackerDispatchSchedulerOptions;
	id: string;
}

export function refuseQueueHold(
	context: QueueRefusalContext,
	snapshot: TrackerDispatchSnapshot,
	intent: TrackerLaunchIntent,
	hold: string
): boolean {
	const moved = transferHeldTrackerLaunch(context.repository, context.options, {
		item: snapshot.item,
		intent,
		hold
	});
	context.waits.set(context.id, { token: intent.token, reason: moved ?? hold });
	return true;
}

export function refuseStallRetroHold(
	context: QueueRefusalContext,
	snapshot: TrackerDispatchSnapshot,
	intent: TrackerLaunchIntent
): boolean {
	const reason = context.options.retroDispatchHold?.(snapshot);
	if (!reason) return false;
	context.waits.set(context.id, { token: intent.token, reason });
	return true;
}
