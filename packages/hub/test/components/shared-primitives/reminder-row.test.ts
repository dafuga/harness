import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import ReminderRow from '../../../src/components/shared-primitives/ReminderRow.svelte';

// Strip styles, hydration comments and tags, leaving only the visible text.
function visibleText(html: string): string {
	return html
		.replace(/<!--[\s\S]*?-->/g, ' ')
		.replace(/<style[\s\S]*?<\/style>/g, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

describe('ReminderRow', () => {
	it('shows the title, due label and tag for the design example', () => {
		const { body } = render(ReminderRow, {
			props: {
				title: 'Run the weekly approvals',
				dueLabel: 'Due now',
				tagLabel: 'Atlas · Weekly',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder'
			}
		});
		expect(visibleText(body)).toBe('Run the weekly approvals Due now Atlas · Weekly');
		expect(body).toContain('aria-label="Mark done"');
		expect(body).toContain('aria-label="Snooze reminder"');
	});

	it('shows a different set of props instead of the design example', () => {
		const { body } = render(ReminderRow, {
			props: {
				title: 'Review the quarterly invoices',
				dueLabel: 'Due tomorrow',
				tagLabel: 'Finance · Monthly',
				doneLabel: 'Mark invoices done',
				snoozeLabel: 'Snooze invoices'
			}
		});
		expect(visibleText(body)).toBe('Review the quarterly invoices Due tomorrow Finance · Monthly');
		expect(body).toContain('aria-label="Mark invoices done"');
		expect(body).toContain('aria-label="Snooze invoices"');
	});
});
