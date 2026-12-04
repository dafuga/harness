import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PendingRequestList from '../../../src/components/shared-primitives/PendingRequestList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PendingRequestList shows each row with its title, detail and time', () => {
	const { body } = render(PendingRequestList, {
		props: {
			rows: [
				{
					title: 'Sign in to github.com',
					detail: 'Atlas-Mac, tracker item TRK-2041, needs a verification code',
					time: '42s'
				},
				{ title: 'Open AWS console', detail: 'dcnuc3, approval only', time: '180s' },
				{
					title: 'Import 14 passwords from Chrome',
					detail: 'Waiting for confirmation',
					time: '95s'
				}
			]
		}
	});
	expect(visibleText(body)).toBe(
		'Sign in to github.com Atlas-Mac, tracker item TRK-2041, needs a verification code 42s Open AWS console dcnuc3, approval only 180s Import 14 passwords from Chrome Waiting for confirmation 95s'
	);
});

test('PendingRequestList renders a different set of rows from its props', () => {
	const { body } = render(PendingRequestList, {
		props: {
			rows: [
				{
					title: 'Approve deploy to preprod',
					detail: 'ckf9bq, needs a second reviewer',
					time: '7s'
				},
				{ title: 'Rotate QA token', detail: 'nuc-2, secret pending', time: '300s' },
				{ title: 'Pair phone', detail: 'Waiting for the phone', time: '12s' }
			]
		}
	});
	expect(visibleText(body)).toBe(
		'Approve deploy to preprod ckf9bq, needs a second reviewer 7s Rotate QA token nuc-2, secret pending 300s Pair phone Waiting for the phone 12s'
	);
});
