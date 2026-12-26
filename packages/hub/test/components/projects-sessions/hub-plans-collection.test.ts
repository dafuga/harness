import { expect, test, vi } from 'vitest';
import { collection } from '../../../../engine/src/lib/development-tooling/collection';
import { render } from 'svelte/server';
import HubPlansCollection from '../../../src/components/projects-sessions/HubPlansCollection.svelte';
import {
	plansCollection,
	workspaceReader,
	visiblePlans
} from '../../../src/components/projects-sessions/HubPlansCollection.model';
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
	const owner = workspaceReader('a', 'a')!;
	const page = (plans: HomePlan[] | null, loading = false, reader: typeof owner | null = owner) =>
		render(HubPlansCollection, { props: { reader, plans, loading, openPlan, refresh, agents: [] } })
			.body;
	const html = page([record]);
	expect(html).toContain('data-query="plans"');
	expect(html).not.toContain('data-factory');
	for (const denied of [
		null,
		workspaceReader('b', 'a'),
		{ ...owner, workspace: 'other' },
		{ ...owner, grants: ['plans:read'] }
	]) {
		expect(page([record], false, denied)).not.toContain('Live record');
		expect(() => visiblePlans(denied, [record])).toThrow('Read denied');
	}
	const extra = { ...record, privateNotes: 'secret' };
	expect(visiblePlans(owner, [extra])).toEqual([record]);
	const spec = structuredClone(plansCollection.spec);
	delete spec.permissions.fields.title;
	expect(() => collection(spec, spec.query.inputs)).toThrow();
	expect(() =>
		collection({ ...plansCollection.spec, factory: 'Arbitrary' }, spec.query.inputs)
	).toThrow();
	expect(() =>
		collection(
			{
				...plansCollection.spec,
				permissions: { ...plansCollection.spec.permissions, write: ['title'] }
			},
			spec.query.inputs
		)
	).toThrow();
	expect(html).toContain('data-part="PlanCard"');
	expect(html).toContain('Live record');
	expect(html).toContain('1 plan · 1 waiting for you');
	expect(html).toContain('1 of 4 steps');
	expect(page([])).toContain('No plans yet');
	expect(page(null)).toContain('Try again');
	const pending = page([record], true);
	expect(pending).not.toContain('Live record');
	expect(pending).toContain('aria-busy="true"');
	expect(pending).toMatch(/class="plans-skel[^"]*"[^>]*aria-hidden="true"/);
	expect(pending.match(/class="plans-skel-card\b/g)).toHaveLength(6);
	expect(html).not.toMatch(/plans-skel-card|aria-busy="true"/);
	expect(page(null, true)).toContain('Loading…');
	const binding = plansCollection.bind({
		items: { PlanCard: 1 },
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
