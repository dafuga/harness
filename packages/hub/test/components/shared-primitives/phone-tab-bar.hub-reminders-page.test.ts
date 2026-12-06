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

test('PhoneTabBar draws the Reminders tabs with counts and Reminders current', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			variant: 'counted-tabs',
			items: [
				{ label: 'Home' },
				{ label: 'Tasks', count: '3', tone: 'error' },
				{ label: 'Reminders', count: '2', tone: 'primary', active: true },
				{ label: 'Agents' },
				{ label: 'More' }
			]
		}
	});
	expect(visibleText(body)).toBe('Home 3 Tasks 2 Reminders Agents More');
	expect(body).toContain('aria-label="3 Tasks"');
	expect(body).toContain('aria-label="2 Reminders"');
	expect(body).toContain('aria-current="page"');
});

test('PhoneTabBar draws other counted tabs and counts passed in by its parent', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			variant: 'counted-tabs',
			items: [
				{ label: 'Inbox', count: '12', tone: 'primary' },
				{ label: 'Drafts', active: true },
				{ label: 'Sent', count: '4', tone: 'error' },
				{ label: 'Archive' },
				{ label: 'Settings' }
			]
		}
	});
	expect(visibleText(body)).toBe('12 Inbox Drafts 4 Sent Archive Settings');
	expect(body).toContain('aria-label="12 Inbox"');
	expect(body).toContain('aria-label="4 Sent"');
});
