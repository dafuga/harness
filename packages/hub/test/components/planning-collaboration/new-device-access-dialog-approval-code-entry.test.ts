import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewDeviceAccessDialogApprovalCodeEntry from '../../../src/components/planning-collaboration/NewDeviceAccessDialogApprovalCodeEntry.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewDeviceAccessDialogApprovalCodeEntry shows its design', () => {
	const { body } = render(NewDeviceAccessDialogApprovalCodeEntry, {
		props: {
			label: 'Type the code shown on the new device',
			fieldName: 'Type the code shown on the new device Type the code shown on the new device',
			helper: 'Only approve if you just signed in on that device.'
		}
	});
	expect(body.match(/<input /g)).toHaveLength(1);
	expect(visibleText(body)).toBe(
		'Type the code shown on the new device Only approve if you just signed in on that device.'
	);
});

test('NewDeviceAccessDialogApprovalCodeEntry renders other supplied text', () => {
	const { body } = render(NewDeviceAccessDialogApprovalCodeEntry, {
		props: {
			label: 'Enter the code from the other device',
			fieldName: 'Enter the code from the other device',
			helper: 'Approve only if you signed in on the other device.'
		}
	});
	expect(body.match(/<input /g)).toHaveLength(1);
	expect(visibleText(body)).toBe(
		'Enter the code from the other device Approve only if you signed in on the other device.'
	);
});
