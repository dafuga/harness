import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultRequestsPendingRequests from '../../../src/components/planning-collaboration/VaultRequestsPendingRequests.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('VaultRequestsPendingRequests shows the design requests', () => {
	const { body } = render(VaultRequestsPendingRequests, {
		props: {
			heading: 'Pending requests',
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
		'Pending requests Sign in to github.com Atlas-Mac, tracker item TRK-2041, needs a verification code 42s Open AWS console dcnuc3, approval only 180s Import 14 passwords from Chrome Waiting for confirmation 95s'
	);
});

test('VaultRequestsPendingRequests renders other supplied props as given', () => {
	const { body } = render(VaultRequestsPendingRequests, {
		props: {
			heading: 'Waiting on me',
			rows: [{ title: 'Approve Stripe login', detail: 'Mac mini, needs approval', time: '30s' }]
		}
	});
	expect(visibleText(body)).toBe('Waiting on me Approve Stripe login Mac mini, needs approval 30s');
});
