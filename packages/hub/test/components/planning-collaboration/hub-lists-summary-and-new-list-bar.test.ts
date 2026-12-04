import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubListsSummaryAndNewListBar from '../../../src/components/planning-collaboration/HubListsSummaryAndNewListBar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubListsSummaryAndNewListBar shows the summary and new list label from its props', () => {
	const design = render(HubListsSummaryAndNewListBar, {
		props: {
			lists: 9,
			onHome: 4,
			itemsLeft: 55,
			newListLabel: 'New list',
			newListHref: '/lists/new',
			onNewList: () => {}
		}
	});
	const other = render(HubListsSummaryAndNewListBar, {
		props: {
			lists: 3,
			onHome: 1,
			itemsLeft: 12,
			newListLabel: 'Add list',
			newListHref: '/lists/add',
			onNewList: () => {}
		}
	});
	expect([visibleText(design.body), visibleText(other.body)]).toEqual([
		'9 lists · 4 on Home · 55 items left New list New list',
		'3 lists · 1 on Home · 12 items left Add list Add list'
	]);
});
