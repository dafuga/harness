import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HistoryEntryRow, {
	example
} from '../../../src/components/shared-primitives/HistoryEntryRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HistoryEntryRow shows each timestamp and event sentence of the design', () => {
	const { body } = render(HistoryEntryRow, { props: { entries: example.entries } });
	expect(visibleText(body)).toBe(
		'14:05 You asked for this task in chat 14:07 The session started 4 subsessions 14:39 Check the importer on staging asked a question'
	);
});

test('HistoryEntryRow shows the entries it is given', () => {
	const { body } = render(HistoryEntryRow, {
		props: { entries: [{ time: '09:12', text: 'Rotated the key' }] }
	});
	expect(visibleText(body)).toBe('09:12 Rotated the key');
});
