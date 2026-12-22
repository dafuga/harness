import { expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import HubPlansCollection from '../../../src/components/projects-sessions/HubPlansCollection.svelte';
import { plansCollection } from '../../../src/lib/projects-sessions/hubPlansCollection';
import type { HomePlan } from '$reports/lib/projects-sessions/hub-home/hubHome.types';

test('the engine reads the current workspace and keeps page actions local', () => {
	const openPlan = vi.fn(),
		refresh = vi.fn();
	const record: HomePlan = {
		id: 'one',
		project: 'Workspace',
		title: 'Live record',
		state: 'in-review',
		updatedAt: '2026-12-22',
		total: 4,
		done: 1,
		steps: []
	};
	const page = (plans: HomePlan[] | null, loading = false) =>
		render(HubPlansCollection, { props: { plans, loading, openPlan, refresh, agents: [] } }).body;
	const html = page([record]);
	expect(html).toContain('data-factory="PlansFactory"');
	expect(html).toContain('data-part="ItemCard"');
	expect(html).toContain('Live record');
	expect(html).toContain('1 plan · 1 waiting for you');
	expect(html).toContain('1 of 4 steps');
	expect(page([])).toContain('No plans yet');
	expect(page(null)).toContain('Try again');
	expect(page([record], true)).not.toContain('Live record');
	expect(page(null, true)).toContain('Loading…');
	const binding = plansCollection.bind({
		items: { ItemCard: 1 },
		messages: { EmptyMessage: 2 },
		open: { openPlan },
		retry: { refresh }
	});
	binding.open(record.id);
	binding.retry?.();
	expect(openPlan).toHaveBeenCalledWith('one');
	expect(refresh).toHaveBeenCalledTimes(1);
	expect(() => plansCollection.bind({ items: {}, messages: {}, open: {}, retry: {} })).toThrow(
		'Unregistered'
	);
});
