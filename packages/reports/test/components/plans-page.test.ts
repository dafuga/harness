import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from 'svelte/server';
import { compile, preprocess } from 'svelte/compiler';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';
import { test, expect, vi } from 'vitest';
import { overviewWithMaps, view } from './hub-personal-workspace.fixture';
import { linkedMaps, planCards } from '../../src/lib/projects-sessions/hub-home/plansView';
import PlansPage from '../../src/components/projects-sessions/hub-home/PlansPage.svelte';
import type { HomeAgent, HomePlan } from '../../src/lib/projects-sessions/hub-home/hubHome.types';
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
function page(
	plans: HomePlan[] | null,
	agents: HomeAgent[] | null = null,
	maps?: Parameters<typeof overviewWithMaps>[0],
	state: { loading?: boolean; retry?: () => void } = {}
) {
	return render(PlansPage, {
		props: { plans, agents, overview: maps && overviewWithMaps(maps), open: vi.fn(), ...state }
	}).body;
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
		...view.agents![0],
		id: 'hub',
		name: 'Hub',
		state: 'working',
		itemId: plan.id,
		task: plan.title,
		machine: null,
		model: 'claude-opus-5-5',
		since: plan.updatedAt,
		question: null
	};
	const maps = overviewWithMaps([{ itemId: plan.id, title: plan.title, url: 'https://github.com/example/hub/issues/42' }]);
	const row = maps.projects[0].rows[0];
	row.state = 'running';
	row.model = 'Astra';
	const linked = linkedMaps(maps);
	const counts = new Map([[running.id, 2]]);
	const { cards } = planCards([running, plan], [owner], linked, counts);
	expect(cards.map((card) => card.reviewCount)).toEqual([2, undefined]);
	expect(cards[1].model).toBe(owner.model);
	expect(planCards([plan], [], linked).cards[0].model).toBe('Astra');
	row.state = 'finished';
	expect(planCards([plan], [], linkedMaps(maps)).cards[0].model).toBeUndefined();
	const html = page([running, plan], [owner]);
	expect(html).not.toContain('to review');
	for (const value of '1 waiting for you|Opus|Publish updates|Harness|Build the Hub|needs you|1 of 3|1 screenshot'.split(
		'|'
	))
		expect(html).toContain(value);
	expect(html).not.toContain('example.org');
	expect(html.indexOf('Publish updates')).toBeLessThan(html.indexOf('Build the Hub'));
	const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
	expect(text).toContain('Harness Opus 5.5 · needs you Build the Hub 1 of 3 steps 1 screenshot');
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
	expect(page(null)).toContain('This page could not load');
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
	const maps = [
		{ itemId: 'active-map', title: 'Ship Hub', url, progress },
		{ itemId: 'draft-map', title: 'Explore ideas', url, progress },
		{ itemId: 'unlinked-map', title: 'Standalone map', url, progress }
	];
	const base = { ...plan, planning: undefined, steps: [], total: 4, done: 1 };
	const html = page(
		[
			{ ...base, id: 'active-map', title: 'Ship Hub', state: 'in-progress' },
			{ ...base, id: 'draft-map', title: 'Explore ideas', state: 'draft' },
			{ ...base, id: 'ordinary-draft', title: 'Ordinary draft', state: 'draft' }
		],
		[],
		maps
	);
	const cards = [
		...html.matchAll(/<button[^>]*data-harness-component="plan-card"[\s\S]*?<\/button>/g)
	].map((m) => m[0]);
	expect(cards).toHaveLength(3);
	expect(cards[0]).toContain('data-part="PlanCard"');
	expect(cards[0]).toContain('aria-label="2 of 5 tickets done"');
	expect(cards[0]).toContain('2 of 5 tickets');
	expect(cards[0]).toContain('Wayfinder map');
	expect(cards[0]).not.toContain('data-field="step-progress"');
	const segs = [...cards[0].matchAll(/data-segment="([^"]+)"/g)].map((m) => m[1]);
	expect(segs).toEqual(['done', 'done', 'working', 'blocked', 'open']);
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
	const map = { itemId: 'm', title: 'Pending', url: 'https://github.com/example/hub/issues/99' };
	const html = page([{ ...plan, id: 'm', state: 'in-progress' }], [], [map]);
	expect(
		html.match(/<button[^>]*data-harness-component="plan-card"[\s\S]*?<\/button>/)![0]
	).toContain('Ticket counts unavailable');
	expect(html).not.toMatch(/data-field="(map|step)-progress"/);
});

