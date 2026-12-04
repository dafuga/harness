import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Sidebar, { examples } from '../../../src/components/shared-primitives/Sidebar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('Sidebar draws the hub members page example text', () => {
	const { body } = render(Sidebar, { props: examples.HubMembersPage });
	expect(visibleText(body)).toBe(
		'Harness Hub Home Tasks Reminders Lists Agents Projects Scheduled Plans Settings'
	);
});

test('Sidebar draws other text from other props in the hub members page layout', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Atlas Hub',
			items: [
				{ label: 'Inbox', href: '/inbox' },
				{ label: 'Devices', href: '/devices', active: true }
			],
			settings: { label: 'Preferences', href: '/settings' },
			variant: 'hub-members-page'
		}
	});
	expect(visibleText(body)).toBe('Atlas Hub Inbox Devices Preferences');
	expect(body).toContain('sidebar-hub-members-page');
});
