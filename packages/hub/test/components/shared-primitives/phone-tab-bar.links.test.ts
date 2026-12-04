import { render } from 'svelte/server';
import type { ComponentProps } from 'svelte';
import { expect, test } from 'vitest';
import PhoneTabBar, {
	examples
} from '../../../src/components/shared-primitives/PhoneTabBar.svelte';

/** Every link in the rendered markup, whether the renderer kept the atom name or expanded it to an anchor. */
const linksOf = (body: string) =>
	[...body.matchAll(/<(?:hx-)?a\b([^>]*)>([\s\S]*?)<\/(?:hx-)?a>/g)].map((link) => ({
		href: link[1].match(/\bhref="([^"]*)"/)?.[1],
		label: link[2].match(/phone-tab-bar-label[^>]*>([^<]*)</)?.[1],
		current: /\baria-current="page"/.test(link[1])
	}));

test('PhoneTabBar links each Game Mechanics tab to its approved address', () => {
	const { body } = render(PhoneTabBar, {
		props: examples.GameMechanicsPage as ComponentProps<typeof PhoneTabBar>
	});
	expect(linksOf(body)).toEqual([
		{ href: '#home', label: 'Home', current: false },
		{ href: '#tasks', label: 'Tasks', current: false },
		{ href: '#reminders', label: 'Reminders', current: false },
		{ href: '#agents', label: 'Agents', current: false },
		{ href: '#more', label: 'More', current: false }
	]);
});

test('PhoneTabBar marks the link of the current tab as the current page', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			variant: 'game-mechanics',
			items: [
				{ label: 'Home', href: '#home' },
				{ label: 'Tasks', href: '#tasks', active: true },
				{ label: 'Reminders' }
			]
		}
	});
	expect(linksOf(body)).toEqual([
		{ href: '#home', label: 'Home', current: false },
		{ href: '#tasks', label: 'Tasks', current: true }
	]);
});

test('PhoneTabBar renders tabs without an address as plain labels, not links', () => {
	const { body } = render(PhoneTabBar, {
		props: {
			variant: 'game-mechanics',
			items: [{ label: 'Home' }, { label: 'Tasks' }, { label: 'Reminders' }]
		}
	});
	expect(linksOf(body)).toEqual([]);
	expect(body).toContain('phone-tab-bar-label');
});
