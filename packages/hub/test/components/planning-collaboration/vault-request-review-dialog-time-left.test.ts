import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultRequestReviewDialogTimeLeft from '../../../src/components/planning-collaboration/VaultRequestReviewDialogTimeLeft.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('VaultRequestReviewDialogTimeLeft shows its label and countdown from props', () => {
	const first = render(VaultRequestReviewDialogTimeLeft, {
		props: { label: 'Time left', value: '42s' }
	});
	expect(visibleText(first.body)).toBe('Time left 42s');

	const second = render(VaultRequestReviewDialogTimeLeft, {
		props: { label: 'Expires in', value: '3m 10s' }
	});
	expect(visibleText(second.body)).toBe('Expires in 3m 10s');
});
