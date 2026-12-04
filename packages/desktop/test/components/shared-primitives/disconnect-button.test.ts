import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DisconnectButton from '../../../src/components/shared-primitives/DisconnectButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DisconnectButton shows its design', () => {
	const { body } = render(DisconnectButton, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
