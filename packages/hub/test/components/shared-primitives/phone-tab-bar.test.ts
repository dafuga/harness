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

test('PhoneTabBar shows the five tabs with their counts', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			items: [
				{ label: 'Home', active: true },
				{ label: 'Tasks', count: '3', tone: 'error' },
				{ label: 'Reminders', count: '2', tone: 'primary' },
				{ label: 'Agents' },
				{ label: 'More' }
			]
		}
	});
	expect(visibleText(body)).toBe('Home 3 Tasks 2 Reminders Agents More');
});

test('PhoneTabBar shows other tabs and counts passed in by its parent', () => {
	const { body } = render(PhoneTabBar, {
		props: {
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
