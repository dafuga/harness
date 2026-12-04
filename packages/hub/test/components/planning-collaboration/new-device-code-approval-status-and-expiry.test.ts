import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewDeviceCodeApprovalStatusAndExpiry from '../../../src/components/planning-collaboration/NewDeviceCodeApprovalStatusAndExpiry.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewDeviceCodeApprovalStatusAndExpiry shows its design', () => {
	const first = render(NewDeviceCodeApprovalStatusAndExpiry, {
		props: {
			statusText: 'Waiting for approval from a trusted device…',
			countdownText: 'Code expires in 4:32'
		}
	});
	expect(visibleText(first.body)).toBe(
		'Waiting for approval from a trusted device… Code expires in 4:32'
	);

	const second = render(NewDeviceCodeApprovalStatusAndExpiry, {
		props: {
			statusText: 'Still waiting for approval from a trusted device…',
			countdownText: 'Code expires in 0:59'
		}
	});
	expect(visibleText(second.body)).toBe(
		'Still waiting for approval from a trusted device… Code expires in 0:59'
	);
});
