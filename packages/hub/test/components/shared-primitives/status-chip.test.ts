import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusChip from '../../../src/components/shared-primitives/StatusChip.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatusChip shows the label it is given', () => {
	const first = render(StatusChip, { props: { label: 'Laptop overloaded' } });
	const second = render(StatusChip, { props: { label: '3 need you' } });
	expect(visibleText(first.body)).toBe('Laptop overloaded');
	expect(visibleText(second.body)).toBe('3 need you');
});
