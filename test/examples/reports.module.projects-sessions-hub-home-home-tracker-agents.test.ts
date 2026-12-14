import { test } from 'vitest';
import { buildHomeAgents } from '../../packages/reports/src/lib/projects-sessions/hub-home/homeTrackerAgents';
import type {
	OverviewCard,
	OverviewItem,
	OverviewSnapshot,
	ProjectState
} from '../../packages/reports/src/lib/projects-sessions/project-overview/projectOverview.types';
import type { TrackerSources } from '../../packages/reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'reports.module.projects-sessions-hub-home-home-tracker-agents';
const updatedAt = '2026-11-29T10:00:00Z';
const noWork = { task: 'No current Tracker item', itemId: null };

function meta(state: string) {
	return {
		unitId,
		symbol: 'buildHomeAgents',
		state,
		evidence: 'examples-cases',
		file: `${state}.json`
	};
}

function card(agent: string, state: ProjectState, liveSessions: number): OverviewCard {
	return {
		agent,
		state,
		liveSessions,
		counts: {} as never,
		items: [],
		attention: null,
		blocked: null,
		milestone: null,
		updatedAt
	};
}

function ready(projects: OverviewCard[]): OverviewSnapshot {
	return { status: 'ready', projects, machines: [], liveSessions: 0 };
}

const emptySources: TrackerSources = { items: [], runs: [], machines: [] };

test('Lists no agents for an unavailable overview', () => {
	const overview = { status: 'unavailable' } as never;
	const agents = buildHomeAgents(overview, emptySources);

	expect(agents).toEqual([]);
	recordExampleCases(meta('lists-no-agents-for-an-unavailable-overview'), [
		{
			name: 'unavailable overview with empty sources',
			input: { overview: { status: 'unavailable' }, sources: emptySources },
			output: agents
		}
	]);
});

test('Orders needs-you, then working, then idle', () => {
	const overview = ready([
		card('zeta', 'needs-you', 0),
		card('alpha', 'active', 2),
		card('beta', 'quiet', 0)
	]);
	const agents = buildHomeAgents(overview, emptySources);

	expect(agents.map((agent) => agent.id)).toEqual(['zeta', 'alpha', 'beta']);
	expect(agents.map((agent) => agent.state)).toEqual(['needs-you', 'working', 'idle']);
	expect(agents.map(({ task, itemId }) => ({ task, itemId }))).toEqual([noWork, noWork, noWork]);
	recordExampleCases(meta('orders-needs-you-then-working-then-idle'), [
		{
			name: 'three cards with empty tracker sources',
			input: { overview, sources: emptySources },
			output: agents
		}
	]);
});

test('Marks an agent offline when its item computer is offline', () => {
	const item: OverviewItem = {
		id: 'abc123',
		title: 'Fix sync',
		status: 'in_progress',
		updatedAt,
		due: null,
		live: false,
		stale: false
	};
	const overview = ready([{ ...card('harness', 'active', 0), items: [item] }]);
	const sources: TrackerSources = {
		items: [
			{
				id: 'abc123',
				title: 'Fix sync',
				status: 'in_progress',
				updated_at: updatedAt,
				agent: 'harness',
				computer: 'mb2'
			}
		],
		runs: [],
		machines: [{ node: 'mb2', status: 'offline' }]
	};
	const agents = buildHomeAgents(overview, sources);
	const [agent] = agents;

	expect(agents).toHaveLength(1);
	expect({
		state: agent?.state,
		itemId: agent?.itemId,
		task: agent?.task,
		machine: agent?.machine,
		runId: agent?.runId,
		question: agent?.question
	}).toEqual({
		state: 'offline',
		itemId: 'abc123',
		task: 'Fix sync',
		machine: 'mb2',
		runId: null,
		question: null
	});
	recordExampleCases(meta('marks-an-agent-offline-when-its-item-computer-is-offline'), [
		{
			name: 'in-progress item whose computer is offline',
			input: { overview, sources },
			output: agents
		}
	]);
});
