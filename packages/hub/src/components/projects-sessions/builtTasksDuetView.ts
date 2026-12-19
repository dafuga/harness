import type { HomeBoardCard } from '$reports/lib/projects-sessions/hub-home/homeBoard.types';
import type { HomeLiveOverview } from '$reports/lib/projects-sessions/hub-home/homeLive.types';
import type {
	HomeAgent,
	HomeOpenAsk,
	HomePastDue,
	HomePlan,
	HomeRun
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type {
	DuetTaskItem,
	DuetTaskState
} from '../../built/components/tasks-duet/duetTasks.types';
import { formatTaskModelMeta } from '../../built/components/tasks-duet/taskModelMeta';
import {
	boardCardToDuetTask,
	buildMessagesLookup,
	buildStepsLookup,
	extractBoardCards,
	isHomeBoardCard,
	isUserOwned,
	replyPairToDuetTask,
	shortTime
} from './builtTasksDuetBoard';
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

const STATE_ORDER: Record<DuetTaskState, number> = {
	'needs-input': 0,
	ready: 1,
	working: 2,
	waiting: 3,
	scheduled: 4,
	done: 5
};

function addBoardCardModels(
	map: Map<string, ModelEntry>,
	boardCards?: ReadonlyArray<DuetBoardCardInput> | null
): void {
	for (const card of boardCards ?? []) {
		const id = isHomeBoardCard(card) ? card.row.itemId : card.itemId;
		const model = isHomeBoardCard(card) ? card.row.model : card.model;
		const state = isHomeBoardCard(card) ? card.row.state : card.state;
		if (!id || !model) continue;
		const status = state === 'running' || state === 'in_progress' ? 'running' : 'planned';
		map.set(id, { model, status });
	}
}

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
	const ago = shortTime(ask.since, now);
	return {
		id: ask.itemId,
		project: ask.agentName,
		title: ask.title,
		summary: ask.question,
		scope: 'work',
		section: 'important',
		state: 'needs-input',
		stateLabel: 'Needs input',
		modelLabel: resolveModelLabel(lookups.models, ask.itemId, 'planned'),
		nextStep: ask.question,
		timeLabel: ago,
		updatedLabel: ago ? `Asked ${ago} ago` : 'Needs your input',
		canDone: ask.options.length === 0,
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
	if (isUserOwned(item.agent)) return { state: 'ready', label: 'Ready for you', canDone: true };
	return { state: 'waiting', label: 'Waiting', canDone: false };
}

function pastDueToDuetTask(
	item: HomePastDue,
	now: number,
	lookups: EnrichmentLookups
): DuetTaskItem {
	const mapped = pastDueState(item);
	const ago = shortTime(item.at, now);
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
	const when = shortTime(run.at, now);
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
			boardCardToDuetTask(card, now, {
				modelLabel: resolveModelLabel(lookups.models, id, fallback),
				steps: lookups.steps.get(id),
				messages: lookups.messages.get(id)
			})
		);
	}
}

/** Map live Hub HomeView task sources into ordered DuetTaskItem records. */
export function builtTasksDuetView(input: BuiltTasksDuetInput): DuetTaskItem[] {
	const cards = extractBoardCards(input.liveOverview, input.boardCards);
	const models = new Map<string, ModelEntry>();
	addBoardCardModels(models, input.boardCards);
	addBoardCardModels(models, cards);
	addAgentModels(models, input.agents);
	const lookups: EnrichmentLookups = {
		models,
		steps: buildStepsLookup(input.plans),
		messages: buildMessagesLookup(input.agents, cards, input.now)
	};
	const seen = new Set<string>();
	const items: DuetTaskItem[] = [];
	const push = (item: DuetTaskItem) => {
		if (seen.has(item.id)) return;
		seen.add(item.id);
		items.push(item);
	};
	for (const ask of input.openAsks) push(askToDuetTask(ask, input.now, lookups));
	for (const pair of input.replyPairs ?? []) push(replyPairToDuetTask(pair));
	for (const active of input.pastDue) push(pastDueToDuetTask(active, input.now, lookups));
	appendBoardCards(cards, input.now, lookups, push);
	for (const run of input.schedule ?? []) push(scheduledToDuetTask(run, input.now, lookups));
	return items.sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state]);
}
