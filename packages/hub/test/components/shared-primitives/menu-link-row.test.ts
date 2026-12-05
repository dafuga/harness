import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import MenuLinkRow, { example } from '../../../src/components/shared-primitives/MenuLinkRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('MenuLinkRow shows the visible text of each set of props', () => {
	const projects = render(MenuLinkRow, { props: example });
	expect(visibleText(projects.body)).toBe('Projects');

	const devices = render(MenuLinkRow, {
		props: { ...example, label: 'Devices', href: '#devices' }
	});
	expect(visibleText(devices.body)).toBe('Devices');
});
