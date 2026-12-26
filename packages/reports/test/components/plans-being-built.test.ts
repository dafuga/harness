import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import BuildProgress from '../../src/components/projects-sessions/hub-home/BuildProgress.svelte';
import PlansBeingBuilt from '../../src/components/projects-sessions/hub-home/PlansBeingBuilt.svelte';
import { plansBeingBuilt } from '../../src/lib/projects-sessions/hub-home/projectOverviewData';
import type { HomePlan } from '../../src/lib/projects-sessions/hub-home/hubHome.types';

const plan = (id: string, extra: Partial<HomePlan> = {}): HomePlan => ({
	id,
	title: 'Plan ' + id,
	project: 'harness',
	state: 'in-progress',
	updatedAt: '2026-12-20T12:00:00Z',
	total: 3,
	done: 2,
	steps: [],
	...extra
});

test('only the project own plans in progress are listed, with the share of steps done', () => {
	const rows = plansBeingBuilt(
		[
			plan('a'),
			plan('b', { total: 0, done: 0 }),
			plan('other', { project: 'marlin' }),
			plan('none', { project: null }),
			plan('draft', { state: 'draft' }),
			plan('done', { state: 'done' })
		],
		'Harness'
	);
	expect(rows).toEqual([
		{ id: 'a', title: 'Plan a', quietLine: '67% of the work done' },
		{ id: 'b', title: 'Plan b', quietLine: 'No steps listed yet' }
	]);
	expect(plansBeingBuilt(null, 'Harness')).toEqual([]);
});

test('the list shows four plans, offers the rest, and disappears when empty', () => {
	const plans = plansBeingBuilt(
		['a', 'b', 'c', 'd', 'e'].map((id) => plan(id)),
		'Harness'
	);
	const html = render(PlansBeingBuilt, { props: { plans } }).body;
	expect(html).toContain('5 in progress');
	expect(html).toContain('Show all 5');
	expect(html).toContain('Plan d');
	expect(html).not.toContain('Plan e');
	expect(render(PlansBeingBuilt, { props: { plans: plans.slice(0, 4) } }).body).not.toContain(
		'Show all'
	);
	expect(render(PlansBeingBuilt, { props: { plans: [] } }).body).not.toContain('Plans being built');
});

test('the project bar counts the parts the app uses; the inline line keeps built', () => {
	const data = {
		title: 'Harness Hub',
		percent: 100,
		builtCount: 112,
		totalCount: 112,
		usedCount: 105,
		matchPercent: 76
	};
	const card = render(BuildProgress, { props: { data } }).body;
	expect(card).toContain('Harness Hub: 94% used by the app');
	expect(card).toContain('aria-valuenow="94"');
	expect(card).toContain('105 of 112 pages, components and factories are used by the real app.');
	expect(card).not.toContain('like the prototype');
	expect(render(BuildProgress, { props: { data, variant: 'inline' } }).body).toContain(
		'100% built'
	);
});
