import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import HubRemindersSummaryAndNewReminderAction from '../../../src/components/planning-collaboration/HubRemindersSummaryAndNewReminderAction.svelte';

function visibleText(html: string): string {
	return html
		.replace(/<style[\s\S]*?<\/style>/g, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

describe('HubRemindersSummaryAndNewReminderAction', () => {
	it('renders the summary line and the new reminder button from the first prop set', () => {
		const { body } = render(HubRemindersSummaryAndNewReminderAction, {
			props: {
				summary: '11 in the next 14 days · 2 due now',
				newReminderLabel: 'New reminder'
			}
		});
		const text = visibleText(body);
		expect(text).toContain('11 in the next 14 days · 2 due now');
		expect(text).toContain('New reminder');
		expect(body).toContain('<button');
	});

	it('renders different text when given a second prop set', () => {
		const { body } = render(HubRemindersSummaryAndNewReminderAction, {
			props: {
				summary: '3 in the next 7 days · 0 due now',
				newReminderLabel: 'Add reminder'
			}
		});
		const text = visibleText(body);
		expect(text).toContain('3 in the next 7 days · 0 due now');
		expect(text).toContain('Add reminder');
		expect(text).not.toContain('New reminder');
		expect(text).not.toContain('11 in the next 14 days');
	});
});
