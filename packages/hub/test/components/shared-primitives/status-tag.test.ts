import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusTag from '../../../src/components/shared-primitives/StatusTag.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatusTag shows the status text it is given', () => {
	const first = render(StatusTag, { props: { text: 'Needs you' } });
	expect(visibleText(first.body)).toBe('Needs you');

	const second = render(StatusTag, { props: { text: 'Laptop overloaded' } });
	expect(visibleText(second.body)).toBe('Laptop overloaded');
});
