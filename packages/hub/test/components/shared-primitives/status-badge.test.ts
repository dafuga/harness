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

test('StatusBadge shows the status word it is given', () => {
	const needsYou = render(StatusBadge, { props: { label: 'Needs you' } });
	expect(visibleText(needsYou.body)).toBe('Needs you');

	const overloaded = render(StatusBadge, { props: { label: 'Overloaded' } });
	expect(visibleText(overloaded.body)).toBe('Overloaded');
});
