import { render } from 'svelte/server';
import type { ComponentProps } from 'svelte';
import { describe, expect, test } from 'vitest';
import PhoneTabBar, {
	examples
} from '../../../src/components/shared-primitives/PhoneTabBar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** Every tab's opening tag, whether the renderer kept the atom name or expanded it to a div. */
const tabOpenings = /<(?:hx-)?div\b([^>]*)>/g;

/** One row per tab, read from the rendered markup: its label, its badge and whether it is the current page. */
const tabsOf = (body: string) => {
	const openings = [...body.matchAll(tabOpenings)].filter((opening) =>
		/\bclass="[^"]*\bphone-tab-bar-tab\b/.test(opening[1])
	);
	return openings.map((opening, index) => {
		const end = openings[index + 1]?.index ?? body.length;
		const tab = body.slice(opening.index, end).replace(/<!--[\s\S]*?-->/g, '');
		const badge = tab.match(/phone-tab-bar-count-(\w+)[^>]*>([^<]*)</);
		return {
			label: tab.match(/phone-tab-bar-label[^>]*>([^<]*)</)?.[1],
			count: badge?.[2],
			tone: badge?.[1],
			current: /\baria-current="page"/.test(opening[1])
		};
	});
};

/** A tab as an approved plan lists it: its label, its badge as [count, tone] if any, and whether it is current. */
const tab = (label: string, badge?: [string, string], current = false) => ({
	label,
	count: badge?.[0],
	tone: badge?.[1],
	current
});

/**
 * Values read from each approved part-facts file. HubTasksPage badges sit on the Tasks and Reminders icons. GameMechanicsPage marks no tab as current: its plan gives every tab one colour and weight.
 */
const plans = [
	{
		page: 'HubTasksPage',
		barClass: 'phone-tab-bar-bar-ht',
		text: 'Home 3 Tasks 2 Reminders Agents More',
		tabs: [
			tab('Home'),
			tab('Tasks', ['3', 'error'], true),
			tab('Reminders', ['2', 'primary']),
			tab('Agents'),
			tab('More')
		]
	},
	{
		page: 'TrackerRemindersPage',
		barClass: 'phone-tab-bar-bar-tr',
		text: 'Home Tasks Reminders Agents More',
		tabs: [tab('Home'), tab('Tasks'), tab('Reminders', undefined, true), tab('Agents'), tab('More')]
	},
	{
		page: 'GameMechanicsPage',
		barClass: 'phone-tab-bar-bar-gm',
		text: 'Home Tasks Reminders Agents More',
		tabs: [tab('Home'), tab('Tasks'), tab('Reminders'), tab('Agents'), tab('More')]
	},
	{
		page: 'VaultEntriesPage',
		barClass: 'phone-tab-bar-bar-ve',
		text: 'Home Tasks Reminders Agents More',
		tabs: [tab('Home'), tab('Tasks'), tab('Reminders'), tab('Agents'), tab('More', undefined, true)]
	}
];

describe.each(plans)('PhoneTabBar $page example', (plan) => {
	test('draws the approved bar, tabs, badges and current tab', () => {
		const { body } = render(PhoneTabBar, {
			props: examples[plan.page as keyof typeof examples] as ComponentProps<typeof PhoneTabBar>
		});
		expect(body).toContain(plan.barClass);
		expect(visibleText(body)).toBe(plan.text);
		expect(tabsOf(body)).toEqual(plan.tabs);
	});
});
