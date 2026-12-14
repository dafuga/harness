import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import ReminderRow, {
	example
} from '../../../../src/built/components/shared-primitives/ReminderRow.svelte';

/** Visible text is what remains once SVG glyphs and tags are stripped. */
function visibleText(html: string): string {
	return html
		.replace(/<svg[\s\S]*?<\/svg>/g, '')
		.replace(/<[^>]*>/g, '')
		.replace(/&amp;/g, '&')
		.replace(/&middot;/g, '·')
		.replace(/\s+/g, ' ')
		.trim();
}

describe('ReminderRow', () => {
	it('renders the example props from the design crop', () => {
		const { body } = render(ReminderRow, { props: example });
		expect(visibleText(body)).toBe('Run the weekly approvals Due now Atlas · Weekly');
		expect(body).toContain(`aria-label="${example.doneLabel}"`);
		expect(body).toContain(`aria-label="${example.snoozeLabel}"`);
	});

	it('renders a different set of props with its own text and action names', () => {
		const props = {
			title: 'Review the quarterly invoices',
			dueLabel: 'Due 14:30',
			tagText: 'Finance · Monthly',
			doneLabel: 'Complete reminder',
			snoozeLabel: 'Postpone reminder'
		};
		const { body } = render(ReminderRow, { props });
		expect(visibleText(body)).toBe('Review the quarterly invoices Due 14:30 Finance · Monthly');
		expect(body).toContain('aria-label="Complete reminder"');
		expect(body).toContain('aria-label="Postpone reminder"');
		expect(body).not.toContain('Run the weekly approvals');
	});
});
