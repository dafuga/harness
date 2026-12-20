import { render } from 'svelte/server';
import { test, expect, vi } from 'vitest';
import { view } from './hub-personal-workspace.fixture';
import PlansPage from '../../src/components/projects-sessions/hub-home/PlansPage.svelte';
import type { HomeAgent, HomePlan } from '../../src/lib/projects-sessions/hub-home/hubHome.types';
import type { MapSummary } from '../../src/lib/projects-sessions/hub-home/PlansFactory';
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
function page(plans: HomePlan[] | null, agents: HomeAgent[] | null = null) {
	return render(PlansPage, { props: { plans, agents, open: vi.fn() } }).body;
}
test('review count, progress and unique screenshots come from published plans', () => {
	const running: HomePlan = {
		...plan,
		id: 'running',
		title: 'Publish updates',
		state: 'in-progress',
		project: null,
		planning: undefined,
		total: 0,
		done: 0
	};
	const owner: HomeAgent = {
		id: 'hub',
		name: 'Hub',
		state: 'working',
		sessions: 1,
		tasks: [],
		subAgents: { sessions: 0, tasks: [] },
		itemId: plan.id,
		task: plan.title,
		machine: null,
		model: 'Opus',
		since: plan.updatedAt,
		question: null,
		messages: []
	};
	const html = page([running, plan], [owner]);
	for (const value of [
		'1 waiting for you',
		'Opus',
		'Publish updates',
		'Harness',
		'Build the Hub',
		'needs you',
		'1 of 3',
		'1 screenshot'
	])
		expect(html).toContain(value);
	expect(html).not.toContain('example.org');
	expect(html.indexOf('Publish updates')).toBeLessThan(html.indexOf('Build the Hub'));
	const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
	expect(text).toContain('Harness Opus · needs you Build the Hub 1 of 3 steps 1 screenshot');
	expect(text).toContain('running Publish updates');
	expect(text).not.toContain('· running');
	expect(page([plan])).not.toContain('Harness ·');
	expect(page([{ ...plan, project: null }], [owner])).not.toContain('· Opus');
	expect(html).toContain('data-field="project"');
	expect(html).toContain('data-field="step-progress"');
	expect(html).toMatch(/width:\s*33\.33/);
	expect(html).not.toContain('data-complete');
	expect(page([plan])).not.toContain('· needs you');
});
test('zero-step plans omit the meter and empty data differs from unavailable', () => {
	expect(page([{ ...plan, total: 0, done: 0, state: 'done' }])).not.toContain('0 of 0');
	const next = page([{ ...plan, steps: [{ id: 's1', title: 'Update components', done: false }] }]);
	expect(next).not.toContain('Update components');
	expect(next).toContain('1 screenshot');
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
	expect(html).toContain('Open image: Page');
	expect(html).toContain('data-part="ImageCard"');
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

test('linked Wayfinder maps use segmented bars when active and omit bars when draft', () => {
	const progress = {
		total: 5,
		done: 2,
		working: 1,
		blocked: 1,
		checkedAt: '2026-12-20T10:00:00Z',
		error: null,
		failedAt: null
	};
	const url = 'https://github.com/example/hub/issues/42';
	const maps = new Map<string, MapSummary>([
		['active-map', { itemId: 'active-map', title: 'Ship Hub', url, progress }],
		['draft-map', { itemId: 'draft-map', title: 'Explore ideas', url, progress }],
		['unlinked-map', { itemId: 'unlinked-map', title: 'Standalone map', url, progress }]
	]);
	const base = { ...plan, planning: undefined, steps: [], total: 4, done: 1 };
	const html = render(PlansPage, {
		props: {
			plans: [
				{ ...base, id: 'active-map', title: 'Ship Hub', state: 'in-progress' },
				{ ...base, id: 'draft-map', title: 'Explore ideas', state: 'draft' },
				{ ...base, id: 'ordinary-draft', title: 'Ordinary draft', state: 'draft' }
			],
			agents: [],
			maps,
			open: vi.fn()
		}
	}).body;
	const cards = [
		...html.matchAll(/<button[^>]*data-harness-component="plan-card"[\s\S]*?<\/button>/g)
	].map((match) => match[0]);
	expect(cards).toHaveLength(3);
	expect(cards[0]).toContain('data-part="PlanCard"');
	expect(cards[0]).toContain('aria-label="2 of 5 tickets done"');
	expect(cards[0]).toContain('2 of 5 tickets');
	expect(cards[0]).toContain('Wayfinder map');
	expect(cards[0]).not.toContain('data-field="step-progress"');
	expect([...cards[0].matchAll(/data-segment="([^"]+)"/g)].map((m) => m[1])).toEqual([
		'done',
		'done',
		'working',
		'blocked',
		'open'
	]);
	expect(cards[1]).toContain('Map with 5 tickets, waiting for you');
	expect(cards[1]).not.toMatch(/data-field="(map|step)-progress"/);
	expect(cards[2]).toContain('data-field="step-progress"');
	expect(cards[2]).toContain('1 of 4 steps');
	expect(html).not.toContain('data-part="WayfinderMap"');
	expect(html).not.toContain('data-harness-component="wayfinder-map"');
	expect(html).not.toContain('Standalone map');
	expect(html).not.toContain(url);
	expect(html.toLowerCase()).not.toContain('feedback');
});

test('active linked map with unavailable counts omits progress bar', () => {
	const map: MapSummary = {
		itemId: 'missing-counts',
		title: 'Pending map',
		url: 'https://github.com/example/hub/issues/99'
	};
	const html = render(PlansPage, {
		props: {
			plans: [{ ...plan, id: 'missing-counts', title: 'Pending map', state: 'in-progress' }],
			agents: [],
			maps: new Map([[map.itemId, map]]),
			open: vi.fn()
		}
	}).body;
	const card = html.match(/<button[^>]*data-harness-component="plan-card"[\s\S]*?<\/button>/)![0];
	expect(card).toContain('Ticket counts unavailable');
	expect(card).not.toMatch(/data-field="(map|step)-progress"/);
});
