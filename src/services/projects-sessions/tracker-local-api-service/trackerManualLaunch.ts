// @harness-uid u_g7kdpz7bel
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { trackerReminderTitle } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerItemSnapshot } from '../../../utils/projects-sessions/planTrackerItemMutation.types';
import type {
	TrackerItemFields,
	TrackerItemInput
} from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import { normalizeTrackerItemFields } from '../../../utils/projects-sessions/normalizeTrackerItemFields';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import type { TrackerItemMutationContext } from '../../../utils/projects-sessions/planTrackerItemMutation.types';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import type { TrackerLocalApiDependencies } from '../TrackerLocalApiService.types';
import { trackerLaunchOverlap } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import {
	formatPendingGates,
	pendingBlockedGates
} from '../tracker-native-runtime-service/trackerDependencyWaits';

export function isTrackerManualLaunch(verb: string | undefined): boolean {
	return verb === 'launch' || verb === 'schedule-on' || isTrackerLaunchCancellation(verb);
}

export function isTrackerLaunchCancellation(verb: string | undefined): boolean {
	return verb === 'unlaunch' || verb === 'unlaunch-never';
}

/** Reuse the current item's request, but refuse overlapping work or unmet gates. */
export function guardTrackerLaunchOverlap(
	{ store, options }: TrackerLocalApiDependencies,
	item: TrackerItemSnapshot,
	force: boolean
) {
	if (!force && item.status === 'blocked') {
		const pending = pendingBlockedGates(store.database, item.blocked_gates);
		if (pending.length > 0)
			throw trackerItemError(
				`remaining gates not done: ${formatPendingGates(pending)}. Check gates first or use --force to override.`,
				409
			);
	}
	const reason = trackerLaunchOverlap(store, item.id, { now: (options.now ?? store.now)() });
	if (reason && !force) throw trackerItemError(`${reason}. Use --force to override.`, 409);
	return Boolean(reason);
}

export function planTrackerManualLaunch(
	verb: string,
	item: TrackerItemSnapshot,
	body: TrackerItemInput,
	context: TrackerItemMutationContext
) {
	if (verb !== 'launch') {
		const off = isTrackerLaunchCancellation(verb);
		const never = verb === 'unlaunch-never';
		return {
			itemId: item.id,
			fields: {
				...(off && { auto: null, launch_target: null, launch_source: null, launch_pick: null }),
				schedule_off: off ? 1 : 0,
				...(never || !off ? { schedule_never: never ? '1' : '0' } : {}),
				schedule_hold_reason: off ? 'Automatic launch paused by operator' : null,
				schedule_status: null,
				'note+': scheduleChangeNote(verb)
			}
		};
	}
	return planTrackerExplicitLaunch(item, body, context);
}

function scheduleChangeNote(verb: string): string {
	if (verb === 'unlaunch-never') return 'automatic launch disabled until explicitly re-enabled';
	if (verb === 'unlaunch') return 'auto-launch turned off for 24 hours';
	return 'automatic due launch allowed';
}

function planTrackerExplicitLaunch(
	item: TrackerItemSnapshot,
	body: TrackerItemInput,
	context: TrackerItemMutationContext
): { itemId: string; fields: TrackerItemFields | null } {
	guardManualLaunch(item);
	const { project, repo, computer, model, sensitive, context_limit } = body;
	const reset = item.status === 'blocked' || item.status === 'done';
	const plan = planTrackerItemMutation(
		{
			action: 'update',
			item,
			body: { project, repo, computer, model, sensitive, context_limit, auto: true }
		},
		context
	);
	if (plan.fields.auto === item.auto) {
		const limit = plan.fields.context_limit;
		const previous = item.context_limit == null ? null : Number(item.context_limit);
		const fields = limit === undefined || limit === previous ? null : { context_limit: limit };
		return { itemId: item.id, fields };
	}
	const modelLabel = model ? ` (model ${model})` : '';
	plan.fields['note+'] = `auto-launch requested on ${plan.fields.launch_target}${modelLabel}`;
	if (reset)
		Object.assign(
			plan.fields,
			normalizeTrackerItemFields(
				{
					status: 'open',
					needs_daniel: 0,
					blocked_on: null,
					blocked_owner: null,
					blocked_recheck_at: null,
					blocked_gates: null,
					blocked_parked: 0
				},
				context
			)
		);
	return plan;
}

function guardManualLaunch(item: TrackerItemSnapshot) {
	if (item.kind === 'reminder' || trackerReminderTitle(item.title ?? ''))
		throw trackerItemError('reminders cannot launch', 409);
	if (item.status === 'ignored') throw trackerItemError('item is ignored', 409);
	if (
		item.status === 'blocked' &&
		isTrackerAwaitingAnswer({ ...item, review_status: item.chief_review })
	)
		throw trackerItemError(
			`waiting on Daniel (flagged). Review with tracker show ${item.id}.`,
			409
		);
}
