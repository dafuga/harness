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

const otherProps = {
	tiles: [
		{
			label: 'Needs you',
			value: '12',
			caption: 'Oldest waiting 5 min',
			status: false,
			alert: false
		},
		{
			label: 'Blocked',
			value: '1',
			caption: '0 waiting on you',
			status: true,
			alert: false,
			tone: 'error'
		},
		{
			label: 'In progress',
			value: '2',
			caption: '1 project',
			status: true,
			alert: false,
			tone: 'info'
		},
		{
			label: 'Running sessions',
			value: '0',
			caption: 'On 1 computer',
			status: false,
			alert: false
		},
		{
			label: 'Computers',
			value: '1',
			caption: '0 overloaded',
			status: true,
			alert: false,
			tone: 'default'
		},
		{ label: 'Quota', value: '40%', caption: 'Resets 09:00', status: false, alert: false }
	]
};

test('HubHomeSummaryTiles shows the design example', () => {
	const { body } = render(HubHomeSummaryTiles, { props: example as never });
	expect(visibleText(body)).toBe(
		'Needs you 3 Oldest waiting 40 min Blocked 4 2 waiting on you In progress 7 5 projects Running sessions 9 On 3 computers Computers 3 1 overloaded Quota 95% Resets 21:00'
	);
});

test('HubHomeSummaryTiles shows other props it is given', () => {
	const { body } = render(HubHomeSummaryTiles, { props: otherProps as never });
	expect(visibleText(body)).toBe(
		'Needs you 12 Oldest waiting 5 min Blocked 1 0 waiting on you In progress 2 1 project Running sessions 0 On 1 computer Computers 1 0 overloaded Quota 40% Resets 09:00'
	);
});
