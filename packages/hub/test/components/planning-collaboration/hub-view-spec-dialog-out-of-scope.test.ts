import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubViewSpecDialogOutOfScope from '../../../src/components/planning-collaboration/HubViewSpecDialogOutOfScope.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubViewSpecDialogOutOfScope shows its design', () => {
	const { body } = render(HubViewSpecDialogOutOfScope, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
