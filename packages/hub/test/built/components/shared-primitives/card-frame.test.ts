import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import CardFrame, {
	example
} from '../../../../src/built/components/shared-primitives/CardFrame.svelte';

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
		{ title: 'Water the balcony plants', dueLabel: 'Sat 5 Dec', sourceLabel: 'Home · Weekly' }
	]
};

describe('CardFrame', () => {
	it('renders the example heading, count and every row as visible text', () => {
		const { body } = render(CardFrame, { props: example });
		const text = visibleText(body);

		expect(text).toContain(example.heading);
		expect(text).toContain(example.count);
		expect(example.rows).toHaveLength(7);
		for (const row of example.rows) {
			expect(text).toContain(row.title);
			expect(text).toContain(row.dueLabel);
			expect(text).toContain(row.sourceLabel);
		}
	});

	it('renders a different set of props without the example text', () => {
		const { body } = render(CardFrame, { props: alternate });
		const text = visibleText(body);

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

	it('shows a changed due label and title as the only text of a row', () => {
		const { body } = render(CardFrame, {
			props: {
				heading: 'Work',
				count: '1 · 0 due now',
				rows: [{ title: 'Check one', dueLabel: 'Later', sourceLabel: 'Cedar' }]
			}
		});
		const text = visibleText(body);

		expect(text).toContain('Check one');
		expect(text).toContain('Later');
		expect(text).not.toContain('Due now');
	});
});
