import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DueTimeBadge from '../../../src/components/shared-primitives/DueTimeBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DueTimeBadge shows the due text it is given', () => {
	const soon = render(DueTimeBadge, { props: { text: 'in 25m' } });
	expect(visibleText(soon.body)).toBe('in 25m');

	const late = render(DueTimeBadge, { props: { text: 'overdue 20m' } });
	expect(visibleText(late.body)).toBe('overdue 20m');
});
