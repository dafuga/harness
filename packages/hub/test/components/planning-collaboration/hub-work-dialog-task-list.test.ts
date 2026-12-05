import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubWorkDialogTaskList, {
	example
} from '../../../src/components/planning-collaboration/HubWorkDialogTaskList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The reading order of one row: title, project · owner · status, then due label. */
const rowText = (row: { title: string; meta: string; due: string }) =>
	`${row.title} ${row.meta} ${row.due}`;

test('HubWorkDialogTaskList shows the design rows in caller order', () => {
	const { body } = render(HubWorkDialogTaskList, { props: { rows: example.rows } });
	expect(visibleText(body)).toBe(example.rows.map(rowText).join(' '));
});

test('HubWorkDialogTaskList shows caller-provided rows with their own tones', () => {
	const rows = [
		{
			title: 'Review the hub queue',
			meta: 'Hub · Hub keeper · Blocked',
			due: 'in 3h',
			tone: 'soon' as const
		},
		{ title: 'Ship the build', meta: 'Build · Builder · Done', due: 'Fri', tone: 'later' as const }
	];
	const { body } = render(HubWorkDialogTaskList, { props: { rows } });
	expect(visibleText(body)).toBe(rows.map(rowText).join(' '));
});
