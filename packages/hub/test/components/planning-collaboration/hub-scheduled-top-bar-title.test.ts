import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubScheduledTopBarTitle from '../../../src/components/planning-collaboration/HubScheduledTopBarTitle.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubScheduledTopBarTitle shows the title and summary it is given', () => {
	const design = render(HubScheduledTopBarTitle, {
		props: { title: 'Scheduled tasks', summary: '6 upcoming · 5 routines' }
	});
	expect(visibleText(design.body)).toBe('Scheduled tasks 6 upcoming · 5 routines');

	const other = render(HubScheduledTopBarTitle, {
		props: { title: 'Planned work', summary: '2 upcoming · 1 routine' }
	});
	expect(visibleText(other.body)).toBe('Planned work 2 upcoming · 1 routine');
});
