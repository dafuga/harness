import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import BrokerStatusRow from '../../../src/components/shared-primitives/BrokerStatusRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('BrokerStatusRow shows its broker name and status text', () => {
	const { body } = render(BrokerStatusRow, {
		props: { name: 'Atlas-Mac', status: 'Online, checked 12s ago' }
	});
	expect(visibleText(body)).toBe('Atlas-Mac Online, checked 12s ago');
});

test('BrokerStatusRow shows a different broker and status', () => {
	const { body } = render(BrokerStatusRow, {
		props: { name: 'dcnuc3', status: 'Offline, checked 4m ago' }
	});
	expect(visibleText(body)).toBe('dcnuc3 Offline, checked 4m ago');
});
