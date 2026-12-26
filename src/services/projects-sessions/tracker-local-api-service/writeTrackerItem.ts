// @harness-uid u_g7kdpz7bel
import { productionFields } from '../tracker-native-runtime-service/trackerProductionHandoff';
import { guardTrackerStartAction, handStartFields } from './trackerItemStart';
import { cancelQueuedDispatchRuns } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchLaunchControl';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import type { TrackerLocalApiDependencies } from '../TrackerLocalApiService.types';
import type { TrackerItemFields } from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import { notifyBlockedWaitersOnDone } from './notifyBlockedWaitersOnDone';
import { trackerBlockDependencyWarning } from './trackerBlockDependency';
import { recordCosFlag } from './recordCosFlag';
import { writeChiefReview } from './trackerChiefReview';
import { readActor } from './trackerLocalActor';
import {
	itemAction,
	itemMutation,
	itemMutationContext,
	readItemBody,
	recordTrackerSessionItem,
	trackerMutationBody
} from './trackerLocalItemMutation';
import { trackerResponse } from './trackerLocalResponse';
import {
	actionableSchedule,
	reminderChange,
	scheduleActions,
	jobActionFields,
	guardTrackerLaunchOverlap,
	isTrackerLaunchCancellation,
	isTrackerManualLaunch,
	planTrackerManualLaunch
} from './trackerManualLaunch';
import type { TrackerItemRoute, TrackerItemWrite } from './writeTrackerItem.types';

/** Handles the core item changes: reviewed answers first, then ordinary transitions. */
export async function writeTrackerItem(
	request: Request,
	[, id, verb]: string[],
	ports: TrackerLocalApiDependencies
): Promise<Response | undefined> {
	if (scheduleActions.has(request.method + '/' + verb))
		return writeSchedule(request, id, verb, ports);
	const route = itemRoute(request.method, { id, verb }, ports);
	if (!route) return undefined;
	const input = await readItemBody(request);
	request.signal.throwIfAborted();
	const actor = readActor(request.headers);
	const reviewed = id && writeChiefReview(ports, id, { verb, actor, body: input });
	if (reviewed) return reviewed;
	if (route.release) return trackerResponse(404, { error: 'review queue unavailable' });
	if (
		(route.action === 'done' || route.action === 'reopen') &&
		input.expected_updated_at !== undefined &&
		ports.items.getStored(id).updated_at !== input.expected_updated_at
	)
		return trackerResponse(409, { error: 'task-changed' });
	return applyItemWrite(ports, route, { actor, input });
}

function itemRoute(
	method: string,
	{ id, verb }: { id: string; verb: string | undefined },
	{ options }: TrackerLocalApiDependencies
): TrackerItemRoute | undefined {
	const action = itemAction(method, id, verb);
	const posted = method === 'POST' && Boolean(id);
	const manual = Boolean(options.manualLaunch) && posted && isTrackerManualLaunch(verb);
	const release = posted && verb === 'release';
	return action || manual || release ? { id, verb, action, manual, release } : undefined;
}

function applyItemWrite(
	ports: TrackerLocalApiDependencies,
	route: TrackerItemRoute,
	{ actor, input }: TrackerItemWrite
): Response {
	const { store, items } = ports;
	const { id, verb, action } = route;
	if (action === 'add') return createItem(ports, { actor, input });
	const context = itemMutationContext(store, items, ports.options, verb === 'launch');
	const body = trackerMutationBody(input, action, actor, Boolean(context.planLaunch));
	const item = items.resolve(id);
	const plan = action
		? planTrackerItemMutation({ action, item, body }, context)
		: manualPlan(ports, item, verb, body, context);
	guardTrackerStartAction(ports, action, { itemId: plan.itemId, body });
	const persist = () => {
		if (action === 'start') recordTrackerSessionItem(store.database, plan.itemId, body.session_run);
		if (route.manual && isTrackerLaunchCancellation(verb))
			cancelQueuedDispatchRuns(store, plan.itemId, context.now);
	};
	// A flag addressed to Chief of Staff changes no item fields: its channel carries the text.
	const cosOnly =
		store.chiefReview &&
		action === 'flag' &&
		typeof body.question === 'string' &&
		!plan.fields?.needs_daniel;
	if (!cosOnly && plan.fields)
		store.appendLocal(
			{
				itemId: plan.itemId,
				fields: {
					...plan.fields,
					...productionFields(item, plan.fields, action ?? verb, actor),
					...handStartFields(store, action, { itemId: plan.itemId, body })
				},
				actor
			},
			persist
		);
	const dependencyWarning = recordBlockFollowUp(store, { action, plan, body, actor });
	recordCosFlag(store, { itemId: plan.itemId, action, question: body.question }, context.now);
	if (action === 'done') {
		const doneItem = items.getStored(plan.itemId);
		notifyBlockedWaitersOnDone(
			store,
			{ itemId: plan.itemId, action, title: doneItem.title },
			context.now
		);
	}
	return itemWriteResponse(items, plan, 200, { cosOnly, dependencyWarning });
}

