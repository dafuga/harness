// @harness-uid u_wlip653voz
import type { TrackerAdapterSource } from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import type {
	TrackerAdapterAction,
	TrackerAdapterIntakeContext,
	TrackerAdapterReadQuery
} from '../TrackerAdapterPollService.types';
import { applyTrackerIntakeEvent } from './applyTrackerIntakeEvents';
import { commitTrackerIntake, planTrackerIntake } from './commitTrackerIntake';
import { isWayfinderFrontier, planWayfinderTicket } from './planWayfinderTicket';
import type {
	TrackerWayfinderMap,
	TrackerWayfinderPlan,
	TrackerWayfinderTicket
} from './readWayfinderIntake.types';
import { readTrackerIssues } from './readTrackerIntake';
import { assertTrackerPollActive } from './trackerAdapterPollError';
import { clearWayfinderAsk, raiseWayfinderAsk, wayfinderRecord } from './wayfinderRecord';

export function trackerIssueReader(source: TrackerAdapterSource) {
	return source.type === 'wayfinder' ? readWayfinderIntake : readTrackerIssues;
}

/**
 * Read every open map's frontier afresh, so a ticket unblocked by a close is picked up on the
 * next poll. A linked ticket is never created twice, and closing it closes its item.
 */
export async function readWayfinderIntake(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	query: TrackerAdapterReadQuery,
	dryRun: boolean
) {
	const { provider } = context.dependencies;
	if (!provider.readFrontier) throw new TypeError('Tracker adapter cannot read Wayfinder maps');
	const maps = await provider.readFrontier(source, query.signal);
	assertTrackerPollActive(query.signal);
	const actions: TrackerAdapterAction[] = [];
	const seen = new Set<number>();
	let events = 0;
	for (const map of maps)
		for (const ticket of map.tickets) {
			if (seen.has(ticket.id) || !inRepository(source, ticket)) continue;
			seen.add(ticket.id);
			const link = context.repository.link(source.id, String(ticket.id));
			if (link) events += dryRun ? 0 : followTicket(context, link, ticket);
			else if (isWayfinderFrontier(ticket))
				actions.push(pickUp(context, source, { map, ticket, dryRun }));
		}
	return { actions, events };
}

function inRepository(source: TrackerAdapterSource, ticket: TrackerWayfinderTicket): boolean {
	const prefix = `https://github.com/${source.target}/issues/`;
	return ticket.html_url.toLowerCase() === `${prefix}${ticket.number}`;
}

function pickUp(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	input: { map: TrackerWayfinderMap; ticket: TrackerWayfinderTicket; dryRun: boolean }
): TrackerAdapterAction {
	const { map, ticket, dryRun } = input;
	const plan = planWayfinderTicket(map, ticket);
	const record = wayfinderRecord(context, source, { map, ticket, plan });
	const planned = planTrackerIntake(context, source, record);
	const action = routedAction(planned, plan);
	if (dryRun || action.action === 'held') return action;
	const link = commitTrackerIntake(context, source, record, planned);
	if (action.chief)
		raiseWayfinderAsk(context, link.item_id, { url: ticket.html_url, reason: plan.reason ?? '' });
	return { ...action, item_id: link.item_id };
}

/** Only a new item is routed; an item someone already made is simply linked. */
function routedAction(
	planned: TrackerAdapterAction,
	plan: TrackerWayfinderPlan
): TrackerAdapterAction {
	if (planned.action !== 'create' || plan.route === 'launch') return planned;
	return {
		...planned,
		reason: plan.reason,
		...(plan.route === 'held' ? { action: 'held' } : { chief: true })
	};
}

function followTicket(
	context: TrackerAdapterIntakeContext,
	link: NonNullable<ReturnType<TrackerAdapterIntakeContext['repository']['link']>>,
	ticket: TrackerWayfinderTicket
): number {
	if (!link.owned) return 0;
	if (ticket.state === 'closed') clearWayfinderAsk(context, link.item_id);
	if (ticket.state === link.remote_state) return 0;
	const at =
		ticket.state === 'closed' ? (ticket.closed_at ?? ticket.updated_at) : ticket.updated_at;
	const verb = ticket.state === 'closed' ? 'closed' : 'reopened';
	const applied = applyTrackerIntakeEvent(context.repository, context.store, link, {
		id: `${verb}:${at}`,
		time: Math.max(Date.parse(at), link.events_after),
		state: ticket.state,
		note: `Wayfinder ticket ${verb}: ${ticket.html_url}`
	});
	return applied ? 1 : 0;
}
