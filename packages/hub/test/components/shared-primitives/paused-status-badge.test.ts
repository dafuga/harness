import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PausedStatusBadge, {
	example
} from '../../../src/components/shared-primitives/PausedStatusBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PausedStatusBadge shows its design', () => {
	const { body } = render(PausedStatusBadge, { props: example });
	expect(visibleText(body)).toBe('Paused');
});

test('PausedStatusBadge shows the text it is given', () => {
	const { body } = render(PausedStatusBadge, { props: { text: 'Paused by owner' } });
	expect(visibleText(body)).toBe('Paused by owner');
});
