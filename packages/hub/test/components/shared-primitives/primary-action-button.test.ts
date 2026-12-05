import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PrimaryActionButton, {
	example
} from '../../../src/components/shared-primitives/PrimaryActionButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PrimaryActionButton shows the example label', () => {
	const { body } = render(PrimaryActionButton, { props: example });
	expect(visibleText(body)).toBe('Invite someone');
});

test('PrimaryActionButton shows a different label from its props', () => {
	const { body } = render(PrimaryActionButton, { props: { label: 'Add a member' } });
	expect(visibleText(body)).toBe('Add a member');
});
