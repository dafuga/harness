import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import RowList, { example } from '../../../src/components/shared-primitives/RowList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('RowList shows the title, meta and status of every row it is given', () => {
	const rows = example.rows.map<ComponentProps<typeof RowList>['rows'][number]>(
		({ tone, ...row }) => {
			if (tone !== 'need' && tone !== 'run' && tone !== 'grey')
				throw new Error(`Unexpected example status tone: ${tone}`);
			return { ...row, tone };
		}
	);
	const design = render(RowList, { props: { rows } });
	expect(visibleText(design.body)).toBe(
		'Check the importer on staging Asked 12 min ago · Studio Mac Needs you ' +
			'Map the old customer fields Started 14:31 · Studio Mac Running ' +
			'Review the importer code Starts after the mapping Queued ' +
			'Write the importer tests Finished 14:20 · Laptop Done'
	);

	const other = render(RowList, {
		props: {
			rows: [
				{
					title: 'Ship the Delta importer',
					meta: 'Started 09:02 · Laptop',
					status: 'Running',
					tone: 'run'
				},
				{
					title: 'Fix the sync retry',
					meta: 'Asked 3 min ago · Studio Mac',
					status: 'Needs you',
					tone: 'need'
				}
			]
		}
	});
	expect(visibleText(other.body)).toBe(
		'Ship the Delta importer Started 09:02 · Laptop Running ' +
			'Fix the sync retry Asked 3 min ago · Studio Mac Needs you'
	);
});
