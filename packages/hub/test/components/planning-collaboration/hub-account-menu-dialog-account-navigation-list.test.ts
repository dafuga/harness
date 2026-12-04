import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubAccountMenuDialogAccountNavigationList from '../../../src/components/planning-collaboration/HubAccountMenuDialogAccountNavigationList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const icon = 'M12 4v11M7 10l5 5 5-5M5 20h14';

test('HubAccountMenuDialogAccountNavigationList shows the labels it is given', () => {
	const designRows = render(HubAccountMenuDialogAccountNavigationList, {
		props: {
			rows: [
				{ label: 'Projects', href: '#projects', icon },
				{ label: 'Devices', href: '#devices', icon },
				{ label: 'Settings', href: '#settings', icon },
				{ label: 'Download', href: '#download', icon }
			]
		}
	});
	expect(visibleText(designRows.body)).toBe('Projects Devices Settings Download');

	const otherRows = render(HubAccountMenuDialogAccountNavigationList, {
		props: {
			rows: [
				{ label: 'Inbox', href: '/inbox', icon },
				{ label: 'Billing', href: '/billing', icon },
				{ label: 'Sign out', href: '/sign-out', icon }
			]
		}
	});
	expect(visibleText(otherRows.body)).toBe('Inbox Billing Sign out');
});
