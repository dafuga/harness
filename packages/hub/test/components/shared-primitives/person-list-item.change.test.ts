import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PersonListItem, {
	example
} from '../../../src/components/shared-primitives/PersonListItem.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** Caller-owned adornment rendered in the name line. */
const pendingAdornment = (text: string) =>
	createRawSnippet(() => ({ render: () => `<span>${text}</span>` }));

test('PersonListItem renders its design example rows', () => {
	const { body } = render(PersonListItem, { props: example });
	expect(visibleText(body)).toBe('Daniel Fugere Signed in with Google Owner');
});

test('PersonListItem places the name adornment after the name and before the detail', () => {
	const { body } = render(PersonListItem, {
		props: {
			name: 'Luis Ortega',
			detail: 'Invited 2 days ago',
			role: 'Viewer',
			nameAdornment: pendingAdornment('Pending')
		}
	});
	expect(visibleText(body)).toBe('Luis Ortega Pending Invited 2 days ago Viewer');
});
