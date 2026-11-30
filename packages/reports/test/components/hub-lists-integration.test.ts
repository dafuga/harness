// @harness-uid u_w9f30xlint
import { render } from 'svelte/server';
import { describe, expect, test, vi } from 'vitest';
import { createListsMockFixture } from '../../../hub/src/lib/projects-sessions/listsMockFixtures';
import HubPagesShell from '../../src/components/projects-sessions/hub-home/HubPagesShell.svelte';
import HubPersonalChatOverlay, {
	parseListChatCommand,
	runListChatCommand
} from '../../src/components/projects-sessions/hub-home/HubPersonalChatOverlay.svelte';
import HubPersonalWorkspace from '../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
import {
	buildGlobalAlerts,
	mergedCalendarEntries
} from '../../src/components/projects-sessions/hub-home/hubPersonalWorkspace';
import type { HomeView } from '../../src/components/projects-sessions/hub-home/hubHomeView.types';
import type { HubPageId } from '../../src/components/projects-sessions/hub-home/hubPagesShell.types';
import type { PersonalWorkspaceLists } from '../../src/components/projects-sessions/hub-home/hubPersonalWorkspace.types';
import type { PersonalAgentSummary } from '../../src/components/projects-sessions/hub-home/personalAgents.types';
import { createHubListsActions } from '../../src/lib/projects-sessions/hub-home/hubListsActions';
import type { HubListAction } from '../../src/lib/projects-sessions/hub-home/hubLists.types';

const snapshot = createListsMockFixture('owner');
const view = {
	overview: null,
	agents: [],
	openAsks: [],
	reminders: [],
	quota: [],
	controlled: [],
	linkedComputers: 1,
	computers: null,
	now: Date.parse(snapshot.nowIso)
} as unknown as HomeView;

function listsStore() {
	const sent: HubListAction[] = [];
	const actions = createHubListsActions(async (action) => {
		sent.push(action);
		return snapshot;
	});
	const lists: PersonalWorkspaceLists = { snapshot, offline: false, error: null, actions };
	return { lists, sent };
}

const family: PersonalAgentSummary = {
	id: 'family',
	name: 'Family',
	area: 'personal',
	status: { label: 'Working', tone: 'working' },
	activity: 'Ready',
	followsLabel: ''
};

const strip = (html: string) => html.replace(/<!--.*?-->/g, '');
const text = (html: string) =>
	strip(html)
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

function workspace(initialPage: HubPageId, lists: PersonalWorkspaceLists): string {
	const props = { view, lists, initialPage, actions: { setScope: vi.fn() } };
	return strip(render(HubPersonalWorkspace, { props: props as never }).body);
}

describe('Lists in the Hub shell', () => {
	test('Lists follows Reminders in the sidebar, leads More and never carries a badge', () => {
		const props = {
			activePage: 'home',
			scope: 'both',
			alerts: { overloaded: 0, needsYou: 0, remindersDue: 3 },
			tiles: [],
			onNavigate: () => {},
			onScopeChange: () => {}
		};
		const html = strip(render(HubPagesShell, { props: props as never }).body);
		const sidebar = html.match(/<nav class="hs-sidebar"[\s\S]*?<\/nav>/)?.[0] ?? '';
		const labels = (navigation: string) =>
			[...navigation.matchAll(/<(?:button|summary)\b[^>]*aria-label="([^"]+)"/g)].map(
				([, label]) => label
			);
		expect(labels(sidebar).slice(2, 5)).toEqual(['Reminders', 'Lists', 'Agents']);
		const tabbar = html.match(/<nav class="hs-tabbar"[\s\S]*?<\/nav>/)?.[0] ?? '';
		expect(labels(tabbar)).toEqual([
			'Home',
			'Tasks',
			'Reminders',
			'Agents',
			'More',
			'Lists',
			'Projects',
			'Scheduled',
			'Plans',
			'Settings'
		]);
		for (const navigation of [sidebar, tabbar]) {
			const lists = navigation.match(/<button[^>]*data-page="lists"[^>]*>[\s\S]*?<\/button>/);
			expect(lists?.[0]).toContain('<svg');
			expect(lists?.[0]).not.toContain('hs-badge');
		}
	});

	test('the Lists page carries the Work, Personal and Both switch', () => {
		const html = workspace('lists', listsStore().lists);
		expect(html).toContain('aria-label="Show work, personal or both"');
	});

	test('an open list hides the generic title and the phone tabs', () => {
		const props = {
			activePage: 'lists',
			scope: 'both',
			alerts: { overloaded: 0, needsYou: 0, remindersDue: 0 },
			tiles: [],
			hidePageHead: true,
			onNavigate: () => {},
			onScopeChange: () => {}
		};
		const html = render(HubPagesShell, { props: props as never }).body;
		expect(html).not.toContain('hs-page-title');
		expect(html).not.toContain('hs-tabbar');
	});
});

