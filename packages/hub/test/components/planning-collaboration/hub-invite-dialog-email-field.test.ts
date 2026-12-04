import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubInviteDialogEmailField, {
	example
} from '../../../src/components/planning-collaboration/HubInviteDialogEmailField.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubInviteDialogEmailField shows its label and required marker for each set of props', () => {
	const design = render(HubInviteDialogEmailField, { props: example });
	expect(visibleText(design.body)).toBe('Email *');

	const other = render(HubInviteDialogEmailField, {
		props: { ...example, label: 'Work email', marker: '!' }
	});
	expect(visibleText(other.body)).toBe('Work email !');
});
