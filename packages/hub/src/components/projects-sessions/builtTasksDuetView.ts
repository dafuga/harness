import { deliveryReviewKind } from '../../../../../src/utils/projects-sessions/trackerDeliveryReview';
import { trackerPrivateName } from '../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import type { HomeBoardCard } from '$reports/lib/projects-sessions/hub-home/homeBoard.types';
import type {
	HomeAgent,
	HomeOpenAsk,
	HomePastDue,
	HomeRun
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type {
	DuetTaskItem,
	DuetTaskState
} from '../../built/components/tasks-duet/duetTasks.types';
import { formatTaskModelMeta } from '../../built/components/tasks-duet/taskModelMeta';
import * as board from './builtTasksDuetBoard';
import type {
	BuiltTasksDuetInput,
	DuetBoardCardInput,
	DuetReplyPair,
	EnrichmentLookups,
	ModelEntry,
	TaskModelSourceCard
} from './builtTasksDuetView.types';

export type { DuetBoardCardInput, DuetReplyPair, TaskModelSourceCard };
const MAX_RESOLVED_BOARD_CARDS = 50;

const states: DuetTaskState[] = ['needs-input', 'ready', 'working', 'waiting', 'scheduled', 'done'];

function addAgentModels(map: Map<string, ModelEntry>, agents?: HomeAgent[] | null): void {
	for (const agent of agents ?? []) {
		if (!agent.model) continue;
		const status = agent.state === 'working' || agent.sessions > 0 ? 'running' : 'planned';
		if (agent.itemId) map.set(agent.itemId, { model: agent.model, status });
		for (const t of agent.tasks ?? [])
			if (t.itemId) map.set(t.itemId, { model: agent.model, status: 'running' });
	}
}

function resolveModelLabel(
	lookup: Map<string, ModelEntry>,
	id: string,
	fallback: 'running' | 'planned'
): string | undefined {
	const hit = lookup.get(id);
	return hit
		? formatTaskModelMeta(hit.model, hit.status === 'running' ? 'running' : fallback)
		: undefined;
}

function askToDuetTask(ask: HomeOpenAsk, now: number, lookups: EnrichmentLookups): DuetTaskItem {
	const ago = board.shortTime(ask.since, now);
	const kind = deliveryReviewKind(ask.question);
	const review = ask.attachments?.some(({ kind: file }) =>
		kind === 'design' ? file === 'design' : kind === 'plan' && file === 'doc'
	);
	return {
		id: ask.itemId,
		project: ask.agentName,
		title: ask.title,
		summary: ask.question,
		scope: 'work',
		section: 'important',
		state: 'needs-input',
		stateLabel: 'Needs input',
		modelLabel: formatTaskModelMeta(lookups.models.get(ask.itemId)?.model, 'needs you'),
		nextStep: ask.question,
		timeLabel: ago,
		updatedLabel: ago ? `Asked ${ago} ago` : 'Needs your input',
		canDone: !review && ask.options.length === 0,
		actionLabel: review ? 'Review' : undefined,
		options: ask.options.map((opt, idx) => ({
			id: `${ask.itemId}-opt-${idx + 1}`,
			label: opt.label,
			explanation: opt.effect,
			recommended: Boolean(opt.recommended)
		})),
		steps: lookups.steps.get(ask.itemId),
		messages: lookups.messages.get(ask.itemId)
	};
}

function pastDueState(item: HomePastDue): {
	state: DuetTaskState;
	label: string;
	canDone: boolean;
} {
	if (item.state === 'running') return { state: 'working', label: 'Working', canDone: false };
	if (item.state === 'blocked') return { state: 'waiting', label: 'Blocked', canDone: false };
	if (item.state === 'queued') return { state: 'waiting', label: 'To do', canDone: false };
	if (board.isUserOwned(item.agent))
		return { state: 'ready', label: 'Ready for you', canDone: true };
	return { state: 'waiting', label: 'Waiting', canDone: false };
}

function pastDueToDuetTask(
	item: HomePastDue,
	now: number,
	lookups: EnrichmentLookups
): DuetTaskItem {
	const mapped = pastDueState(item);
	const ago = board.shortTime(item.at, now);
	const fallback = item.state === 'running' ? 'running' : 'planned';
	return {
		id: item.id,
		project: item.agent ?? undefined,
		paused: item.paused,
		title: item.title,
		summary: item.reason ?? 'Active task on your computer.',
		scope: 'work',
		section: 'important',
		state: mapped.state,
		stateLabel: mapped.label,
		modelLabel: resolveModelLabel(lookups.models, item.id, fallback),
		nextStep: item.reason ?? (item.agent ? `Owner: ${item.agent}` : 'In progress'),
		timeLabel: ago,
		updatedLabel: ago ? `Updated ${ago} ago` : 'Active',
		canDone: mapped.canDone,
		steps: lookups.steps.get(item.id),
		messages: lookups.messages.get(item.id)
	};
}

function scheduledToDuetTask(run: HomeRun, now: number, lookups: EnrichmentLookups): DuetTaskItem {
	const when = board.shortTime(run.at, now);
	return {
		id: run.id,
		paused: run.paused,
		title: run.title,
		summary: run.recurring ? 'Recurring scheduled task.' : 'Scheduled task.',
		scope: 'work',
		section: 'scheduled',
		state: 'scheduled',
		stateLabel: run.paused ? 'Paused' : 'Scheduled',
		modelLabel: resolveModelLabel(lookups.models, run.id, 'planned'),
		nextStep: run.recurring ? 'Recurring' : 'Upcoming',
		timeLabel: when,
		updatedLabel: when ? `In ${when}` : 'Scheduled',
		canDone: false
	};
}

function appendBoardCards(
	cards: ReadonlyArray<HomeBoardCard>,
	now: number,
	lookups: EnrichmentLookups,
	push: (item: DuetTaskItem) => void
): void {
	let resolvedCount = 0;
	for (const card of cards) {
		if (card.column === 'done' || card.row.status === 'done') {
			if (resolvedCount++ >= MAX_RESOLVED_BOARD_CARDS) continue;
		}
		const fallback = card.row.state === 'running' ? 'running' : 'planned';
		const id = card.row.itemId;
		push(
			board.boardCardToDuetTask(card, now, {
				modelLabel: resolveModelLabel(lookups.models, id, fallback),
				steps: lookups.steps.get(id),
				messages: lookups.messages.get(id)
			})
		);
	}
}

function modelStatus(state?: string | null) {
	return state === 'running' || state === 'in_progress' ? 'running' : 'planned';
}

function enrichment(input: BuiltTasksDuetInput, cards: HomeBoardCard[]) {
	const models = new Map<string, ModelEntry>();
	const agents = input.agents?.filter((agent) => !trackerPrivateName(agent.id));
	const plans = input.plans?.filter((plan) => !trackerPrivateName(plan.project));
	const extras = input.boardCards?.filter((card) => !board.isHomeBoardCard(card)) ?? [];
	for (const card of [...extras, ...cards]) {
		const { itemId, model, state } = board.isHomeBoardCard(card) ? card.row : card;
		if (itemId && model) models.set(itemId, { model, status: modelStatus(state) });
	}
	addAgentModels(models, agents);
	return {
		models,
		steps: board.buildStepsLookup(plans),
		messages: board.buildMessagesLookup(agents, cards, input.now)
	};
}

function isPublicRun(run: HomeRun) {
	return !trackerPrivateName(run.agent);
}

// Personal rows come from the authorized workspace, never from private Tracker projects.
export function builtTasksDuetView(input: BuiltTasksDuetInput): DuetTaskItem[] {
	const cards = board
		.extractBoardCards(input.liveOverview, input.boardCards)
		.filter((card) => !trackerPrivateName(card.project) && !trackerPrivateName(card.row.owner));
	const lookups = enrichment(input, cards);
	const seen = new Map<string, DuetTaskItem | null>();
	const push = (item: DuetTaskItem) => {
		const prior = seen.get(item.id);
		if (prior === undefined) seen.set(item.id, item);
		else if (prior?.scope !== item.scope) seen.set(item.id, null);
	};
	const asks = input.openAsks.filter(
		(ask) => !trackerPrivateName(ask.agentId) && !trackerPrivateName(ask.agentName)
	);
	for (const ask of asks) push(askToDuetTask(ask, input.now, lookups));
	const pairs = input.replyPairs?.filter(
		({ area, task }) => (area === 'work' || area === 'personal') && area === task.area
	);
	for (const pair of pairs ?? []) push(board.replyPairToDuetTask(pair));
	for (const active of input.pastDue.filter(isPublicRun))
		push(pastDueToDuetTask(active, input.now, lookups));
	appendBoardCards(cards, input.now, lookups, push);
	for (const run of (input.schedule ?? []).filter(isPublicRun))
		push(scheduledToDuetTask(run, input.now, lookups));
	const scope = input.scope ?? 'both';
	return [...seen.values()]
		.filter((t): t is DuetTaskItem => !!t && (scope === 'both' || scope === t.scope))
		.sort((a, b) => states.indexOf(a.state) - states.indexOf(b.state));
}
