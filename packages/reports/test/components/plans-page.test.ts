import { render } from 'svelte/server';
import { test, expect, vi } from 'vitest';
import { view } from './hub-personal-workspace.fixture';
import PlansPage from '../../src/components/projects-sessions/hub-home/PlansPage.svelte';
import type { HomePlan } from '../../src/lib/projects-sessions/hub-home/hubHome.types';
const link = { kind: 'image' as const, label: 'Page', url: 'https://example.org/view.png' };
const plan: HomePlan = {
	id: 'p',
	title: 'Build the Hub',
	project: 'Harness',
	state: 'in-review',
	updatedAt: '2026-12-19',
	total: 3,
	done: 1,
	steps: [],
	planning: {
		promotions: [],
		artifacts: { design: { links: [link], pages: [{ name: 'Home', links: [link] }] } }
	}
};
function page(plans: HomePlan[] | null) {
	return render(PlansPage, { props: { plans, agents: null, open: vi.fn() } }).body;
}
test('review count, progress and unique screenshots come from published plans', () => {
	const html = page([plan]);
	for (const value of [
		'1 waiting for you',
		'Harness',
		'Build the Hub',
		'needs you',
		'1 of 3',
		'1 screenshot'
	])
		expect(html).toContain(value);
	expect(html).not.toContain('example.org');
});
test('zero-step plans omit the meter and empty data differs from unavailable', () => {
	expect(page([{ ...plan, total: 0, done: 0, state: 'done' }])).not.toContain('0 of 0');
	expect(page([])).toContain('No plans yet');
	expect(page(null)).toContain('Plans unavailable');
});

test('plan detail uses shared steps and shows each authorized image once', async () => {
	const { default: Detail } =
		await import('../../src/components/projects-sessions/hub-home/HubHomePlanDetail.svelte');
	const detail = {
		...plan,
		total: 2,
		steps: [
			{ id: '1', title: 'Reviewed', done: true },
			{ id: '2', title: 'Verify', done: false }
		]
	};
	const assigned = { ...view.agents![0], name: detail.project!, itemId: '2' };
	const show = (agents: typeof view.agents) =>
		render(Detail, { props: { plan: detail, close: vi.fn(), agents, discuss: vi.fn() } }).body;
	expect(show(null)).not.toContain('Discuss');
	expect(show([view.agents![0], { ...assigned, itemId: null }])).not.toContain('Discuss');
	const { default: List } =
		await import('../../src/components/projects-sessions/hub-home/HubHomePlans.svelte');
	const list = (agents: (typeof assigned)[]) =>
		render(List, { props: { plans: [detail], agents, openPlan: vi.fn(), discuss: vi.fn() } }).body;
	for (const renderPlans of [show, list]) {
		for (const itemId of ['different', '1']) {
			expect(
				renderPlans([{ ...assigned, itemId }]),
				'Unrelated work must not open chat'
			).not.toContain('Discuss');
		}
		expect(renderPlans([{ ...assigned, state: 'offline' }])).not.toContain('Discuss');
		expect(renderPlans([{ ...assigned, name: 'Renamed', itemId: detail.id }])).toContain('Discuss');
		expect(renderPlans([assigned])).toContain('Discuss');
	}
	const html = show([view.agents![0], assigned]);
	expect(html).toContain('Discuss');
	expect(html).toContain('1 of 2 steps done');
	expect(html).toContain('Reviewed');
	expect(html).toContain('Verify');
	expect(html.match(/<img /g)).toHaveLength(1);
	expect(html).toContain('Open screenshot: Page');
	expect(page([plan])).toContain('data-tone="warn"');
});

test('malformed, credentialed and plain links never become screenshot previews', async () => {
	const { planPictures } = await import('../../src/lib/projects-sessions/hub-home/PlansFactory');
	const links = [
		{ ...link, url: 'invalid' },
		{ ...link, url: 'https://user@example.org/test.png' },
		{ ...link, kind: 'link' as const },
		{ label: 'Explicit', url: 'https://example.org/path.JPG?version=2' }
	];
	expect(
		planPictures({ ...plan, planning: { promotions: [], artifacts: { design: { links } } } })
	).toEqual([links[3]]);
});
