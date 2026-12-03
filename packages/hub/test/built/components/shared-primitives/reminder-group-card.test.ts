import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import ReminderGroupCard, {
	example
} from '../../../../src/built/components/shared-primitives/ReminderGroupCard.svelte';

function visibleText(html: string): string {
	return html
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

const alternate = {
	heading: 'Personal',
	count: '4 · 1 due now',
	rows: [
		{ title: 'Book the dentist review', dueLabel: 'Due now', sourceLabel: 'Home · Yearly' },
		{ title: 'Water the balcony plants', dueLabel: 'Sat 5 Dec', sourceLabel: 'Home · Weekly' },
		{ title: 'Pay the car tax', dueLabel: 'Thu 10 Dec', sourceLabel: 'Home · Yearly' },
		{ title: 'Order the printer ink', dueLabel: 'Later', sourceLabel: 'Home' }
	]
};

const slotText = 'Slot row only';

describe('ReminderGroupCard', () => {
	it('renders the Work example with seven rows as visible text', () => {
		const { body } = render(ReminderGroupCard, { props: example });
		const text = visibleText(body);

		expect(example.rows).toHaveLength(7);
		expect(text).toContain(example.heading);
		expect(text).toContain(example.count);
		for (const row of example.rows) {
			expect(text).toContain(row.title);
			expect(text).toContain(row.dueLabel);
			expect(text).toContain(row.sourceLabel);
		}
	});

	it('renders a Personal set with four rows and no Work example text', () => {
		const { body } = render(ReminderGroupCard, { props: alternate });
		const text = visibleText(body);

		expect(alternate.rows).toHaveLength(4);
		expect(text).toContain(alternate.heading);
		expect(text).toContain(alternate.count);
		for (const row of alternate.rows) {
			expect(text).toContain(row.title);
			expect(text).toContain(row.dueLabel);
			expect(text).toContain(row.sourceLabel);
		}
		expect(text).not.toContain(example.heading);
		expect(text).not.toContain('Run the weekly approvals');
	});

	it('shows only the passed snippet inside the frame when children are given', () => {
		const children = createRawSnippet(() => ({
			render: () => `<p>${slotText}</p>`
		}));
		const { body } = render(ReminderGroupCard, { props: { ...example, children } });
		const text = visibleText(body);

		expect(text).toBe(slotText);
		expect(text).not.toContain(example.heading);
		expect(text).not.toContain(example.count);
		expect(text).not.toContain('Run the weekly approvals');
	});
});
