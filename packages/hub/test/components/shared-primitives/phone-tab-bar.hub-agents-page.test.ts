import { render } from 'svelte/server';
import type { ComponentProps } from 'svelte';
import { expect, test } from 'vitest';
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

/** The label of every tab marked as the current page, read from the rendered markup. */
const currentLabels = (body: string) => {
	const openings = [...body.matchAll(tabOpenings)];
	return openings.flatMap((opening, index) => {
		const attributes = opening[1];
		const isTab = /\bclass="[^"]*\bphone-tab-bar-tab\b/.test(attributes);
		if (!isTab || !/\baria-current="page"/.test(attributes)) return [];
		const end = openings[index + 1]?.index ?? body.length;
		const tab = body.slice(opening.index, end).replace(/<!--[\s\S]*?-->/g, '');
		return [tab.match(/phone-tab-bar-label[^>]*>([^<]*)</)?.[1]];
	});
};

test('PhoneTabBar draws the Hub Agents tabs with Agents current', () => {
	const { body } = render(PhoneTabBar, {
		props: examples.HubAgentsPage as ComponentProps<typeof PhoneTabBar>
	});
	expect(visibleText(body)).toBe('Home 3 Tasks 2 Reminders Agents More');
	expect(currentLabels(body)).toEqual(['Agents']);
	expect(body).toContain('phone-tab-bar-count-error');
	expect(body).toContain('phone-tab-bar-count-warning');
});

test('PhoneTabBar draws other Hub Agents tabs and counts passed in by its parent', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			variant: 'hub-agents',
			items: [
				{ label: 'Inbox', count: '12', tone: 'error' },
				{ label: 'Drafts' },
				{ label: 'Sent', active: true },
				{ label: 'Archive', count: '1', tone: 'warning' },
				{ label: 'Settings' }
			]
		}
	});
	expect(visibleText(body)).toBe('12 Inbox Drafts Sent 1 Archive Settings');
	expect(currentLabels(body)).toEqual(['Sent']);
});
