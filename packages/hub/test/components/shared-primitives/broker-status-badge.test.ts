import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import BrokerStatusBadge from '../../../src/components/shared-primitives/BrokerStatusBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('BrokerStatusBadge shows the status text it is given', () => {
	const online = render(BrokerStatusBadge, {
		props: { text: 'Online, checked 12s ago' }
	});
	expect(visibleText(online.body)).toBe('Online, checked 12s ago');

	const offline = render(BrokerStatusBadge, {
		props: { text: 'Offline, checked 3m ago' }
	});
	expect(visibleText(offline.body)).toBe('Offline, checked 3m ago');
});
