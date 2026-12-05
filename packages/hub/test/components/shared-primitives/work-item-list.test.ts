import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import WorkItemList, {
	example
} from '../../../src/components/shared-primitives/WorkItemList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('WorkItemList shows its design', () => {
	const { body } = render(WorkItemList, { props: example });
	const text = visibleText(body);
	expect(text).toContain(
		'Approve the Nudge production window Nudge · Chief of Staff · Needs you overdue 20m'
	);
	expect(text).toContain('iOS paired overview checks Harness · Harness builder · In progress Thu');
	expect(text.split('In progress').length - 1).toBe(9);
	expect(body).toContain('work-item-list-item tone-overdue');
	expect(body).toContain('data-harness-component="due-time-badge"');
});

test('WorkItemList renders caller rows in display order', () => {
	const rows = [
		{
			title: 'Pay the hosting invoice',
			meta: 'Harness · Release bot · Blocked',
			due: 'Fri',
			tone: 'later' as const
		},
		{
			title: 'Review the Hub home copy',
			meta: 'Hub · Hub builder · In progress',
			due: 'in 3h',
			tone: 'soon' as const
		}
	];
	const { body } = render(WorkItemList, { props: { rows } });
	expect(visibleText(body)).toBe(
		'Pay the hosting invoice Harness · Release bot · Blocked Fri Review the Hub home copy Hub · Hub builder · In progress in 3h'
	);
	expect(body).toContain('work-item-list-item tone-later');
	expect(body).toContain('work-item-list-item tone-soon');
});
