import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusBadge, { example } from '../../../src/components/shared-primitives/StatusBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const PLAN_VARIANTS = ['in-review', 'in-progress', 'approved', 'draft', 'done'] as const;

test('StatusBadge shows its status text from the example props and from a second set', () => {
	const live = render(StatusBadge, { props: example });
	expect(visibleText(live.body)).toBe('live');

	const idle = render(StatusBadge, { props: { text: 'idle 6 min' } });
	expect(visibleText(idle.body)).toBe('idle 6 min');
});

test('StatusBadge without a variant keeps the green status dot', () => {
	const live = render(StatusBadge, { props: { text: 'live' } });
	expect(live.body).toMatch(/class="status-badge-dot[ "]/);
	expect(live.body).not.toContain('data-status-variant');
	expect(live.body).not.toContain('status-badge-plan');
});

test.each(PLAN_VARIANTS)('StatusBadge %s variant shows only caller text with no dot', (variant) => {
	const out = render(StatusBadge, { props: { text: 'Hub home redesign', variant } });
	expect(visibleText(out.body)).toBe('Hub home redesign');
	expect(out.body).toContain(`data-status-variant="${variant}"`);
	expect(out.body).toContain(`status-badge-${variant}`);
	expect(out.body).toContain('status-badge-plan');
	expect(out.body).not.toContain('status-badge-dot');
});

test('StatusBadge In review plan variant renders the caller text as a plain status chip', () => {
	const out = render(StatusBadge, { props: { text: 'In review', variant: 'in-review' } });
	expect(out.body).toContain('data-harness-component="status-badge"');
	expect(visibleText(out.body)).toBe('In review');
	expect(out.body).not.toContain('aria-hidden="true"');
});
