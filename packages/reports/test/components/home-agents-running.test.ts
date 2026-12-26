import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import HomePage from '../../src/components/projects-sessions/hub-home/HomePage.svelte';
import { homePageData } from '../../src/components/projects-sessions/hub-home/homePageData';
import type * as AgentsFactory from '../../src/lib/projects-sessions/hub-home/AgentsFactory';
import { summarizeAgentCards } from '../../src/lib/projects-sessions/hub-home/AgentsFactory';
import { personal, view } from './hub-personal-workspace.fixture';

vi.mock('$reports/lib/projects-sessions/hub-home/AgentsFactory', async (actual) => {
	const real = await actual<typeof AgentsFactory>();
	return { ...real, summarizeAgentCards: vi.fn(real.summarizeAgentCards) };
});

const props = { view, personal, navigate: () => {}, openVault: () => {}, openReply: () => {} };

test('Home counts running agents with the Agents page factory rule', () => {
	const spy = vi.mocked(summarizeAgentCards);
	spy.mockClear();
	const html = render(HomePage, { props: { ...props, scope: 'personal' } }).body;
	const cards = homePageData(view, personal, 'personal').agentCards;
	expect(spy).toHaveBeenCalledWith(cards, view.agents);
	const running = spy.mock.results[0].value.running;
	expect(cards.length).toBeGreaterThan(0);
	expect(html).toMatch(new RegExp(`data-home-tile="agents"[\\s\\S]*?${running} running`));
});

test('Home shows agent status as unavailable without asking the factory', () => {
	const spy = vi.mocked(summarizeAgentCards);
	spy.mockClear();
	const html = render(HomePage, { props: { ...props, personal: null, scope: 'personal' } }).body;
	expect(spy).not.toHaveBeenCalled();
	expect(html).toMatch(/data-home-tile="agents"[^]*?Unavailable/);
});

test('Home joins review, model and Wayfinder counts by work item only', () => {
	const ask = {
		itemId: 'review',
		agentId: 'harness',
		agentName: 'harness',
		title: 'Inspect changes',
		question: 'Review the plan (abcdef123456)?',
		options: [],
		since: '2026-12-20T00:00:00Z',
		attachments: [{ kind: 'doc', title: 'Plan', id: 'a'.repeat(64), bytes: 1 }]
	};
	const row = {
		itemId: ask.itemId,
		title: ask.title,
		model: 'gpt-6.3-astra:medium',
		map: 'https://github.com/example/project/issues/1',
		mapProgress: { done: 3, total: 8, working: 1, blocked: 0 }
	};
	const liveOverview = { projects: [], board: { cards: [{ row }] } };
	const source = {
		...view,
		openAsks: [ask, { ...ask, itemId: 'another', attachments: [] }],
		trackerConnected: true,
		computers: { snapshot: { agents: [], liveOverview } }
	} as unknown as typeof view;
	const html = render(HomePage, { props: { ...props, view: source, scope: 'work' } }).body;
	expect(html).toContain('Harness · Astra · needs you');
	expect(html).toContain('Harness · needs you');
	expect(html.match(/Needs review/g)).toHaveLength(1);
	expect(html.match(/data-field="map-progress"/g)).toHaveLength(1);
	expect(html).toContain('3 of 8 tickets done');
	expect(html).toContain('Open board');
	const personal = render(HomePage, { props: { ...props, view: source, scope: 'personal' } }).body;
	expect(personal).not.toMatch(/Inspect changes|Astra|Needs review|tickets done/);
});
