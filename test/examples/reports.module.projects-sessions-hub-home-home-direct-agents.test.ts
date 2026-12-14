import { test } from 'vitest';
import type {
	HomeAgent,
	HomeAgentState
} from '../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';
import {
	listHomeAgents,
	noSubAgents
} from '../../packages/reports/src/lib/projects-sessions/hub-home/homeDirectAgents';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'reports.module.projects-sessions-hub-home-home-direct-agents';

/** A listed agent with every field Home reads, written as a typed literal so no cast is needed. */
function agent(
	id: string,
	state: HomeAgentState,
	sessions: number,
	tasks: HomeAgent['tasks']
): HomeAgent {
	return {
		id,
		name: id,
		state,
		sessions,
		tasks,
		subAgents: noSubAgents(),
		itemId: null,
		task: '',
		machine: null,
		model: null,
		since: '2026-11-29T00:00:00.000Z',
		question: null,
		messages: []
	};
}

test('Folds other projects into Chief of Staff', () => {
	const input = [
		agent('cos', 'idle', 0, []),
		agent('harness', 'working', 2, [{ itemId: 't1', title: 'Build', machine: null }])
	];
	const lists = listHomeAgents(input);
	expect(lists.agents).toHaveLength(1);
	expect(lists.agents[0]).toMatchObject({
		id: 'cos',
		name: 'Chief of Staff',
		state: 'working',
		subAgents: { sessions: 2, tasks: [{ itemId: 't1', title: 'Build', machine: null }] }
	});
	expect(lists.asks).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol: 'listHomeAgents',
			state: 'folds-other-projects-into-chief-of-staff',
			evidence: 'examples-cases',
			file: 'folds-other-projects-into-chief-of-staff.json'
		},
		[{ name: 'idle cos with a working project', input, output: lists }]
	);
});

test('Keeps a needs-you project reachable as an ask', () => {
	const input = [agent('cos', 'idle', 0, []), agent('nudge', 'needs-you', 0, [])];
	const lists = listHomeAgents(input);
	expect(lists.asks).toHaveLength(1);
	expect(lists.asks[0]).toMatchObject({ id: 'nudge' });
	expect(lists.agents.map((item) => item.id)).toEqual(['cos']);
	recordExampleCases(
		{
			unitId,
			symbol: 'listHomeAgents',
			state: 'keeps-a-needs-you-project-reachable-as-an-ask',
			evidence: 'examples-cases',
			file: 'keeps-a-needs-you-project-reachable-as-an-ask.json'
		},
		[{ name: 'needs-you project with no sessions', input, output: lists }]
	);
});

test('Lists an added agent without sub-agents', () => {
	const nudge = agent('nudge', 'needs-you', 1, []);
	const input = [agent('cos', 'idle', 0, []), agent('harness', 'working', 2, []), nudge];
	const lists = listHomeAgents(input, ['harness']);
	expect(lists.agents.map((item) => item.id)).toEqual(['cos', 'harness']);
	expect(
		Object.fromEntries(lists.agents.map((item) => [item.id, item.subAgents.sessions]))
	).toEqual({ cos: nudge.sessions, harness: 0 });
	recordExampleCases(
		{
			unitId,
			symbol: 'listHomeAgents',
			state: 'lists-an-added-agent-without-sub-agents',
			evidence: 'examples-cases',
			file: 'lists-an-added-agent-without-sub-agents.json'
		},
		[{ name: 'added harness beside cos and a needs-you project', input, output: lists }]
	);
});

test('Returns empty lists for no agents', () => {
	const lists = listHomeAgents([]);
	expect(lists).toEqual({ agents: [], asks: [] });
	recordExampleCases(
		{
			unitId,
			symbol: 'listHomeAgents',
			state: 'returns-empty-lists-for-no-agents',
			evidence: 'examples-cases',
			file: 'returns-empty-lists-for-no-agents.json'
		},
		[{ name: 'no agents', input: [], output: lists }]
	);
});
