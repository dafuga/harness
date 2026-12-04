import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import WorkItemRow from '../../../src/components/shared-primitives/WorkItemRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('WorkItemRow shows its title, meta line and due time', () => {
	const first = render(WorkItemRow, {
		props: {
			title: 'Nudge real-call tests on staging',
			meta: 'Nudge · Grok Bot · In progress',
			due: 'in 25m'
		}
	});
	expect(visibleText(first.body)).toBe(
		'Nudge real-call tests on staging Nudge · Grok Bot · In progress in 25m'
	);

	const second = render(WorkItemRow, {
		props: {
			title: 'Review the release notes',
			meta: 'Hub · Ana · Blocked',
			due: 'today'
		}
	});
	expect(visibleText(second.body)).toBe('Review the release notes Hub · Ana · Blocked today');
});
