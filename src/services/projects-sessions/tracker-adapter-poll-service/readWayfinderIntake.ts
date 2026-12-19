// @harness-uid u_wlip653voz
import type { TrackerAdapterSource } from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import type {
	TrackerAdapterAction,
	TrackerAdapterIntakeContext,
	TrackerAdapterReadQuery
} from '../TrackerAdapterPollService.types';
import { applyTrackerIntakeEvent } from './applyTrackerIntakeEvents';
import { planTrackerIntake } from './commitTrackerIntake';
import { isWayfinderFrontier, planWayfinderTicket } from './planWayfinderTicket';
import type {
	TrackerWayfinderMap,
	TrackerWayfinderPlan,
	TrackerWayfinderTicket
} from './readWayfinderIntake.types';
import { readTrackerIssues } from './readTrackerIntake';
import { assertTrackerPollActive } from './trackerAdapterPollError';
import { resolveWayfinderChartingParent } from './wayfinderChartingLink';
import { clearWayfinderAsk, wayfinderRecord } from './wayfinderRecord';
import {
	collectChainTickets,
	commitWayfinderPickUp,
	countActiveMapRuns,
	defaultWayfinderMapConcurrency,
	hasOpenSiblingInChain,
	isFutureStartDate,
	readWayfinderItemState
} from './wayfinderState';

type LinkRow = NonNullable<ReturnType<TrackerAdapterIntakeContext['repository']['link']>>;

export function trackerIssueReader(source: TrackerAdapterSource) {
	return source.type === 'wayfinder' ? readWayfinderIntake : readTrackerIssues;
}

/**
 * Read every open map's frontier afresh, so a ticket unblocked by a close is picked up on the
 * next poll. Existing links are reconciled first so completed runs free per-map capacity slots.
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
	const now = (context.dependencies.now ?? Date.now)();
	const actions: TrackerAdapterAction[] = [];
	const seen = new Set<number>();
	let events = 0;
	for (const map of maps) {
		const step = pollMap(context, source, map, { dryRun, now, seen });
		events += step.events;
		actions.push(...step.actions);
	}
	return { actions, events };
}

function pollMap(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	map: TrackerWayfinderMap,
	input: { dryRun: boolean; now: number; seen: Set<number> }
) {
	const { dryRun, now, seen } = input;
	const parentId = resolveWayfinderChartingParent(context, source, map, dryRun);
	const { linked, events } = reconcileLinked(context, source, map, dryRun);
	const budget = {
		active: countActiveMapRuns(context, source, map, now),
		cap: source.max_concurrent ?? defaultWayfinderMapConcurrency
	};
	const actions: TrackerAdapterAction[] = [];
	for (const ticket of map.tickets) {
		if (!isUnseenFrontier(source, ticket, seen, linked)) continue;
		seen.add(ticket.id);
		actions.push(pickUp(context, source, { map, ticket, dryRun, now, seen, budget, parentId }));
	}
	return { actions, events };
}

function reconcileLinked(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	map: TrackerWayfinderMap,
	dryRun: boolean
) {
	const linked = new Set<number>();
	let events = 0;
	for (const ticket of map.tickets) {
		const link = inRepository(source, ticket)
			? context.repository.link(source.id, String(ticket.id))
			: undefined;
		if (!link) continue;
		linked.add(ticket.id);
		if (!dryRun) events += followTicket(context, source, { map, link, ticket });
	}
	return { linked, events };
}

function isUnseenFrontier(
	source: TrackerAdapterSource,
	ticket: TrackerWayfinderTicket,
	seen: Set<number>,
	linked: Set<number>
): boolean {
	return (
		!seen.has(ticket.id) &&
		!linked.has(ticket.id) &&
		inRepository(source, ticket) &&
		isWayfinderFrontier(ticket)
	);
}

function inRepository(source: TrackerAdapterSource, ticket: TrackerWayfinderTicket): boolean {
	const prefix = `https://github.com/${source.target}/issues/`;
	return ticket.html_url.toLowerCase() === `${prefix}${ticket.number}`;
}

function pickUp(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	input: {
		map: TrackerWayfinderMap;
		ticket: TrackerWayfinderTicket;
		dryRun: boolean;
		now: number;
		seen: Set<number>;
		budget: { active: number; cap: number };
		parentId?: string;
	}
): TrackerAdapterAction {
	const { map, ticket, dryRun, now, seen, budget, parentId } = input;
	const plan = planWayfinderTicket(source, map, ticket);
	const tickets =
		plan.route === 'launch' && plan.chain
			? collectChainTickets(context, source, { map, first: ticket, chain: plan.chain })
			: [ticket];
	for (const member of tickets) seen.add(member.id);
	const record = wayfinderRecord(context, source, { map, ticket, tickets, plan, parentId });
	const planned = planTrackerIntake(context, source, record);
	const held = holdAction(context, source, { planned, plan, now, budget });
	if (held) return held;
	const action = routedAction(planned, plan);
	const consumesSlot = plan.route === 'launch' && source.auto_launch === 'frontier';
	if (consumesSlot) budget.active++;
	if (dryRun || action.action === 'held') return action;
	return commitWayfinderPickUp(context, source, {
		record,
		planned,
		action,
		tickets,
		plan,
		now,
		consumesSlot
	});
}

function holdAction(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	input: {
		planned: TrackerAdapterAction;
		plan: TrackerWayfinderPlan;
		now: number;
		budget: { active: number; cap: number };
	}
): TrackerAdapterAction | undefined {
	const { planned, plan, now, budget } = input;
	if (planned.action === 'link' && planned.item_id) {
		const existing = readWayfinderItemState(context, planned.item_id);
		if (isFutureStartDate(existing?.start, now))
			return { ...planned, action: 'held', reason: 'tracker item start date is in the future' };
	}
	const action = routedAction(planned, plan);
	if (action.action === 'held') return action;
	if (plan.route === 'launch' && source.auto_launch === 'frontier' && budget.active >= budget.cap)
		return {
			...action,
			action: 'held',
			reason: `map concurrency cap reached (${budget.active}/${budget.cap})`
		};
	return undefined;
}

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
	source: TrackerAdapterSource,
	input: { map: TrackerWayfinderMap; link: LinkRow; ticket: TrackerWayfinderTicket }
): number {
	const { map, link, ticket } = input;
	if (!link.owned) return 0;
	if (ticket.state === 'closed') clearWayfinderAsk(context, link.item_id);
	if (ticket.state === link.remote_state) return 0;
	const at = ticketEventTime(ticket);
	const verb = ticket.state === 'closed' ? 'closed' : 'reopened';
	const keepOpen =
		ticket.state === 'closed' &&
		hasOpenSiblingInChain(context, source, {
			map,
			itemId: link.item_id,
			closingTicketId: ticket.id
		});
	const applied = applyTrackerIntakeEvent(context.repository, context.store, link, {
		id: `${verb}:${at}`,
		time: Math.max(Date.parse(at), link.events_after),
		...(keepOpen ? {} : { state: ticket.state }),
		note: `Wayfinder ticket ${verb}: ${ticket.html_url}`
	});
	if (applied && keepOpen) context.repository.saveState(link, ticket.state);
	return applied ? 1 : 0;
}

function ticketEventTime(ticket: TrackerWayfinderTicket): string {
	return ticket.state === 'closed' ? (ticket.closed_at ?? ticket.updated_at) : ticket.updated_at;
}
