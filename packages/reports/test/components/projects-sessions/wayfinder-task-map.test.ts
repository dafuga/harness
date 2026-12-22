import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import WayfinderMap from '../../../src/components/projects-sessions/hub-home/WayfinderMap.svelte';

test('a map drawn from data offers to start, then counts tickets and asks the question', () => {
	const offer = render(WayfinderMap, { props: { task: { state: 'offer' } } }).body;
	expect(offer).toContain('Start a Wayfinder map');
	const on = render(WayfinderMap, {
		props: {
			task: {
				state: 'on',
				tickets: [
					{ id: 'a', title: 'Pick a store', state: 'done' },
					{
						id: 'b',
						title: 'Choose a plan',
						state: 'you',
						question: 'Which plan?',
						choices: [{ label: 'Monthly' }, { label: 'Yearly' }]
					}
				]
			}
		}
	}).body;
	for (const text of ['1 of 2 done', 'Which plan?', 'Monthly', 'Yearly', 'Decided so far'])
		expect(on).toContain(text);
});
