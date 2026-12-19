import { render } from 'svelte/server';
import { test, expect, vi } from 'vitest';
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