function recordBlockFollowUp(
	store: TrackerLocalApiDependencies['store'],
	write: {
		action: TrackerItemRoute['action'];
		plan: { itemId: string; fields: TrackerItemFields | null };
		body: Record<string, unknown>;
		actor: string | null;
	}
): string | undefined {
	if (write.action !== 'block') return undefined;
	const adjacentNote = typeof write.body.note === 'string' ? write.body.note.trim() : '';
	if (adjacentNote)
		store.appendLocal({
			itemId: write.plan.itemId,
			fields: { 'note+': adjacentNote },
			actor: write.actor
		});
	return trackerBlockDependencyWarning(store, write.plan.fields?.blocked_reason);
}

function createItem(
	{ store, items, options }: TrackerLocalApiDependencies,
	{ actor, input }: TrackerItemWrite
): Response {
	const plan = store.commitLocal(() => {
		const context = itemMutationContext(store, items, options);
		const body = trackerMutationBody(input, 'add', actor, Boolean(context.planLaunch));
		const next = planTrackerItemMutation(itemMutation('add', '', body, items), context);
		return { result: next, operation: { itemId: next.itemId, fields: next.fields, actor } };
	});
	return itemWriteResponse(items, plan, 201, { cosOnly: false });
}

function manualPlan(
	ports: TrackerLocalApiDependencies,
	item: ReturnType<TrackerLocalApiDependencies['items']['resolve']>,
	verb: TrackerItemRoute['verb'],
	body: Parameters<typeof planTrackerManualLaunch>[2],
	context: Parameters<typeof planTrackerManualLaunch>[3]
) {
	if (verb !== 'launch') return planTrackerManualLaunch(verb as never, item, body, context);
	const force = body.force === true;
	const replace = guardTrackerLaunchOverlap(ports, item, force);
	return planTrackerManualLaunch(
		verb,
		replace ? { ...item, auto: null } : item,
		body,
		force ? { ...context, launchNonce: `force-${context.launchNonce}` } : context
	);
}

function itemWriteResponse(
	items: TrackerLocalApiDependencies['items'],
	plan: { itemId: string; fields: TrackerItemFields | null },
	status: number,
	notices: { cosOnly: boolean; dependencyWarning?: string }
): Response {
	const stored = items.getStored(plan.itemId);
	const response = trackerResponse(status, {
		...stored,
		...(notices.cosOnly && { review_status: 'awaiting Chief of Staff review' }),
		...(notices.dependencyWarning && { dependency_warning: notices.dependencyWarning })
	});
	const title = plan.fields?.title;
	if (typeof title === 'string' && title !== stored.title)
		response.headers.set('x-tracker-title-shortened', 'true');
	if (notices.dependencyWarning)
		response.headers.set(
			'x-tracker-dependency-warning',
			notices.dependencyWarning.replace(/[\r\n]+/g, ' ')
		);
	return response;
}

async function writeSchedule(
	request: Request,
	id: string,
	verb: string,
	ports: TrackerLocalApiDependencies
) {
	const input = await readItemBody(request);
	request.signal.throwIfAborted();
	const { store, items, options } = ports;
	if (verb.startsWith('reminder-')) {
		const action = verb === 'reminder-edit' ? 'update' : 'ignore';
		const route: TrackerItemRoute = { id, verb, action, manual: false, release: false };
		return applyItemWrite(ports, route, {
			actor: readActor(request.headers),
			input: reminderChange(items, id, verb, input)
		});
	}
	const job = items.getStored(id);
	const resume = verb === 'job-resume';
	if (
		job.id !== id ||
		!job.updated_at ||
		job.updated_at !== input.expected_updated_at ||
		!actionableSchedule(job, resume)
	)
		return trackerResponse(409, { error: 'job-changed' });
	const now = (options.now ?? store.now)();
	const fields = jobActionFields(verb, now);
	store.appendLocal({
		itemId: id,
		actor: readActor(request.headers),
		fields: { ...fields, 'note+': 'Hub schedule ' + verb.slice(4) }
	});
	return trackerResponse(200, { id, updated_at: items.getStored(id).updated_at });
}
