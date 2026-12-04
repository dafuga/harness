import { expect, test } from 'vitest';
import {
	agentsSummary,
	orderedAgents
} from '../../../reports/src/components/projects-sessions/hub-home/hubHomeAgentCards';
import type {
	HomeAgent,
	HomeAgentState
} from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';

const agent = (id: string, state: HomeAgentState): HomeAgent => ({
	id,
	name: id,
	state,
	sessions: state === 'working' ? 1 : 0,
	tasks: [],
	subAgents: { sessions: 0, tasks: [] },
	itemId: null,
	task: '',
	machine: null,
	model: null,
	since: '2026-11-29T10:00:00.000Z',
	question: null,
	messages: []
});

test('agents list Chief of Staff first, then needs you, working, idle and offline', () => {
	const agents = [
		agent('idle-a', 'idle'),
		agent('offline-a', 'offline'),
		agent('working-a', 'working'),
		agent('cos', 'idle'),
		agent('asking-a', 'needs-you'),
		agent('working-b', 'working')
	];
	expect(orderedAgents(agents).map((entry) => entry.id)).toEqual([
		'cos',
		'asking-a',
		'working-a',
		'working-b',
		'idle-a',
		'offline-a'
	]);
	// The caller's list is left as it was.
	expect(agents[0].id).toBe('idle-a');
});

test('the count beside the heading names who needs you and who is working', () => {
	expect(agentsSummary([])).toBe('0');
	expect(agentsSummary([agent('cos', 'idle'), agent('a', 'offline')])).toBe('2');
	expect(agentsSummary([agent('cos', 'working'), agent('a', 'working'), agent('b', 'idle')])).toBe(
		'3 · 2 working'
	);
	expect(agentsSummary([agent('a', 'needs-you'), agent('b', 'working')])).toBe(
		'2 · 1 needs you · 1 working'
	);
	expect(agentsSummary([agent('a', 'needs-you'), agent('b', 'needs-you')])).toBe('2 · 2 need you');
});
