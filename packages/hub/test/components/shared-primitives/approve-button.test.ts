import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ApproveButton from '../../../src/components/shared-primitives/ApproveButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ApproveButton shows the label it is given', () => {
	const { body } = render(ApproveButton, {
		props: { label: 'Approve with Touch ID', disabled: true, onApprove: () => {} }
	});
	expect(visibleText(body)).toBe('Approve with Touch ID');

	const other = render(ApproveButton, {
		props: { label: 'Approve with passkey', disabled: false, onApprove: () => {} }
	});
	expect(visibleText(other.body)).toBe('Approve with passkey');
});
