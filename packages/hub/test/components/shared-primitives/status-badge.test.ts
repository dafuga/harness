import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusBadge from '../../../src/components/shared-primitives/StatusBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatusBadge shows the status label it is given', () => {
	const { body } = render(StatusBadge, { props: { label: 'Needs you' } });
	expect(visibleText(body)).toBe('Needs you');
});

test('StatusBadge shows a different label and tone from its own props', () => {
	const { body } = render(StatusBadge, { props: { label: 'Fine', tone: 'success' } });
	expect(visibleText(body)).toBe('Fine');
	expect(body).toContain('data-tone="success"');
});
