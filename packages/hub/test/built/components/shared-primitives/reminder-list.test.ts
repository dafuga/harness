import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import ReminderList, {
	example
} from '../../../../src/built/components/shared-primitives/ReminderList.svelte';

/** Visible text is what remains once SVG glyphs and tags are stripped. */
function visibleText(html: string): string {
	return html
		.replace(/<svg[\s\S]*?<\/svg>/g, '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&middot;/g, '·')
		.replace(/\s+/g, ' ')
		.trim();
}

const alternate = {
	rows: [
		{
			title: 'Book the dentist review',
			dueLabel: 'Due now',
			tagText: 'Home · Yearly',
			doneLabel: 'Complete reminder',
			snoozeLabel: 'Postpone reminder'
		},
		{
			title: 'Water the balcony plants',
			dueLabel: 'Sat 5 Dec',
			tagText: 'Home · Weekly',
			doneLabel: 'Complete reminder',
			snoozeLabel: 'Postpone reminder'
		}
	]
};

describe('ReminderList', () => {
	it('renders the seven example rows from the design crop in order', () => {
		const { body } = render(ReminderList, { props: example });
		expect(visibleText(body)).toBe(
			'Run the weekly approvals Due now Atlas · Weekly ' +
				'Check the Birch payment balance Due now Birch · Daily ' +
				'Renew the Cedar test build Today 18:00 Cedar ' +
				'Review the Delta store listing Tomorrow 09:00 Delta ' +
				'Send the Atlas invoice Wed 2 Dec Atlas · Monthly ' +
				'Rotate the Birch signing key Fri 4 Dec Birch · Due Mon 7 Dec ' +
				'Plan the Cedar January release Mon 7 Dec Cedar'
		);
		expect(body.match(/<li/g)).toHaveLength(7);
		expect(body).toContain(`aria-label="${example.rows[0].doneLabel}"`);
	});

	it('renders a different set of rows with its own text and action names', () => {
		const { body } = render(ReminderList, { props: alternate });
		expect(visibleText(body)).toBe(
			'Book the dentist review Due now Home · Yearly ' +
				'Water the balcony plants Sat 5 Dec Home · Weekly'
		);
		expect(body.match(/<li/g)).toHaveLength(2);
		expect(body).toContain('aria-label="Complete reminder"');
		expect(body).toContain('aria-label="Postpone reminder"');
		expect(body).not.toContain('Run the weekly approvals');
	});
});
