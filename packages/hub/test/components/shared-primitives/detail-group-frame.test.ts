import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DetailGroupFrame, {
	example
} from '../../../src/components/shared-primitives/DetailGroupFrame.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DetailGroupFrame shows the rows of the design example', () => {
	const { body } = render(DetailGroupFrame, { props: example });
	expect(visibleText(body)).toBe('Broker Studio Mac Source Grok Bot Entries 1 Time left 42s');
});

test('DetailGroupFrame shows a second set of synthetic rows', () => {
	const { body } = render(DetailGroupFrame, {
		props: {
			rows: [
				{ label: 'Owner', value: 'Ada Lab' },
				{ label: 'Queue', value: 'Standby' },
				{ label: 'Attempts', value: '3' },
				{ label: 'Next check', value: '9m' }
			]
		}
	});
	expect(visibleText(body)).toBe('Owner Ada Lab Queue Standby Attempts 3 Next check 9m');
});
