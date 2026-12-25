import { projectAgentCards, summarizeAgentCards } from './AgentsFactory';
import { buildHomeQuotaChip } from './homeStatusChips';
import type {
	HomeAggregateOverview,
	HomeAggregateSources,
	HomePageTile,
	HomeSourceName,
	HomeStatusChip
} from './HomeFactory.types';

function agentActivityLabel(
	scope: HomeAggregateSources['scope'],
	runningAgentCount: number | null,
	runningCount: number | null
): string {
	if (scope === 'personal') {
		return runningAgentCount === null ? 'Status unavailable' : `${runningAgentCount} running`;
	}
	if (runningCount === null) return 'Runs unavailable';
	return runningCount === 1 ? '1 running task' : `${runningCount} running tasks`;
}

function collectUnavailable(values: {
	taskCount: number | null;
	reminderCount: number | null;
	agentCount: number | null;
	vaultPending: number | null;
}): HomeSourceName[] {
	const out: HomeSourceName[] = [];
	if (values.taskCount === null) out.push('tasks');
	if (values.reminderCount === null) out.push('reminders');
	if (values.agentCount === null) out.push('agents');
	if (values.vaultPending === null) out.push('vault');
	return out;
}

/** @pure The four Home number tiles from already-counted slices. */
export function homePageTiles(params: {
	scope: HomeAggregateSources['scope'];
	taskCount: number | null;
	reminderCount: number | null;
	agentCount: number | null;
	runningAgentCount: number | null;
	runningCount: number | null;
	vaultPending: number | null;
	needs: number;
	due: number;
}): HomePageTile[] {
	const { taskCount, reminderCount, agentCount, vaultPending, needs, due } = params;
	return [
		{
			id: 'tasks',
			label: 'Tasks',
			number: taskCount,
			status: taskCount === null ? 'Unavailable' : `${needs} need you`,
			target: 'tasks'
		},
		{
			id: 'reminders',
			label: 'Reminders',
			number: reminderCount,
			status: reminderCount === null ? 'Unavailable' : `${due} due now`,
			target: 'reminders'
		},
		{
			id: 'agents',
			label: 'Agents',
			number: agentCount,
			status:
				agentCount === null
					? 'Unavailable'
					: agentActivityLabel(params.scope, params.runningAgentCount, params.runningCount),
			target: 'agents'
		},
		{
			id: 'vault',
			label: 'Vault',
			number: vaultPending,
			status: vaultPending === null ? 'Unavailable' : 'waiting for approval',
			target: 'vault'
		}
	];
}

function resolveAggregateState(
	connection: HomeAggregateSources['connection'],
	unavailableCount: number,
	totalItems: number
): HomeAggregateOverview['state'] {
	if (connection === 'offline' || unavailableCount === 4) return 'offline';
	return totalItems === 0 ? 'empty' : 'ready';
}

function filterReminders(sources: HomeAggregateSources) {
	if (sources.reminders === null) return [];
	const accepts = (area: string) => sources.scope === 'both' || sources.scope === area;
	return sources.reminders
		.filter((entry) => accepts(entry.area) && Number.isFinite(Date.parse(entry.at)))
		.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

function filterReplies(sources: HomeAggregateSources) {
	if (sources.replies === null) return [];
	const accepts = (area: string) => sources.scope === 'both' || sources.scope === area;
	return sources.replies.filter((reply) => accepts(reply.area));
}

function buildSyncChip(offline: boolean, runningCount: number | null): HomeStatusChip {
	if (offline) {
		return { id: 'sync', label: 'Unavailable', tone: 'quiet', state: 'unavailable', count: 0 };
	}
	const syncing = Boolean(runningCount && runningCount > 0);
	return {
		id: 'sync',
		label: syncing ? 'Syncing' : 'Up to date',
		tone: 'quiet',
		state: syncing ? 'syncing' : 'up-to-date',
		count: runningCount ?? 0
	};
}

function buildStatusChips(
	offline: boolean,
	runningCount: number | null,
	quotaLeft: number | null | undefined
): HomeStatusChip[] {
	return [
		{
			id: 'connection',
			label: offline ? 'Offline' : 'Connected',
			tone: offline ? 'attention' : 'quiet',
			state: offline ? 'offline' : 'connected'
		},
		buildSyncChip(offline, runningCount),
		buildHomeQuotaChip(quotaLeft)
	];
}

function projectAgentsSlice(sources: HomeAggregateSources) {
	if (!sources.agents) {
		return { agents: [], cards: [], agentCount: null, runningAgentCount: null };
	}
	const accepts = (area: string) => sources.scope === 'both' || sources.scope === area;
	const agents = sources.agents.filter((agent) => accepts(agent.area));
	const cards = projectAgentCards(agents, sources.liveAgents, { now: sources.now });
	return {
		agents,
		cards,
		agentCount: cards.length,
		runningAgentCount: summarizeAgentCards(cards, sources.liveAgents).running
	};
}

/** @pure Aggregates pre-projected Tasks, Schedules, Agents, and Vault slices without side effects. */
export function aggregateHomeOverview(sources: HomeAggregateSources): HomeAggregateOverview {
	const asks = sources.scope !== 'personal' && sources.asks ? [...sources.asks] : [];
	const replies = filterReplies(sources);
	const entries = filterReminders(sources);
	const due = entries.filter((entry) => Date.parse(entry.at) <= sources.now).length;
	const agentSlice = projectAgentsSlice(sources);
	const reminderCount = sources.reminders === null ? null : entries.length;
	const vaultPending = sources.vaultPending ?? null;
	const needs = asks.length + replies.length;
	const unavailableSources = collectUnavailable({
		taskCount: sources.taskCount,
		reminderCount,
		agentCount: agentSlice.agentCount,
		vaultPending
	});
	const totalItems =
		(sources.taskCount ?? 0) +
		(reminderCount ?? 0) +
		(agentSlice.agentCount ?? 0) +
		(vaultPending ?? 0);
	const state = resolveAggregateState(sources.connection, unavailableSources.length, totalItems);
	const tiles = homePageTiles({
		scope: sources.scope,
		taskCount: sources.taskCount,
		reminderCount,
		...agentSlice,
		runningCount: sources.runningCount,
		vaultPending,
		needs,
		due
	});
	return {
		state,
		asks,
		replies,
		entries,
		...agentSlice,
		running: sources.running ? [...sources.running] : [],
		needs,
		due,
		taskCount: sources.taskCount,
		reminderCount,
		runningCount: sources.runningCount,
		vaultPending,
		tiles,
		statusChips: buildStatusChips(state === 'offline', sources.runningCount, sources.quotaLeft),
		unavailableSources
	};
}
