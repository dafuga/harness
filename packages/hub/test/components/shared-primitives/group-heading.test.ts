import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import GroupHeading, {
	example
} from '../../../src/components/shared-primitives/GroupHeading.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('GroupHeading shows its design', () => {
	const { body } = render(GroupHeading, { props: example });
	expect(visibleText(body)).toBe('Work 7 · 2 due now');
});

test('GroupHeading shows a second group with its own name and count', () => {
	const { body } = render(GroupHeading, { props: { name: 'Personal', count: '4' } });
	expect(visibleText(body)).toBe('Personal 4');
});
