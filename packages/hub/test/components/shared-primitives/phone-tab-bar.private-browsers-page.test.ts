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

test('PhoneTabBar draws the Private browsers tabs with More current', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			variant: 'private-browsers',
			items: [
				{ label: 'Home' },
				{ label: 'Tasks' },
				{ label: 'Reminders' },
				{ label: 'Agents' },
				{ label: 'More', active: true }
			]
		}
	});
	expect(visibleText(body)).toBe('Home Tasks Reminders Agents More');
});

test('PhoneTabBar draws other Private browsers tabs passed in by its parent', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			variant: 'private-browsers',
			items: [
				{ label: 'Sessions' },
				{ label: 'Viewer', active: true },
				{ label: 'Logs' },
				{ label: 'Settings' },
				{ label: 'Help' }
			]
		}
	});
	expect(visibleText(body)).toBe('Sessions Viewer Logs Settings Help');
});
