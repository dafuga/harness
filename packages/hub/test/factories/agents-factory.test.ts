import { describe, expect, test } from 'vitest';
import {
	classifyAgentStatus,
	DEFAULT_AGENT_STALE_MS,
	isAgentStatusStale,
	projectAgentCards,
	resolveChatHandoffs,
	runAgentsFactory,
	summarizeAgentCards
} from '../../../reports/src/lib/projects-sessions/hub-home/AgentsFactory';
import type { DirectoryAgent } from '../../../reports/src/components/projects-sessions/hub-home/hubPersonalAgentsProjection';

const LABELS = { needs: 'Needs you', working: 'Working', quiet: 'Idle' } as const;

function makeAgent(
	id: string,
	area: 'work' | 'personal',
	tone: 'needs' | 'working' | 'quiet'
): DirectoryAgent {
	return {
		id,
		name: id === 'cos' ? 'Chief of Staff' : id,
		area,
		status: { tone, label: LABELS[tone] },
		activity: 'Reviewing changes',
		followsLabel: ''
	};
}

const sampleSessions = [
	{
		id: 'sess-1',
		currentTask: 'Review release checklist across desktop and phone',
		model: 'sample-model',
		status: 'working',
		openChatTarget: 'chat/sess-1'
	},
	{
		id: 'sess-2',
		task: 'Waiting on approval',
		status: 'queued',
		canOpenChat: false,
		openChatTarget: 'chat/sess-2'
	},
	{
		id: 'sess-3',
		task: 'Unauthorized session',
		status: 'active',
		authorized: false,
		openChatTarget: 'chat/sess-3'
	}
];

describe('AgentsFactory pipeline', () => {
	test('formats desktop/phone cards and omits unauthorized or disabled chat handoffs without mutation', () => {
		const before = JSON.stringify(sampleSessions);
		const desktop = runAgentsFactory({ sessions: sampleSessions, surface: 'desktop-overlay' });
		expect(desktop.state).toBe('ready');
		expect(desktop.overallStatus).toBe('running');
		expect(desktop.agentCards).toHaveLength(2);
		expect(desktop.agentCards[0].statusToken).toBe('running');
		expect(desktop.agentCards[0].phoneDisplayName.length).toBeLessThanOrEqual(28);
		expect(desktop.agentCards[0].phoneDisplayName.endsWith('…')).toBe(true);
		expect(desktop.agentCards[1].statusToken).toBe('waiting');
		expect(desktop.agentCards[1].openChatTarget).toBeNull();
		expect(desktop.handoffPayloads).toEqual([
			{
				id: 'sess-1',
				sessionId: 'sess-1',
				displayName: 'Review release checklist across desktop and phone',
				surface: 'desktop-overlay',
				presentation: 'bottom-right-overlay',
				target: 'chat/sess-1',
				label: 'Open chat'
			}
		]);
		const phone = runAgentsFactory({ sessions: sampleSessions, surface: 'phone-sheet' });
		expect(phone.handoffPayloads[0]).toMatchObject({
			surface: 'phone-sheet',
			presentation: 'full-screen-sheet',
			displayName: desktop.agentCards[0].phoneDisplayName
		});
		expect(JSON.stringify(sampleSessions)).toBe(before);
	});

	test('fails with NO_AUTHORIZED_SESSIONS when no authorized sessions exist', () => {
		expect(runAgentsFactory({ sessions: [] })).toMatchObject({
			state: 'failed',
			agentCards: [],
			handoffPayloads: [],
			error: { code: 'NO_AUTHORIZED_SESSIONS' }
		});
		const denied = runAgentsFactory({
			sessions: [{ id: 'x', status: 'active', authorized: false }]
		});
		expect(denied.error?.code).toBe('NO_AUTHORIZED_SESSIONS');
	});
});

test('AgentsFactory fails with UNKNOWN_STATUS for unmapped statuses and maps blocked precedence', () => {
	expect(() => classifyAgentStatus('mystery-state')).toThrow(/UNKNOWN_STATUS|Unknown agent status/);
	expect(runAgentsFactory({ sessions: [{ id: 'x', status: 'mystery-state' }] })).toMatchObject({
		state: 'failed',
		error: { code: 'UNKNOWN_STATUS' }
	});
	const blocked = runAgentsFactory({
		sessions: [
			{ id: 'a', status: 'running' },
			{ id: 'b', status: 'error' }
		]
	});
	expect(blocked.state).toBe('ready');
	expect(blocked.overallStatus).toBe('blocked');
	expect(resolveChatHandoffs(blocked.agentCards)).toEqual([]);
});

test('AgentsFactory keeps folded directory rows visible without chat/detail targets and tracks staleness', () => {
	const now = Date.parse('2026-12-20T12:00:00.000Z');
	const freshIso = new Date(now - 60_000).toISOString();
	const staleIso = new Date(now - DEFAULT_AGENT_STALE_MS - 1_000).toISOString();
	const chief = makeAgent('cos', 'work', 'needs');
	const folded = makeAgent('proj-1', 'work', 'working');
	chief.directory = [
		{ agent: chief, source: { model: 'm1', machine: 'mac', state: 'needs-you', itemId: 'i1' } },
		{ agent: folded, source: { model: 'm2', machine: 'nuc', state: 'working', itemId: 'i2' } }
	];
	const live = [
		{ id: 'cos', state: 'needs-you' as const, machine: 'mac', model: 'm1', since: freshIso }
	];
	const cards = projectAgentCards([chief, makeAgent('dad', 'personal', 'quiet')], live, { now });
	expect(cards.map((card) => card.agent.id)).toEqual(['cos', 'dad', 'proj-1']);
	expect(cards[0]).toMatchObject({ actionable: true, stale: false, lastSeenAt: freshIso });
	expect(cards[1]).toMatchObject({ actionable: true, stale: false, lastSeenAt: null });
	expect(cards[2]).toMatchObject({ actionable: false, stale: false, lastSeenAt: null });
	const stale = projectAgentCards([chief], [{ ...live[0], since: staleIso }], { now });
	expect(stale[0]).toMatchObject({ actionable: true, stale: true, lastSeenAt: staleIso });
	expect(isAgentStatusStale(staleIso, now)).toBe(true);
	expect(isAgentStatusStale(freshIso, now)).toBe(false);
	expect(isAgentStatusStale(null, now)).toBe(false);
});

test('AgentsFactory distinguishes unavailable agent data from an empty list', () => {
	expect(summarizeAgentCards([], null)).toEqual({
		total: 0,
		running: 0,
		ready: 0,
		offline: 0,
		needs: 0,
		label: ''
	});
	expect(summarizeAgentCards([], [])).toMatchObject({
		total: 0,
		label: '0 running · 0 ready · 0 offline'
	});
	const summary = summarizeAgentCards(
		[
			{ agent: makeAgent('a', 'work', 'working') },
			{ agent: makeAgent('b', 'work', 'needs') },
			{
				agent: makeAgent('c', 'work', 'quiet'),
				source: { id: 'c', state: 'offline', machine: null, model: null }
			}
		],
		[]
	);
	expect(summary).toMatchObject({
		total: 3,
		running: 1,
		ready: 0,
		offline: 1,
		needs: 1,
		label: '1 running · 0 ready · 1 offline · 1 needs you'
	});
});
