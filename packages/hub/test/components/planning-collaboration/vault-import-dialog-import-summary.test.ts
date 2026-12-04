import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultImportDialogImportSummary from '../../../src/components/planning-collaboration/VaultImportDialogImportSummary.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('VaultImportDialogImportSummary shows its heading and rows from each set of props', () => {
	const design = render(VaultImportDialogImportSummary, {
		props: {
			heading: 'Import',
			rows: [
				{ label: 'Broker', value: 'Studio Mac' },
				{ label: 'Source', value: 'Grok Bot' },
				{ label: 'Entries', value: '1' },
				{ label: 'Time left', value: '42s' }
			]
		}
	});
	expect(visibleText(design.body)).toBe(
		'Import Broker Studio Mac Source Grok Bot Entries 1 Time left 42s'
	);

	const other = render(VaultImportDialogImportSummary, {
		props: {
			heading: 'Review',
			rows: [
				{ label: 'Broker', value: 'Desk Mini' },
				{ label: 'Source', value: 'Mail Bot' },
				{ label: 'Entries', value: '3' },
				{ label: 'Time left', value: '9s' }
			]
		}
	});
	expect(visibleText(other.body)).toBe(
		'Review Broker Desk Mini Source Mail Bot Entries 3 Time left 9s'
	);
});
