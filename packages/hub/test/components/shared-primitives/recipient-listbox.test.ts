import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import RecipientListbox from '../../../src/components/shared-primitives/RecipientListbox.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('RecipientListbox shows the recipient the message is addressed to', () => {
	const first = render(RecipientListbox, { props: { label: 'Chief of Staff' } });
	const second = render(RecipientListbox, { props: { label: 'Operations lead' } });
	expect(visibleText(first.body)).toBe('Chief of Staff');
	expect(visibleText(second.body)).toBe('Operations lead');
});
