import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import WorkItemListRow from '../../../src/components/shared-primitives/WorkItemListRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('WorkItemListRow shows its design', () => {
	const design = render(WorkItemListRow, {
		props: {
			title: 'Nudge real-call tests on staging',
			subtitle: 'Nudge · Grok Bot · In progress',
			due: 'in 25m'
		}
	});
	expect(visibleText(design.body)).toBe(
		'Nudge real-call tests on staging Nudge · Grok Bot · In progress in 25m'
	);

	const other = render(WorkItemListRow, {
		props: { title: 'Review the hub plan', subtitle: 'Plan · Ops Bot · Queued', due: 'in 3h' }
	});
	expect(visibleText(other.body)).toBe('Review the hub plan Plan · Ops Bot · Queued in 3h');
});