test('PlansPage and PlanCard match Opus mock typography, spacing and token hooks', async () => {
	const css = async (f: string) => {
		const x = resolve(import.meta.dirname, '../../src/components/projects-sessions/hub-home', f);
		const pre = await preprocess(readFileSync(x, 'utf8'), [atomicComponents()], { filename: x });
		const out = compile(pre.code, { filename: x, generate: 'server' }).css?.code ?? '';
		return out.replace(/\/\*[\s\S]*?\*\//g, '');
	};
	const c = await css('PlanCard.svelte');
	const p = await css('PlansPage.svelte');
	const cardPats =
		'button\\.oh-group[^}]*gap:\\s*var\\(--hx-space-10\\)|button\\.oh-group[^}]*padding:\\s*var\\(--hx-space-16\\)|max-width:\\s*760px\\)[\\s\\S]*button\\.oh-group[^}]*padding:\\s*var\\(--hx-space-14\\)|\\.title[^}]*font-size:\\s*var\\(--hx-type-size-base\\)|\\.title[^}]*font-weight:\\s*var\\(--hx-style-weight-bold\\)|\\.title[^}]*line-height:\\s*var\\(--hx-style-leading-snug\\)|\\.meter(?:\\.svelte-\\w+)?\\s*\\{[^}]*gap:\\s*var\\(--hx-space-10\\)|\\.secondary[^{]*\\{[^}]*font-size:\\s*var\\(--hx-type-size-compact\\)|\\.secondary[^{]*\\{[^}]*line-height:\\s*var\\(--hx-style-leading-snug\\)|\\.track[^}]*min-width:\\s*0|\\.track[^}]*height:\\s*var\\(--hx-space-7\\)|\\.segment[^}]*height:\\s*var\\(--hx-space-8\\)|\\.meter-text[^}]*white-space:\\s*nowrap|\\.meter-text[^}]*font-variant-numeric:\\s*var\\(--hx-style-numeric-tabular\\)|\\.metadata[^}]*line-height:\\s*var\\(--hx-style-leading-normal\\)|data-segment=.you.[^}]*background:\\s*var\\(--oh-warn, var\\(--hx-color-warning\\)\\)';
	const pagePats =
		'\\.summary[^}]*font-size:\\s*var\\(--hx-type-size-compact\\)|\\.summary[^}]*line-height:\\s*var\\(--hx-style-leading-snug\\)|\\.cards[^}]*gap:\\s*var\\(--hx-space-18\\)|max-width:\\s*760px\\)[\\s\\S]*\\.cards[^}]*gap:\\s*var\\(--hx-space-14\\)';
	for (const r of cardPats.split('|')) expect(c).toMatch(new RegExp(r));
	for (const r of pagePats.split('|')) expect(p).toMatch(new RegExp(r));
	expect(c + p).not.toMatch(/#[0-9a-f]{3,8}\b/i);
	expect(page([plan], [])).toMatch(
		/class="summary[^"]*"[^>]*>[\s\S]*class="title[^"]*"[^>]*>Build the Hub<\/strong>[\s\S]*class="meter-text[^"]*"[^>]*>1 of 3 steps<\/span>/
	);
	expect(page([])).toMatch(/data-kind="empty"[^>]*>[\s\S]*No plans yet/);
	expect(page([])).toContain('Tell an agent what should be true at the end.');
	expect(page(null)).toMatch(/data-kind="error"[^>]*>[\s\S]*This page could not load/);
	expect(page(null)).toContain('The main Mac is not answering. Your tasks are safe.');
	expect(page(null)).not.toContain('Try again');
	expect(page(null, null, undefined, { retry: vi.fn() })).toContain('Try again');
	const loading = page(null, null, undefined, { loading: true });
	expect(loading).toContain('aria-busy="true"');
	expect(loading).toContain('Loading…');
	expect(loading.match(/class="plans-skel-card/g)).toHaveLength(6);
	expect(loading).not.toContain('This page could not load');
	const queued = page([{ ...plan, state: 'approved', planning: undefined }], []);
	expect(queued).toContain('queued');
	expect(queued).toContain('data-tone="neutral"');
	expect(queued).not.toContain('approved');
	expect(page([{ ...plan, prototypeReady: true, commentCount: 2 }], [])).toContain(
		'1 screenshot · prototype ready · 2 comments'
	);
});
