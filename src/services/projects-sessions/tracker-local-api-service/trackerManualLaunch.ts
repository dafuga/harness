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
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { trackerLaunchOverlap } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';

export function isTrackerManualLaunch(verb: string | undefined): boolean {
	return verb === 'launch' || verb === 'schedule-on' || isTrackerLaunchCancellation(verb);
}

export function isTrackerLaunchCancellation(verb: string | undefined): boolean {
	return verb === 'unlaunch' || verb === 'unlaunch-never';
}

/** Reuse the current item's request, but refuse overlapping work on a related item. */
export function guardTrackerLaunchOverlap(
	{ store, options }: TrackerLocalApiDependencies,
	item: TrackerItemSnapshot,
	force: boolean
) {
	const reason = trackerLaunchOverlap(store, item.id, { now: (options.now ?? store.now)() });
	if (reason && !force) throw trackerItemError(`${reason}. Use --force to override.`, 409);
	return Boolean(reason) || (force && hasRunForToken(store, item));
}

function hasRunForToken(store: TrackerLocalApiDependencies['store'], item: TrackerItemSnapshot) {
	if (!item.auto) return false;
	return new TrackerRunReadRepository(store.database, store.node)
		.list({ itemId: item.id })
		.some((run) => run.auto_token === item.auto);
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
	if (verb === 'unlaunch') return 'automatic launch paused until explicitly re-enabled';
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
					needs_daniel: 0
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

export function actionableSchedule(
	job: ReturnType<TrackerLocalApiDependencies['items']['getStored']>,
	resume: boolean
) {
	const held = [
		job.sensitive,
		job.needs_daniel,
		job.confirm,
		job.auto,
		job.review_status === 'pending'
	];
	return (
		job.status === 'open' &&
		Boolean(job.every) &&
		job.kind !== 'reminder' &&
		!held.some(Boolean) &&
		job.schedule_off === resume &&
		(!resume || job.schedule_hold?.reason === 'Never auto-launch')
	);
}

export const scheduleActions = new Set([
	'POST/job-pause',
	'POST/job-resume',
	'POST/job-run',
	'POST/reminder-edit',
	'POST/reminder-cancel'
]);

export function jobActionFields(verb: string, now: number) {
	const resume = verb === 'job-resume';
	const pause = {
		schedule_off: resume ? 0 : 1,
		schedule_never: resume ? '0' : '1',
		schedule_hold_reason: null
	};
	return verb === 'job-run' ? { due: new Date(now).toISOString() } : pause;
}

/** Only a dedicated reminder may be changed via Home. Preserve owner, launch policy and recurrence. */
export function reminderChange(
	items: TrackerLocalApiDependencies['items'],
	id: string,
	verb: string,
	body: TrackerItemInput
): TrackerItemInput {
	const item = items.getStored(id);
	const { sensitive, needs_daniel, confirm, auto, review_status } = item;
	const held = [sensitive, needs_daniel, confirm, auto, review_status === 'pending'];
	if (
		item.id !== id ||
		item.kind !== 'reminder' ||
		item.status !== 'open' ||
		held.some(Boolean) ||
		!item.updated_at ||
		item.updated_at !== body.expected_updated_at
	)
		throw trackerItemError('Reminder changed', 409);
	if (verb === 'reminder-cancel') return { reason: 'Cancelled in Hub' };
	const { title, remind_at } = body;
	if (!validReminderFields(title, remind_at)) throw trackerItemError('Missing reminder details');
	return { title, remind_at };
}

function validReminderFields(title: unknown, at: unknown) {
	return (
		typeof title === 'string' &&
		title.trim().length > 0 &&
		typeof at === 'string' &&
		Number.isFinite(Date.parse(at))
	);
}
