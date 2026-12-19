import { describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import {
	buildAgentDetail,
	buildDashboardTiles,
	buildGlobalAlerts,
	buildReplyPairs,
	mergedAgentSummaries,
	mergedCalendarEntries
} from '../../src/components/projects-sessions/hub-home/hubPersonalWorkspace';
import HubPersonalWorkspace from '../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
import type { HomeView } from '../../src/components/projects-sessions/hub-home/hubHomeView.types';
import type {
	PersonalWorkspaceActions,
	PersonalWorkspaceSnapshot
} from '../../src/components/projects-sessions/hub-home/hubPersonalWorkspace.types';

const now = Date.parse('2026-12-01T12:00:00Z');

const view: HomeView = {
	overview: null,
	agents: [
		{
			id: 'atlas',
			name: 'Atlas',
			state: 'needs-you',
			sessions: 1,
			tasks: [],
			subAgents: { sessions: 0, tasks: [] },
			itemId: 'item-1',
			task: 'Approve release',
			machine: 'mbp',
			model: 'claude',
			since: '2026-12-01T11:20:00Z',
			question: 'Approve the release?',
			messages: []
		}
	],
	openAsks: [
		{
			itemId: 'item-1',
			agentId: 'atlas',
			agentName: 'Atlas',
			title: 'Approve release',
			question: 'Approve?',
			options: [],
			since: '2026-12-01T11:20:00Z'
		}
	],
	reminders: [],
	controlled: [],
	plans: [],
	schedule: [],
	pastDue: [],
	quota: [],
	projects: [],
	projectsFailed: false,
	trackerProjects: null,
	projectSnapshots: {},
	work: [],
	owner: true,
	needsMac: false,
	linkedComputers: 2,
	connectMacHref: '/download',
	computers: null,
	trackerConnected: true,
	quotaConnected: true,
	now
};

const personal: PersonalWorkspaceSnapshot = {
	mock: true,
	scope: 'both',
	agents: [
		{
			id: 'dad',
			name: 'Dad',
			kind: 'person',
			scope: 'personal',
			follows: ['Dad'],
			tools: ['imessage', 'email', 'calendar'],
			channels: ['Family chess']
		},
		{
			id: 'family',
			name: 'Family',
			kind: 'agent',
			scope: 'personal',
			follows: ['Camille', 'Claire'],
			tools: ['imessage'],
			channels: []
		}
	],
	drafts: [
		{
			id: '00000000-0000-4000-8000-000000000001',
			revision: 1,
			agentId: 'family',
			channel: 'imessage',
			to: 'Camille',
			body: 'The 9th works for us. I will book the train tonight.',
			originalBody: 'The 9th works for us. I will book the train tonight.',
			status: 'draft',
			editedByUser: false,
			replyTaskId: 'reply-camille',
			failureReason: null,
			receipt: null,
			history: [{ at: '2026-12-01T18:36:00Z', kind: 'created' }]
		}
	],
	replyTasks: [
		{
			id: 'reply-camille',
			title: 'Reply to Camille about the January visit',
			agentId: 'family',
			column: 'todo',
			draftId: '00000000-0000-4000-8000-000000000001'
		}
	],
	reminders: [
		{ id: 'rem-1', title: 'Renew parking permit', dueAt: '2026-12-01T09:00:00Z', scope: 'personal' }
	],
	calendarItems: [
		{ id: 'cal-1', title: 'Car service', startsAt: '2026-12-15T08:30:00Z', scope: 'personal' }
	],
	chess: {
		agentId: 'dad',
		fen: 'rnbqkbnr/pppppppp/8/5b2/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 4',
		lastMove: { from: 'c8', to: 'f5', san: '3…Bf5' }
	}
};

const actions: PersonalWorkspaceActions = {
	setScope: async () => {},
	createAgent: async () => {},
	addTool: async () => {},
	addChannel: async () => {},
	removeChannel: async () => {},
	sendChat: async () => {},
	editDraft: async () => {},
	sendDraft: async () => {},
	discardDraft: async () => {}
};

const receipt = async () => ({ id: 'r1', status: 'sent' as const, messageId: 'm1' });
const sharedProps = { view, personal, actions, open: () => {}, send: receipt, receipt };
function renderHome(accountName?: string) {
	return render(HubPersonalWorkspace, { props: { ...sharedProps, accountName } });
}
describe('hubPersonalWorkspace projection and assembly', () => {
	test('alerts always count both work and personal, and tiles split work and personal counts', () => {
		const alerts = buildGlobalAlerts(view, personal);
		expect(alerts.needsYou).toBe(2);
		expect(alerts.remindersDue).toBe(1);
		const tiles = buildDashboardTiles(view, personal);
		const needs = tiles.find((t) => t.id === 'needs-you');
		expect(needs).toMatchObject({ work: 1, personal: 1 });
	});

	test('merges work and personal agents, agent detail, calendar entries, and reply pairs', () => {
		const agents = mergedAgentSummaries(view, personal);
		expect(agents.map((a) => a.id)).toEqual(['atlas', 'dad', 'family']);
		expect(agents.find((a) => a.id === 'dad')?.status.label).toBe('Your move');
		const detail = buildAgentDetail('dad', view, personal);
		expect(detail?.tools.length).toBe(3);
		expect(detail?.channels[0]?.title).toBe('Family chess');
		expect(mergedCalendarEntries(view, personal)).toHaveLength(2);
		expect(buildReplyPairs(personal)).toHaveLength(1);
	});

	test('renders HubPersonalWorkspace with MOCK badge, scope switch, no Personal nav, and reply card', () => {
		const { body } = renderHome();
		expect(body).toContain('MOCK');
		expect(body).toContain('Show work, personal or both');
		expect(body).toContain('Reply to Camille about the January visit');
		expect(body).not.toMatch(/data-page="personal"/);
	});
});

describe('HubPersonalWorkspace page overrides', () => {
	test('a page override replaces that page body, gets the scope and keeps the shell', () => {
		const props = { ...sharedProps, initialPage: 'reminders' as const };
		const built = createRawSnippet((context: () => { scope: string }) => ({
			render: () => `<p>built reminders ${context().scope}</p>`
		}));
		const old = render(HubPersonalWorkspace, { props }).body;
		expect(old).toContain('data-harness-component="calendar-page"');
		const { body } = render(HubPersonalWorkspace, {
			props: { ...props, pageOverrides: { reminders: built } }
		});
		expect(body).toContain(`built reminders ${personal.scope}`);
		expect(body).not.toContain('data-harness-component="calendar-page"');
		expect(body).toContain('Show work, personal or both');
		const embedded = render(HubPersonalWorkspace, {
			props: { ...props, pageHeaders: ['reminders'], pageOverrides: { reminders: built } }
		}).body;
		expect(embedded).not.toContain('Show work, personal or both');
		expect(embedded).not.toContain('data-harness-component="page-header"');
		expect(embedded).toContain('Notifications, ');
	});
});

test('Home shows four destination tiles and live scoped sections without sample data', () => {
	const { body } = renderHome();

	for (const id of ['tasks', 'reminders', 'agents', 'vault'])
		expect(body).toContain('data-home-tile="' + id + '"');
	for (const label of [
		'Needs you',
		'Open the board',
		'Running now',
		'Next reminders',
		'Renew parking permit',
		'Approve release'
	])
		expect(body).toContain(label);
	expect(body).not.toContain('Car service');
	expect(body).toMatch(/data-harness-component="list-row"[\s\S]*data-action="buttonTapped"/);
	expect(body).toContain('Unavailable');
});

test('Home greets the active account and exposes its profile without assuming an owner', () => {
	const named = renderHome('Jo Rivera').body.replace(/<!--.*?-->/g, '');
	for (const label of [', Jo', 'Jo Rivera, profile', '>JR<']) expect(named).toContain(label);
	expect(renderHome().body).not.toContain('Jo Rivera');
});

test('restores account-specific scope in the shared page even when the live snapshot says both', () => {
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => (key === 'harness.hub.scope.alice' ? 'personal' : null)
	});
	try {
		const reminders = createRawSnippet((context: () => { scope: string }) => ({
			render: () => `<p>scope ${context().scope}</p>`
		}));
		const page = (accountId: string) =>
			render(HubPersonalWorkspace, {
				props: {
					...sharedProps,
					personal: { ...personal, mock: false },
					accountId,
					initialPage: 'reminders',
					pageOverrides: { reminders }
				}
			}).body;
		expect(page('alice')).toContain('scope personal');
		expect(page('bob')).toContain('scope both');
	} finally {
		vi.unstubAllGlobals();
	}
});
