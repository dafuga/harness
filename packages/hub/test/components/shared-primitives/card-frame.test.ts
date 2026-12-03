import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CardFrame, {
	example,
	type CardRow
} from '../../../src/components/shared-primitives/CardFrame.svelte';

const visibleText = (html: string) =>
	html
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('renders the example heading, count and every row of the design crop', () => {
	const body = render(CardFrame, { props: example }).body;
	const text = visibleText(body);
	expect(text).toContain('Work');
	expect(text).toContain('7 · 2 due now');
	for (const row of example.rows) {
		expect(text).toContain(row.title);
		expect(text).toContain(row.due);
		expect(text).toContain(row.source);
	}
	expect(body.match(/<li class="card-row[^"]*"/g)).toHaveLength(example.rows.length);
});

test('renders a different heading, count and row set from the same props contract', () => {
	const rows: CardRow[] = [
		{ title: 'Pay the Harbor fee', due: 'Thu 10 Dec', tone: 'info', source: 'Harbor · Once' },
		{ title: 'Archive the Juniper logs', due: 'Overdue', tone: 'warning', source: 'Juniper' }
	];
	const body = render(CardFrame, {
		props: { heading: 'Later', count: '2 · 1 due now', rows }
	}).body;
	const text = visibleText(body);
	expect(text).toContain('Later');
	expect(text).toContain('2 · 1 due now');
	expect(text).toContain('Pay the Harbor fee');
	expect(text).toContain('Thu 10 Dec');
	expect(text).toContain('Harbor · Once');
	expect(text).toContain('Archive the Juniper logs');
	expect(text).toContain('Overdue');
	expect(text).not.toContain('Run the weekly approvals');
	expect(body.match(/<li class="card-row[^"]*"/g)).toHaveLength(2);
});
