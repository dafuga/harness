import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusFilterChip from '../../../src/components/shared-primitives/StatusFilterChip.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('outlined toggle shows its label while it is off', () => {
	const { body } = render(StatusFilterChip, {
		props: { label: 'Show done', count: '', variant: 'outlined', pressed: false }
	});
	expect(visibleText(body)).toBe('Show done');
	expect(body).toContain('status-filter-chip-outlined');
	expect(body).toContain('aria-pressed="false"');
});

test('outlined toggle shows a different label and count while it is on', () => {
	const { body } = render(StatusFilterChip, {
		props: { label: 'Show archived', count: '4', variant: 'outlined', pressed: true }
	});
	expect(visibleText(body)).toBe('Show archived 4');
	expect(body).toContain('aria-pressed="true"');
});

test('StatusFilterChip without the new props keeps its filled look and no toggle state', () => {
	const { body } = render(StatusFilterChip, { props: { label: 'All', count: '5' } });
	expect(body).not.toContain('status-filter-chip-outlined');
	expect(body).not.toContain('aria-pressed');
});
