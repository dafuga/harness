import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PhoneTabBar from '../../../src/components/shared-primitives/PhoneTabBar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PhoneTabBar draws the Hub lists tabs with More current', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			variant: 'hub-lists',
			items: [
				{ label: 'Home' },
				{ label: 'Tasks', count: '4', tone: 'error' },
				{ label: 'Reminders', count: '3', tone: 'primary' },
				{ label: 'Agents' },
				{ label: 'More', active: true }
			]
		}
	});
	expect(visibleText(body)).toBe('Home 4 Tasks 3 Reminders Agents More');
});

test('PhoneTabBar draws other Hub lists tabs passed in by its parent', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			variant: 'hub-lists',
			items: [
				{ label: 'Inbox' },
				{ label: 'Drafts', count: '12', tone: 'primary', active: true },
				{ label: 'Sent' },
				{ label: 'Archive' },
				{ label: 'Settings' }
			]
		}
	});
	expect(visibleText(body)).toBe('Inbox 12 Drafts Sent Archive Settings');
});
