import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatCard, { example } from '../../../src/components/shared-primitives/StatCard.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatCard shows its status, value and caption, and a label when given', () => {
	const blocked = render(StatCard, { props: example });
	expect(visibleText(blocked.body)).toBe('Blocked 4 2 waiting on you');

	const quota = render(StatCard, {
		props: { label: 'Quota', value: '95%', caption: 'Resets 21:00' }
	});
	expect(visibleText(quota.body)).toBe('Quota 95% Resets 21:00');
});
