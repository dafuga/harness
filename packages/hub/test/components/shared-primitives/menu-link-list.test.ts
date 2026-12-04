import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import MenuLinkList from '../../../src/components/shared-primitives/MenuLinkList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const icon = 'M3 7h18';

test('MenuLinkList shows the design rows', () => {
	const { body } = render(MenuLinkList, {
		props: {
			rows: [
				{ label: 'Projects', href: '#projects', icon },
				{ label: 'Devices', href: '#devices', icon },
				{ label: 'Settings', href: '#settings', icon },
				{ label: 'Download', href: '#download', icon }
			]
		}
	});
	expect(visibleText(body)).toBe('Projects Devices Settings Download');
});

test('MenuLinkList shows caller-provided rows', () => {
	const { body } = render(MenuLinkList, {
		props: {
			rows: [
				{ label: 'Inbox', href: '/inbox', icon },
				{ label: 'Archive', href: '/archive', icon }
			]
		}
	});
	expect(visibleText(body)).toBe('Inbox Archive');
});
