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

export interface TaskModelSourceCard {
	itemId?: string | null;
	model?: string | null;
	state?: string | null;
}

const STATE_ORDER: Record<DuetTaskState, number> = {
	'needs-input': 0,
	ready: 1,
	working: 2,
	waiting: 3,
	scheduled: 4,
	done: 5
};

function shortTime(iso: string, now: number): string {
	const ms = Date.parse(iso);
	if (!Number.isFinite(ms)) return '';
	const mins = Math.max(0, Math.round(Math.abs(now - ms) / 60_000));
	if (mins < 60) return `${mins}m`;
	const hrs = Math.round(mins / 60);
	if (hrs < 24) return `${hrs}h`;
	return `${Math.round(hrs / 24)}d`;
}

type ModelEntry = { model: string; status: 'running' | 'planned' };

function addBoardCardModels(
	map: Map<string, ModelEntry>,
	boardCards?: TaskModelSourceCard[] | null
): void {
	for (const card of boardCards ?? []) {
		if (!card.itemId || !card.model) continue;
		const status = card.state === 'running' || card.state === 'in_progress' ? 'running' : 'planned';
		map.set(card.itemId, { model: card.model, status });
	}
}

function addAgentModels(map: Map<string, ModelEntry>, agents?: HomeAgent[] | null): void {
	for (const agent of agents ?? []) {
		if (!agent.model) continue;
		const status = agent.state === 'working' || agent.sessions > 0 ? 'running' : 'planned';
		if (agent.itemId) map.set(agent.itemId, { model: agent.model, status });
		for (const task of agent.tasks ?? []) {
			if (task.itemId) map.set(task.itemId, { model: agent.model, status: 'running' });
		}
	}
}

function buildModelLookup(
	agents?: HomeAgent[] | null,
	boardCards?: TaskModelSourceCard[] | null
): Map<string, ModelEntry> {
	const map = new Map<string, ModelEntry>();
	addBoardCardModels(map, boardCards);
	addAgentModels(map, agents);
	return map;
}

function resolveModelLabel(
	lookup: Map<string, { model: string; status: 'running' | 'planned' }>,
	id: string,
	fallbackStatus: 'running' | 'planned'
): string | undefined {
	const hit = lookup.get(id);
	if (!hit) return undefined;
	return formatTaskModelMeta(hit.model, hit.status === 'running' ? 'running' : fallbackStatus);
}

function askToDuetTask(
	ask: HomeOpenAsk,
	now: number,
	models: Map<string, { model: string; status: 'running' | 'planned' }>
): DuetTaskItem {
	const ago = shortTime(ask.since, now);
	const hasOptions = ask.options.length > 0;
	return {
		id: ask.itemId,
		title: ask.title,
		summary: ask.question,
		scope: 'work',
		section: 'important',
		state: 'needs-input',
		stateLabel: 'Needs input',
		modelLabel: resolveModelLabel(models, ask.itemId, 'planned'),
		nextStep: ask.question,
		timeLabel: ago,
		updatedLabel: ago ? `Asked ${ago} ago` : 'Needs your input',
		canDone: !hasOptions,
		options: ask.options.map((opt, idx) => ({
			id: `${ask.itemId}-opt-${idx + 1}`,
			label: opt.label,
			explanation: opt.effect,
			recommended: Boolean(opt.recommended)
		}))
	};
}

function isUserOwned(agent: string | null): boolean {
	if (!agent) return true;
	return agent.trim().toLowerCase() === 'daniel';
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
	models: Map<string, { model: string; status: 'running' | 'planned' }>
): DuetTaskItem {
	const mapped = pastDueState(item);
	const ago = shortTime(item.at, now);
	return {
		id: item.id,
		title: item.title,
		summary: item.reason ?? 'Active task on your computer.',
		scope: 'work',
		section: 'important',
		state: mapped.state,
		stateLabel: mapped.label,
		modelLabel: resolveModelLabel(models, item.id, item.state === 'running' ? 'running' : 'planned'),
		nextStep: item.reason ?? (item.agent ? `Owner: ${item.agent}` : 'In progress'),
		timeLabel: ago,
		updatedLabel: ago ? `Updated ${ago} ago` : 'Active',
		canDone: mapped.canDone
	};
}

function scheduledToDuetTask(
	run: HomeRun,
	now: number,
	models: Map<string, { model: string; status: 'running' | 'planned' }>
): DuetTaskItem {
	const when = shortTime(run.at, now);
	return {
		id: run.id,
		title: run.title,
		summary: run.recurring ? 'Recurring scheduled task.' : 'Scheduled task.',
		scope: 'work',
		section: 'scheduled',
		state: 'scheduled',
		stateLabel: run.paused ? 'Paused' : 'Scheduled',
		modelLabel: resolveModelLabel(models, run.id, 'planned'),
		nextStep: run.recurring ? 'Recurring' : 'Upcoming',
		timeLabel: when,
		updatedLabel: when ? `In ${when}` : 'Scheduled',
		canDone: false
	};
}

/** Map live Hub HomeView task sources into ordered DuetTaskItem records. */
export function builtTasksDuetView(input: {
	openAsks: HomeOpenAsk[];
	pastDue: HomePastDue[];
	schedule: HomeRun[] | null;
	now: number;
	agents?: HomeAgent[] | null;
	boardCards?: TaskModelSourceCard[] | null;
}): DuetTaskItem[] {
	const models = buildModelLookup(input.agents, input.boardCards);
	const seen = new Set<string>();
	const items: DuetTaskItem[] = [];
	const push = (item: DuetTaskItem) => {
		if (seen.has(item.id)) return;
		seen.add(item.id);
		items.push(item);
	};
	for (const ask of input.openAsks) push(askToDuetTask(ask, input.now, models));
	for (const active of input.pastDue) push(pastDueToDuetTask(active, input.now, models));
	for (const run of input.schedule ?? []) push(scheduledToDuetTask(run, input.now, models));
	return items.sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state]);
}
