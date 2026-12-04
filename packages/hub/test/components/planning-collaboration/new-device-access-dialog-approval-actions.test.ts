import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewDeviceAccessDialogApprovalActions from '../../../src/components/planning-collaboration/NewDeviceAccessDialogApprovalActions.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewDeviceAccessDialogApprovalActions shows its design', () => {
	const { body } = render(NewDeviceAccessDialogApprovalActions, {
		props: { denyLabel: 'Deny', confirmLabel: 'Confirm with Touch ID' }
	});
	expect(visibleText(body)).toBe('Deny Confirm with Touch ID');
});

test('NewDeviceAccessDialogApprovalActions takes its labels from props', () => {
	const { body } = render(NewDeviceAccessDialogApprovalActions, {
		props: { denyLabel: 'Decline', confirmLabel: 'Approve with Touch ID' }
	});
	expect(visibleText(body)).toBe('Decline Approve with Touch ID');
});
