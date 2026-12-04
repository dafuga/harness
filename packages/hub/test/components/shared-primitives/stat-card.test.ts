import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatCard from '../../../src/components/shared-primitives/StatCard.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatCard shows its status, value and caption', () => {
	const { body } = render(StatCard, {
		props: { status: 'Blocked', value: '4', caption: '2 waiting on you' } as never
	});
	expect(visibleText(body)).toBe('Blocked 4 2 waiting on you');
});

test('StatCard shows its label, value and caption for the Quota tile', () => {
	const { body } = render(StatCard, {
		props: { label: 'Quota', value: '95%', caption: 'Resets 21:00' } as never
	});
	expect(visibleText(body)).toBe('Quota 95% Resets 21:00');
});
