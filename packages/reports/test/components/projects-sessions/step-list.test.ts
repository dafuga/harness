import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubHomePlans from '../../../src/components/projects-sessions/hub-home/HubHomePlans.svelte';
import HubHomePlanDetail from '../../../src/components/projects-sessions/hub-home/HubHomePlanDetail.svelte';
import type { HomePlan } from '../../../src/lib/projects-sessions/hub-home/hubHome.types';

const plan: HomePlan = {
	id: 'release',
	title: 'Release checklist',
	project: 'Hub',
	state: 'in-progress',
	updatedAt: '2026-12-19T12:00:00Z',
	total: 4,
	done: 2,
	steps: [
		{ id: 'a', title: 'Review scope', done: true },
		{ id: 'b', title: 'Prepare bundle', done: false },
		{ id: 'c', title: 'Check copy', done: true },
		{ id: 'd', title: 'Publish build', done: false }
	]
};

function cards(plans: HomePlan[] | null) {
	return render(HubHomePlans, { props: { plans, agents: [], discuss() {}, openPlan() {} } }).body;
}

test('plan preview caps the list at three while detail keeps every step in source order', () => {
	const preview = cards([plan]);
	expect(preview).toContain('Show 4 steps');
	expect(preview).not.toContain('Publish build');
	const { body } = render(HubHomePlanDetail, { props: { plan, close() {} } });
	expect(body).toContain('data-harness-component="detail-panel"');
	expect(body).toContain('data-panel-kind="plan"');
	expect(body).toContain('aria-label="Back"');
	expect(body).toContain('aria-label="Close"');
	expect(body).toContain('Hub · In progress');
	expect(body).toContain('2 of 4 complete');
	expect(body).toContain('In progress');
	for (const [html, expected] of [
		[preview, plan.steps.slice(0, 3)],
		[body, plan.steps]
	] as const) {
		const rows = [...html.matchAll(/<li\b[^>]*data-done="(true|false)"[^>]*>(.*?)<\/li>/gs)];
		expect(rows.map(([, done, copy]) => [done, copy.replace(/<[^>]*>/g, '').trim()])).toEqual(
			expected.map((step) => [String(step.done), step.title])
		);
	}
});

test('loading, empty and a plan without steps never substitute sample work', () => {
	expect(cards(null)).not.toContain('No plans are on the Tracker.');
	expect(cards([])).toContain('No plans are on the Tracker.');
	const empty = { ...plan, total: 0, done: 0, steps: [] };
	const { body } = render(HubHomePlanDetail, { props: { plan: empty, close() {} } });
	expect(body).toContain(plan.title);
	expect(body).not.toContain('aria-label="Plan steps"');
	expect(body).not.toContain('Review scope');
});
