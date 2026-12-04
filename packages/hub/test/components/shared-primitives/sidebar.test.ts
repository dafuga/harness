import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Sidebar from '../../../src/components/shared-primitives/Sidebar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('Sidebar shows the Harness Hub brand, its sections and counts', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Harness Hub',
			items: [
				{ label: 'Home', active: true },
				{ label: 'Tasks', count: '3', tone: 'error' },
				{ label: 'Reminders', count: '2', tone: 'primary' },
				{ label: 'Agents' },
				{ label: 'Projects' },
				{ label: 'Scheduled' },
				{ label: 'Plans' }
			],
			settings: 'Settings'
		}
	});
	expect(visibleText(body)).toBe(
		'Harness Hub Home Tasks 3 Reminders 2 Agents Projects Scheduled Plans Settings'
	);
});

test('Sidebar shows other data passed in by its parent', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Team Hub',
			items: [
				{ label: 'Inbox', active: true },
				{ label: 'Notes', count: '12', tone: 'error' },
				{ label: 'Calendar' }
			],
			settings: 'Preferences'
		}
	});
	expect(visibleText(body)).toBe('Team Hub Inbox Notes 12 Calendar Preferences');
});
