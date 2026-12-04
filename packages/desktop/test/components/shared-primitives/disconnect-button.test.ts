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
	const first = render(DisconnectButton, { props: { label: 'Disconnect' } });
	expect(visibleText(first.body)).toBe('Disconnect');

	const second = render(DisconnectButton, { props: { label: 'Disconnect this phone' } });
	expect(visibleText(second.body)).toBe('Disconnect this phone');
});
