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

test('PhoneTabBar draws the Vault settings tabs with dark counts and More current', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			variant: 'dark-counts',
			items: [
				{ label: 'Home' },
				{ label: 'Tasks', count: '3', tone: 'error' },
				{ label: 'Reminders', count: '2', tone: 'primary' },
				{ label: 'Agents' },
				{ label: 'More', active: true }
			]
		}
	});
	expect(visibleText(body)).toBe('Home 3 Tasks 2 Reminders Agents More');
	expect(body).toContain('phone-tab-bar-bar-dark-counts');
	expect(body).toContain('aria-current="page"');
});

test('PhoneTabBar draws other dark-count tabs passed in by its parent', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			variant: 'dark-counts',
			items: [
				{ label: 'Inbox', count: '12', tone: 'primary', active: true },
				{ label: 'Drafts' },
				{ label: 'Sent', count: '4', tone: 'error' },
				{ label: 'Archive' },
				{ label: 'Settings' }
			]
		}
	});
	expect(visibleText(body)).toBe('12 Inbox Drafts 4 Sent Archive Settings');
	expect(body).toContain('phone-tab-bar-bar-dark-counts');
	expect(body).toContain('aria-current="page"');
});

test('PhoneTabBar without the dark-counts variant keeps its default bar', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			items: [
				{ label: 'Home' },
				{ label: 'Tasks', count: '3', tone: 'error' },
				{ label: 'Reminders', count: '2', tone: 'primary' },
				{ label: 'Agents' },
				{ label: 'More', active: true }
			]
		}
	});
	expect(visibleText(body)).toBe('Home 3 Tasks 2 Reminders Agents More');
	expect(body).not.toContain('phone-tab-bar-bar-dark-counts');
});
