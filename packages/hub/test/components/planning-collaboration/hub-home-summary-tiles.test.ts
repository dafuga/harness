import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubHomeSummaryTiles, {
	example
} from '../../../src/components/planning-collaboration/HubHomeSummaryTiles.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubHomeSummaryTiles shows the six design tiles from the example props', () => {
	const { body } = render(HubHomeSummaryTiles, { props: example });
	expect(visibleText(body)).toBe(
		'Needs you 3 Oldest waiting 40 min Blocked 4 2 waiting on you In progress 7 5 projects Running sessions 9 On 3 computers Computers 3 1 overloaded Quota 95% Resets 21:00'
	);
});

test('HubHomeSummaryTiles renders different props without fixed content', () => {
	const { body } = render(HubHomeSummaryTiles, {
		props: {
			tiles: [
				{ label: 'Needs you', value: '0', caption: 'Nothing waiting', alert: false },
				{ label: 'Blocked', dot: true, value: '1', caption: '1 waiting on you' },
				{ label: 'In progress', dot: true, value: '2', caption: '1 project' },
				{ label: 'Running sessions', value: '5', caption: 'On 1 computer' },
				{ label: 'Computers', dot: true, value: '1', caption: 'All healthy' },
				{ label: 'Quota', value: '12%', caption: 'Resets 06:00' }
			]
		}
	});
	expect(visibleText(body)).toBe(
		'Needs you 0 Nothing waiting Blocked 1 1 waiting on you In progress 2 1 project Running sessions 5 On 1 computer Computers 1 All healthy Quota 12% Resets 06:00'
	);
});
