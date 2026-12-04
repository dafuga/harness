import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersSummaryAndNewReminderBar from '../../../src/components/planning-collaboration/HubRemindersSummaryAndNewReminderBar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubRemindersSummaryAndNewReminderBar shows its summary and new reminder button', () => {
	const first = render(HubRemindersSummaryAndNewReminderBar, {
		props: { summary: '11 in the next 14 days · 2 due now', newReminderLabel: 'New reminder' }
	});
	expect(visibleText(first.body)).toBe('11 in the next 14 days · 2 due now New reminder');

	const second = render(HubRemindersSummaryAndNewReminderBar, {
		props: { summary: '3 in the next 7 days · 0 due now', newReminderLabel: 'Add reminder' }
	});
	expect(visibleText(second.body)).toBe('3 in the next 7 days · 0 due now Add reminder');
});