describe('Lists on Home, Reminders and alerts', () => {
	test('due lists join the reminder alert and the calendar entries', () => {
		const without = buildGlobalAlerts(view, null).remindersDue;
		expect(buildGlobalAlerts(view, null, snapshot).remindersDue).toBeGreaterThan(without);
		const entries = mergedCalendarEntries(view, null, snapshot);
		expect(entries.find((entry) => entry.id === 'list-due-delta-invoice')?.title).toMatch(
			/^Delta invoice checklist · \d+ left$/
		);
	});

	test('Home shows the tracked lists card and the MOCK badge', () => {
		const html = workspace('home', listsStore().lists);
		expect(text(html)).toContain('Groceries');
		expect(text(html)).toContain('MOCK');
	});

	test('Reminders offers Done for the due list', () => {
		const html = workspace('reminders', listsStore().lists);
		expect(html).toMatch(/aria-label="Mark Delta invoice checklist · \d+ left done"/);
	});

	test('the Lists page renders the index', () => {
		const html = text(workspace('lists', listsStore().lists));
		expect(html).toContain('Groceries');
		expect(html).toContain('New list');
	});
});

describe('Lists in an agent chat', () => {
	test('the open agent shows its receipt with Undo and Open list', () => {
		const props = {
			agent: family,
			drafts: [],
			lists: listsStore().lists,
			onSendMessage: async () => {},
			onOpenDetail: () => {},
			onClose: () => {},
			draftActions: {}
		};
		const html = text(render(HubPersonalChatOverlay, { props: props as never }).body);
		expect(html).toContain('Added to Groceries');
		expect(html).toContain('Undo');
		expect(html).toContain('Open list');
	});

	test('chat requests add to an allowed list or start one', () => {
		expect(parseListChatCommand('Add milk, eggs and jam to Groceries', snapshot, 'family')).toEqual(
			{ kind: 'add', listId: 'groceries', texts: ['milk', 'eggs', 'jam'] }
		);
		expect(parseListChatCommand('start a list called Trip', snapshot, 'family')).toEqual({
			kind: 'start',
			name: 'Trip'
		});
		expect(parseListChatCommand('add tests to Groceries', snapshot, 'atlas')).toBeNull();
		expect(parseListChatCommand('how are you?', snapshot, 'family')).toBeNull();
	});

	test('mock chat acts as the open agent, and live chat changes nothing', async () => {
		const mock = listsStore();
		await runListChatCommand(mock.lists, family, 'start a list called Trip');
		expect(mock.sent).toEqual([
			{
				action: 'agent-create-list',
				name: 'Trip',
				area: 'personal',
				agentId: 'family',
				agentName: 'Family'
			}
		]);
		const live = listsStore();
		const liveLists = { ...live.lists, snapshot: { ...snapshot, mock: false } };
		await runListChatCommand(liveLists, family, 'start a list called Trip');
		expect(live.sent).toEqual([]);
	});
});
