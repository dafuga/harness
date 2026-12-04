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

test('StatCard shows the status, value and caption of the design', () => {
	const { body } = render(StatCard, {
		props: { statusText: 'Blocked', label: '', value: '4', caption: '2 waiting on you' }
	});
	expect(visibleText(body)).toBe('Blocked 4 2 waiting on you');
});

test('StatCard shows a label, value and caption without a status', () => {
	const { body } = render(StatCard, {
		props: { label: 'Quota', value: '95%', caption: 'Resets 21:00' }
	});
	expect(visibleText(body)).toBe('Quota 95% Resets 21:00');
});
