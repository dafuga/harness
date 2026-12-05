import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewDeviceAccessDialogRequestDetails, {
	example
} from '../../../src/components/planning-collaboration/NewDeviceAccessDialogRequestDetails.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewDeviceAccessDialogRequestDetails shows its design rows', () => {
	const { body } = render(NewDeviceAccessDialogRequestDetails, { props: example });
	expect(visibleText(body)).toBe(
		'Account Personal account Name it gave itself harbor-mbp-2 Platform macOS 26.1, MacBook Pro Requested 23:58 from Lisbon, PT'
	);
});

test('NewDeviceAccessDialogRequestDetails shows whatever rows it is given', () => {
	const { body } = render(NewDeviceAccessDialogRequestDetails, {
		props: {
			rows: [
				{ label: 'Account', value: 'Team account' },
				{ label: 'Name it gave itself', value: 'ci-runner-7' }
			]
		}
	});
	expect(visibleText(body)).toBe('Account Team account Name it gave itself ci-runner-7');
});
