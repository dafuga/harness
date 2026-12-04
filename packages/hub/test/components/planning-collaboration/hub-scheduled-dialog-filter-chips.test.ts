import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubScheduledDialogFilterChips from '../../../src/components/planning-collaboration/HubScheduledDialogFilterChips.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubScheduledDialogFilterChips shows the design chips', () => {
	const { body } = render(HubScheduledDialogFilterChips, {
		props: {
			chips: [
				{ label: 'All', count: '6', selected: true },
				{ label: 'Routines', count: '5' },
				{ label: 'One-off', count: '1' },
				{ label: 'Paused', count: '1' }
			]
		}
	});
	expect(visibleText(body)).toBe('All 6 Routines 5 One-off 1 Paused 1');
});

test('HubScheduledDialogFilterChips shows other chip props', () => {
	const { body } = render(HubScheduledDialogFilterChips, {
		props: {
			chips: [
				{ label: 'Mine', count: '12', selected: true },
				{ label: 'Team', count: '3' }
			]
		}
	});
	expect(visibleText(body)).toBe('Mine 12 Team 3');
});
