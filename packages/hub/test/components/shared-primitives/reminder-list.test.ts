import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import ReminderList, {
	example
} from '../../../src/components/shared-primitives/ReminderList.svelte';

// Strip styles, hydration comments and tags, leaving only the visible text.
function visibleText(html: string): string {
	return html
		.replace(/<!--[\s\S]*?-->/g, ' ')
		.replace(/<style[\s\S]*?<\/style>/g, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

const otherRows = [
	{
		title: 'Pay the quarterly invoices',
		dueLabel: 'Due tomorrow',
		tagLabel: 'Finance · Quarterly',
		doneLabel: 'Mark invoices done',
		snoozeLabel: 'Snooze invoices',
		tone: 'info' as const
	},
	{
		title: 'File the expense report',
		dueLabel: 'Fri 11 Dec',
		tagLabel: 'Admin',
		doneLabel: 'Mark report done',
		snoozeLabel: 'Snooze report',
		tone: 'neutral' as const
	}
];

describe('ReminderList', () => {
	it('shows every row of the design example in order', () => {
		const { body } = render(ReminderList, { props: { rows: example.rows } });
		expect(visibleText(body)).toBe(
			'Run the weekly approvals Due now Atlas · Weekly ' +
				'Check the Birch payment balance Due now Birch · Daily ' +
				'Renew the Cedar test build Today 18:00 Cedar ' +
				'Review the Delta store listing Tomorrow 09:00 Delta ' +
				'Send the Atlas invoice Wed 2 Dec Atlas · Monthly ' +
				'Rotate the Birch signing key Fri 4 Dec Birch · Due Mon 7 Dec ' +
				'Plan the Cedar January release Mon 7 Dec Cedar'
		);
		expect(body.match(/class="reminder-item/g)).toHaveLength(7);
	});

	it('shows a different set of rows instead of the design example', () => {
		const { body } = render(ReminderList, { props: { rows: otherRows } });
		expect(visibleText(body)).toBe(
			'Pay the quarterly invoices Due tomorrow Finance · Quarterly ' +
				'File the expense report Fri 11 Dec Admin'
		);
		expect(body.match(/class="reminder-item/g)).toHaveLength(2);
		expect(body).toContain('aria-label="Mark invoices done"');
		expect(body).toContain('aria-label="Mark report done"');
	});
});
