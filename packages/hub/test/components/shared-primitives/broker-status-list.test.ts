import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import BrokerStatusList from '../../../src/components/shared-primitives/BrokerStatusList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('BrokerStatusList shows each broker with its name and status', () => {
	const { body } = render(BrokerStatusList, {
		props: {
			rows: [
				{ name: 'Atlas-Mac', status: 'Online, checked 12s ago' },
				{ name: 'dcnuc3', status: 'Online, checked 40s ago' }
			]
		}
	});
	expect(visibleText(body)).toBe(
		'Atlas-Mac Online, checked 12s ago dcnuc3 Online, checked 40s ago'
	);
});

test('BrokerStatusList renders a different set of brokers from its props', () => {
	const { body } = render(BrokerStatusList, {
		props: {
			rows: [
				{ name: 'nuc-2', status: 'Offline, checked 4m ago' },
				{ name: 'Harbor-Mac', status: 'Online, checked 7s ago' },
				{ name: 'dcnuc3', status: 'Online, checked 90s ago' }
			]
		}
	});
	expect(visibleText(body)).toBe(
		'nuc-2 Offline, checked 4m ago Harbor-Mac Online, checked 7s ago dcnuc3 Online, checked 90s ago'
	);
});
