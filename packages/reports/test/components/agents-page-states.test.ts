import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import AgentsPage from '../../src/components/projects-sessions/hub-home/AgentsPage.svelte';
import {
	projectAgentCards,
	runAgentsFactory,
	summarizeAgentCards
} from '../../src/lib/projects-sessions/hub-home/AgentsFactory';

const baseAgent = {
	id: 'cos',
	name: 'Chief of Staff',
	activity: 'Sorting 4 decisions for you',
	area: 'work' as const,
	status: { tone: 'quiet' as const, label: 'Idle' },
	followsLabel: ''
};
const baseLive = [
	{ id: 'cos', state: 'idle' as const, machine: 'daniel-primary-mbp', model: 'Opus 5.5' }
];
const handlers = { open: vi.fn(), chat: vi.fn() };

test('AgentsPage renders distinct empty, loading, and error states via EmptyMessage', () => {
	const empty = render(AgentsPage, {
		props: { agents: [], live: [], ...handlers }
	}).body;
	const loading = render(AgentsPage, {
		props: { agents: [], live: [], loading: true, ...handlers }
	}).body;
	const failed = render(AgentsPage, {
		props: {
			agents: [],
			live: null,
			error: 'Could not reach agent sessions.',
			retry: vi.fn(),
			...handlers
		}
	}).body;

	expect(empty).toContain('data-part="EmptyMessage"');
	expect(empty).toContain('data-kind="empty"');
	expect(empty).toContain('No agents yet');
	expect(empty).toContain('Ask Chief of Staff for one.');
	expect(empty).not.toContain('Try again');

	expect(loading).toContain('data-part="EmptyMessage"');
	expect(loading).toContain('data-kind="loading"');
	expect(loading).toContain('Loading agents');
	expect(loading).toContain('Checking live agent sessions.');
	expect(loading).not.toContain('0 running');

	expect(failed).toContain('data-part="EmptyMessage"');
	expect(failed).toContain('data-kind="error"');
	expect(failed).toContain('Agents unavailable');
	expect(failed).toContain('Could not reach agent sessions.');
	expect(failed).toContain('>Try again<');
	expect(failed).not.toContain('0 running');
});

test('AgentsPage uses summarizeAgentCards counts for running, ready, offline, and needs you', () => {
	const agents = [
		baseAgent,
		{
			...baseAgent,
			id: 'des',
			name: 'Hub Designer',
			status: { tone: 'working' as const, label: 'Working' }
		},
		{
			...baseAgent,
			id: 'rng',
			name: 'RNG Monitor',
			status: { tone: 'quiet' as const, label: 'Idle' }
		},
		{
			...baseAgent,
			id: 'nud',
			name: 'Nudge Maintainer',
			status: { tone: 'needs' as const, label: 'Needs you' }
		}
	];
	const live = [
		...baseLive,
		{ id: 'des', state: 'working' as const, machine: 'daniel-primary-mbp', model: 'Opus 5.5' },
		{ id: 'rng', state: 'offline' as const, machine: 'greymass-nuc', model: 'Gemini Neon' },
		{ id: 'nud', state: 'needs-you' as const, machine: 'harbor-mbp-2', model: 'Opus 5.5' }
	];
	const projected = projectAgentCards(agents, live);
	const summary = summarizeAgentCards(projected, live);
	expect(summary).toEqual({
		total: 4,
		running: 1,
		ready: 1,
		offline: 1,
		needs: 1,
		label: '1 running · 1 ready · 1 offline · 1 needs you'
	});
	const { body } = render(AgentsPage, { props: { agents, live, ...handlers } });
	expect(body).toContain(summary.label);
	expect(body).toContain('· needs you');
	expect(body).not.toContain('· Needs you');
});

test('AgentsFactory contract succeeds for authorized sessions and respects chat permissions', () => {
	const result = runAgentsFactory({
		surface: 'desktop-overlay',
		sessions: [
			{
				id: 'cos',
				desktopDisplayName: 'Chief of Staff',
				currentTask: 'Sorting 4 decisions for you',
				model: 'Opus 5.5',
				status: 'idle',
				openChatTarget: 'cos'
			},
			{
				id: 'des',
				desktopDisplayName: 'Hub Designer',
				currentTask: 'Prototype of every Hub page',
				model: 'Opus 5.5',
				status: 'running',
				openChatAllowed: false,
				openChatTarget: 'des'
			},
			{
				id: 'secret',
				authorized: false,
				status: 'running',
				openChatTarget: 'secret'
			}
		]
	});
	expect(result.state).toBe('ready');
	if (result.state !== 'ready') throw new Error('Expected ready state');
	expect(result.overallStatus).toBe('running');
	expect(result.agentCards.map((c) => c.id)).toEqual(['cos', 'des']);
	expect(result.handoffPayloads.map((h) => h.id)).toEqual(['cos']);
	expect(result.handoffPayloads[0]).toMatchObject({
		displayName: 'Chief of Staff',
		presentation: 'bottom-right-overlay',
		target: 'cos'
	});
});

test('AgentsFactory denies unauthorized, empty, and unknown-status inputs', () => {
	const empty = runAgentsFactory({ sessions: [] });
	expect(empty).toMatchObject({
		state: 'failed',
		agentCards: [],
		handoffPayloads: [],
		error: { code: 'NO_AUTHORIZED_SESSIONS' }
	});

	const denied = runAgentsFactory({
		sessions: [{ id: 'private', authorized: false, status: 'running', openChatTarget: 'private' }]
	});
	expect(denied).toMatchObject({
		state: 'failed',
		agentCards: [],
		handoffPayloads: [],
		error: { code: 'NO_AUTHORIZED_SESSIONS' }
	});

	const badStatus = runAgentsFactory({
		sessions: [{ id: 'bad', status: 'mystery-state', openChatTarget: 'bad' }]
	});
	expect(badStatus).toMatchObject({
		state: 'failed',
		agentCards: [],
		handoffPayloads: [],
		error: { code: 'UNKNOWN_STATUS' }
	});
});

test('projectAgentCards flags stale live status without altering fresh entries', () => {
	const now = Date.parse('2026-12-21T10:00:00Z');
	const projected = projectAgentCards(
		[baseAgent, { ...baseAgent, id: 'old', name: 'Old Agent' }],
		[
			{
				id: 'cos',
				state: 'idle',
				model: 'Opus 5.5',
				machine: 'daniel-primary-mbp',
				since: new Date(now - 60_000).toISOString()
			},
			{
				id: 'old',
				state: 'working',
				model: 'Astra',
				machine: 'harbor-mbp-2',
				since: new Date(now - 600_000).toISOString()
			}
		],
		{ now }
	);
	expect(projected.find((c) => c.agent.id === 'cos')?.stale).toBe(false);
	expect(projected.find((c) => c.agent.id === 'old')?.stale).toBe(true);
});
