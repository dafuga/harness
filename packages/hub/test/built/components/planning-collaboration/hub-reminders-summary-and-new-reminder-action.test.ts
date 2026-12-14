import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersSummaryAndNewReminderAction, {
	example
} from '../../../../src/built/components/planning-collaboration/HubRemindersSummaryAndNewReminderAction.svelte';

test('the summary row shows the upcoming summary and the New reminder button', () => {
	const body = render(HubRemindersSummaryAndNewReminderAction, { props: example }).body;
	expect(body).toContain('11 in the next 14 days · 2 due now');
	expect(body).toContain('>New reminder<');
	expect(body).toContain('<button type="button"');
});

test('the summary row renders whatever summary and label the composing part passes', () => {
	const body = render(HubRemindersSummaryAndNewReminderAction, {
		props: { summary: '3 in the next 7 days · 1 due now', newReminderLabel: 'Add reminder' }
	}).body;
	expect(body).toContain('3 in the next 7 days · 1 due now');
	expect(body).toContain('>Add reminder<');
	expect(body).not.toContain('11 in the next 14 days');
	expect(body).not.toContain('>New reminder<');
});
