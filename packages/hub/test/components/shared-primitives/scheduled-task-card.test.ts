import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ScheduledTaskCard, {
	example
} from '../../../src/components/shared-primitives/ScheduledTaskCard.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ScheduledTaskCard shows its time, title, subtitle and frequency', () => {
	const { body } = render(ScheduledTaskCard, { props: example });
	expect(visibleText(body)).toBe('09:00 Nudge production call test Grok Bot · the box One-off');
});

test('ScheduledTaskCard shows the paused badge in place of the frequency', () => {
	const { body } = render(ScheduledTaskCard, {
		props: {
			time: '23:00',
			title: 'Nightly tracker backup',
			subtitle: 'Tracker keeper · the box',
			paused: true,
			pausedText: 'Paused'
		}
	});
	expect(visibleText(body)).toBe('23:00 Nightly tracker backup Tracker keeper · the box Paused');
});
