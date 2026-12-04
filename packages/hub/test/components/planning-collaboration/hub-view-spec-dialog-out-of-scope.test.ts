import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubViewSpecDialogOutOfScope, {
	example
} from '../../../src/components/planning-collaboration/HubViewSpecDialogOutOfScope.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubViewSpecDialogOutOfScope shows its title and each excluded item', () => {
	const design = render(HubViewSpecDialogOutOfScope, { props: example });
	expect(visibleText(design.body)).toBe('Out of scope Email and SMS Quiet hours');

	const other = render(HubViewSpecDialogOutOfScope, {
		props: { title: 'Not in this release', rows: [{ text: 'Push alerts' }] }
	});
	expect(visibleText(other.body)).toBe('Not in this release Push alerts');
});
