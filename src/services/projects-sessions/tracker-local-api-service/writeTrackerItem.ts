// @harness-uid u_g7kdpz7bel
import { cancelQueuedDispatchRuns } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchLaunchControl';
import { trackerAskAge } from '../../../repositories/projects-sessions/tracker-item-read-repository/serializeTrackerItem';
import type { TrackerItemRow } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerItemValue } from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import { trackerAskOptions } from '../../../utils/projects-sessions/trackerAskOptions';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import { trackerStructuredAsk } from '../../../utils/projects-sessions/trackerStructuredAsk';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import type { TrackerLocalApiDependencies } from '../TrackerLocalApiService.types';
import type { TrackerItemFields } from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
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
	const route = itemRoute(request.method, { id, verb }, ports);
	if (!route) return undefined;
	const input = await readItemBody(request);
	request.signal.throwIfAborted();
	const actor = readActor(request.headers);
	if (route.action === 'answer' && input.reviewed_ask !== undefined)
		return writeReviewedAnswer(ports, id, { actor, input });
	const reviewed = id && writeChiefReview(ports, id, { verb, actor, body: input });
	if (reviewed) return reviewed;
	if (route.release) return trackerResponse(404, { error: 'review queue unavailable' });
	return applyItemWrite(ports, route, { actor, input });
}

/** A Home tap checks the published ask and commits its answer in the same Tracker transaction. */
function writeReviewedAnswer(
	{ store, items, options }: TrackerLocalApiDependencies,
	id: string,
	{ actor, input }: TrackerItemWrite
): Response {
	const context = itemMutationContext(store, items, options);
	const itemId = store.commitLocal(() => {
		const item = items.resolve(id);
		const option = reviewedOption(item, input.reviewed_ask);
		const plan = planTrackerItemMutation(
			{ action: 'answer', item, body: { ...input, option } },
			context
		);
		return { result: item.id, operation: { ...plan, actor } };
	});
	return trackerResponse(200, items.getStored(itemId));
}

function reviewedOption(item: TrackerItemRow, reviewed: TrackerItemValue) {
	const { question, label, effect, since } = reviewedAsk(item, reviewed);
	const rawQuestion = item.question ?? '';
	const options = trackerAskOptions(item.options);
	const matches = options.flatMap((option, index) =>
		sanitizeTrackerText(option.label).slice(0, 80) === label &&
		sanitizeTrackerText(option.effect).slice(0, 400) === effect
			? [index]
			: []
	);
	if (matches.length !== 1) throw staleReviewedAsk();
	const index = matches[0];
	const original = options[index];
	// A projected string can hide differences. In that case require the same publication.
	const exact = rawQuestion === question && original.label === label && original.effect === effect;
	if ((item.confirm || !exact) && trackerAskAge(item, 0).asked_at !== since)
		throw staleReviewedAsk();
	return index + 1;
}

function reviewedAsk(item: TrackerItemRow, reviewed: TrackerItemValue) {
	if (!reviewed || typeof reviewed !== 'object' || Array.isArray(reviewed))
		throw staleReviewedAsk();
	const ask = reviewed as Readonly<Record<string, TrackerItemValue>>;
	if (
		!trackerStructuredAsk(item) ||
		sanitizeTrackerText(item.question ?? '').slice(0, 2000) !== ask.question ||
		(item.confirm ?? null) !== ask.confirm
	)
		throw staleReviewedAsk();
	return ask;
}

function staleReviewedAsk() {
	return trackerItemError('the published ask changed or closed', 409);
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
	const context = itemMutationContext(store, items, ports.options, verb === 'launch');
	const body = trackerMutationBody(input, action, actor, Boolean(context.planLaunch));
	const plan = action
		? planTrackerItemMutation(itemMutation(action, id, body, items), context)
		: planTrackerManualLaunch(verb as never, items.resolve(id), body, context);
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
		store.appendLocal({ itemId: plan.itemId, fields: plan.fields, actor }, persist);
	recordCosFlag(store, { itemId: plan.itemId, action, question: body.question }, context.now);
	return itemWriteResponse(items, plan, action === 'add' ? 201 : 200, cosOnly);
}

function itemWriteResponse(
	items: TrackerLocalApiDependencies['items'],
	plan: { itemId: string; fields: TrackerItemFields | null },
	status: number,
	cosOnly: boolean
): Response {
	const stored = items.getStored(plan.itemId);
	const response = trackerResponse(status, {
		...stored,
		...(cosOnly && { review_status: 'awaiting Chief of Staff review' })
	});
	const title = plan.fields?.title;
	if (typeof title === 'string' && title !== stored.title)
		response.headers.set('x-tracker-title-shortened', 'true');
	return response;
}
