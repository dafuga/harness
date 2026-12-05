import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TouchIDConfirmButton from '../../../src/components/shared-primitives/TouchIDConfirmButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TouchIDConfirmButton shows its design', () => {
	const first = render(TouchIDConfirmButton, { props: { label: 'Confirm with Touch ID' } });
	expect(visibleText(first.body)).toBe('Confirm with Touch ID');

	const second = render(TouchIDConfirmButton, {
		props: { label: 'Approve sign-in with Touch ID' }
	});
	expect(visibleText(second.body)).toBe('Approve sign-in with Touch ID');
});
