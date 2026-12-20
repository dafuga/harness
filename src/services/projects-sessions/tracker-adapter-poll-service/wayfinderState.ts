// @harness-uid u_wlip653voz
import type { TrackerAdapterSource } from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import { isDueNow } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { trackerTimeZone } from '../../../utils/projects-sessions/normalizeTrackerDue';
import { commitTrackerIntake } from './commitTrackerIntake';
import { planWayfinderTicket, wayfinderChain } from './planWayfinderTicket';
import type {
	TrackerAdapterAction,
	TrackerAdapterIntakeContext,
	TrackerAdapterIntakeRecord
} from '../TrackerAdapterPollService.types';
import { raiseWayfinderAsk } from './wayfinderRecord';
import type {
	TrackerWayfinderItemState,
	TrackerWayfinderMap,
	TrackerWayfinderPlan,
	TrackerWayfinderTicket
} from './readWayfinderIntake.types';

export const defaultWayfinderMapConcurrency = 4;

export function readWayfinderItemState(
	context: TrackerAdapterIntakeContext,
	itemId: string
): TrackerWayfinderItemState | undefined {
	return context.store.database
		.prepare(
			'SELECT id, status, deleted, start, due, auto, schedule_off, owner FROM items WHERE id = ?'
		)
		.get(itemId) as TrackerWayfinderItemState | undefined;
}

export function isFutureStartDate(start: string | null | undefined, now: number): boolean {
	return Boolean(start && !isDueNow(start, trackerTimeZone, now));
}

export function countActiveMapRuns(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	map: TrackerWayfinderMap,
	now: number
): number {
	const active = new Set<string>();
	for (const ticket of map.tickets) {
		const link = context.repository.link(source.id, String(ticket.id));
		const item = link && readWayfinderItemState(context, link.item_id);
		if (item && isActiveMapItem(item, now)) active.add(item.id);
	}
	return active.size;
}

function isActiveMapItem(item: TrackerWayfinderItemState, now: number): boolean {
	if (item.deleted || item.status === 'done' || item.status === 'ignored') return false;
	if (Number(item.schedule_off) === 1 || item.owner === 'Chief of Staff') return false;
	if (isFutureStartDate(item.start, now)) return false;
	return Boolean(item.due) || Boolean(item.auto) || item.status === 'in_progress';
}

export function collectChainTickets(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	input: { map: TrackerWayfinderMap; first: TrackerWayfinderTicket; chain: string }
): TrackerWayfinderTicket[] {
	const { map, first, chain } = input;
	const key = chain.toLowerCase();
	const rest = map.tickets
		.filter((ticket) => isChainSibling(context, source, { map, first, ticket, key }))
		.sort((a, b) => a.number - b.number);
	return [first, ...rest];
}

function isChainSibling(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	input: {
		map: TrackerWayfinderMap;
		first: TrackerWayfinderTicket;
		ticket: TrackerWayfinderTicket;
		key: string;
	}
): boolean {
	const { map, first, ticket, key } = input;
	if (ticket.id === first.id || ticket.state !== 'open' || ticket.assignees.length > 0)
		return false;
	if (context.repository.link(source.id, String(ticket.id))) return false;
	const plan = planWayfinderTicket(source, map, ticket);
	return plan.route === 'launch' && wayfinderChain(ticket)?.toLowerCase() === key;
}

export function linkChainTickets(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	itemId: string,
	tickets: TrackerWayfinderTicket[]
): void {
	for (const ticket of tickets)
		context.repository.saveLink({
			source_id: source.id,
			external_id: String(ticket.id),
			external_key: String(ticket.number),
			item_id: itemId,
			remote_state: ticket.state,
			events_after: source.enabled_at,
			owned: 1,
			sync_pending: 0
		});
}

export function hasOpenSiblingInChain(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	input: { map: TrackerWayfinderMap; itemId: string; closingTicketId: number }
): boolean {
	const { map, itemId, closingTicketId } = input;
	return map.tickets.some((ticket) => {
		if (ticket.id === closingTicketId || ticket.state === 'closed') return false;
		return context.repository.link(source.id, String(ticket.id))?.item_id === itemId;
	});
}

export function activateStartedItem(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	itemId: string,
	now: number
): boolean {
	const item = readWayfinderItemState(context, itemId);
	if (!item || !canActivateStart(item, now)) return false;
	const dueOwner = context.dependencies.dueOwner?.(source);
	context.store.appendLocal({
		itemId,
		actor: source.id,
		fields: {
			due: new Date(now).toISOString(),
			...(dueOwner && { computer: dueOwner, adapter_due_owner: dueOwner })
		}
	});
	return true;
}

function canActivateStart(item: TrackerWayfinderItemState, now: number): boolean {
	if (item.deleted || item.status !== 'open' || !item.start || isFutureStartDate(item.start, now))
		return false;
	return !item.due && Number(item.schedule_off) !== 1 && item.owner !== 'Chief of Staff';
}

export function commitWayfinderPickUp(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	input: {
		record: TrackerAdapterIntakeRecord;
		planned: TrackerAdapterAction;
		action: TrackerAdapterAction;
		tickets: TrackerWayfinderTicket[];
		plan: TrackerWayfinderPlan;
		now: number;
		consumesSlot: boolean;
	}
): TrackerAdapterAction {
	const { record, planned, action, tickets, plan, now, consumesSlot } = input;
	const link = commitTrackerIntake(context, source, record, planned);
	if (tickets.length > 1) linkChainTickets(context, source, link.item_id, tickets.slice(1));
	if (planned.action === 'link' && consumesSlot)
		activateStartedItem(context, source, link.item_id, now);
	if (action.chief)
		raiseWayfinderAsk(context, link.item_id, { url: record.url, reason: plan.reason ?? '' });
	return { ...action, item_id: link.item_id };
}

export function holdAction(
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

export function routedAction(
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
