// @harness-uid u_g7kdpz7bel
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { trackerReminderTitle } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerItemSnapshot } from '../../../utils/projects-sessions/planTrackerItemMutation.types';
import type { TrackerItemInput } from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import { normalizeTrackerItemFields } from '../../../utils/projects-sessions/normalizeTrackerItemFields';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import type { TrackerItemMutationContext } from '../../../utils/projects-sessions/planTrackerItemMutation.types';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import type { TrackerLocalApiDependencies } from '../TrackerLocalApiService.types';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';

export function isTrackerManualLaunch(verb: string | undefined): boolean {
	return verb === 'launch' || verb === 'schedule-on' || isTrackerLaunchCancellation(verb);
}

export function isTrackerLaunchCancellation(verb: string | undefined): boolean {
	return verb === 'unlaunch' || verb === 'unlaunch-never';
}

/** Reuse the current item's request, but refuse overlapping work on a related item. */
export function guardTrackerLaunchOverlap(
	{ store, items, options }: TrackerLocalApiDependencies,
	item: TrackerItemSnapshot,
	input: TrackerItemInput
) {
	if (input.force === true) return;
	const { id, parent } = items.getStored(item.id);
	const runs = options.runs ?? new TrackerRunReadRepository(store.database, store.node);
	for (const match of launchRelations(store.database, id, parent)) {
		const history = runs.list({ itemId: match.id });
		const active = history.find(({ state, ended_at }) => state !== 'finished' && ended_at == null);
		if (match.id === id && (!active || (match.auto && item.status !== 'done'))) continue;
		const evidence = launchOverlapEvidence(match, history, active);
		if (evidence)
			throw trackerItemError(
				`Item ${match.id} already has ${evidence}. Use --force to override.`,
				409
			);
	}
}

function launchRelations(
	database: TrackerLocalApiDependencies['store']['database'],
	id: string,
	parent?: string
) {
	return database
		.prepare(
			`SELECT id, auto, status FROM items WHERE deleted = 0 AND
			(id = ? OR (parent != '' AND substr(?, 1, length(parent)) = parent)
			OR substr(id, 1, length(?)) = ?)`
		)
		.all(id, id, parent ?? null, parent ?? null) as {
		id: string;
		auto: string | null;
		status: string | null;
	}[];
}

function launchOverlapEvidence(
	match: ReturnType<typeof launchRelations>[number],
	history: ReturnType<TrackerRunReadRepository['list']>,
	active: ReturnType<TrackerRunReadRepository['list']>[number] | undefined
) {
	if (active) return `run #${active.id} (${active.state}) on ${active.node}`;
	const pending =
		match.auto &&
		match.status !== 'done' &&
		match.status !== 'ignored' &&
		!history.some(({ auto_token }) => auto_token === match.auto);
	return pending ? 'a pending launch' : undefined;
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
) {
	guardManualLaunch(item);
	const { project, repo, computer, model, sensitive } = body;
	const reset = item.status === 'blocked' || item.status === 'done';
	const plan = planTrackerItemMutation(
		{
			action: 'update',
			item,
			body: { project, repo, computer, model, sensitive, auto: true }
		},
		context
	);
	if (plan.fields.auto === item.auto) return { itemId: item.id, fields: null };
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
