import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import HomePage from '../../src/components/projects-sessions/hub-home/HomePage.svelte';
import { homePageData } from '../../src/components/projects-sessions/hub-home/homePageData';
import { summarizeAgentCards } from '../../src/lib/projects-sessions/hub-home/AgentsFactory';
import { personal, view } from './hub-personal-workspace.fixture';

vi.mock('$reports/lib/projects-sessions/hub-home/AgentsFactory', async (actual) => {
	const real =
		await actual<typeof import('../../src/lib/projects-sessions/hub-home/AgentsFactory')>();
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
