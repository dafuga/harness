import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader from '../../../src/components/shared-primitives/PageHeader.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const reminderItems = [
	{
		text: 'Laptop overloaded',
		count: '1',
		phoneName: '1 laptop overloaded',
		tone: 'warning' as const,
		icon: 'laptop' as const
	},
	{
		text: '3 need you',
		count: '3',
		phoneName: '3 need you',
		tone: 'need' as const,
		icon: 'dot' as const
	},
	{
		text: '2 reminders due',
		count: '2',
		phoneName: '2 reminders due',
		tone: 'warning' as const,
		icon: 'bell' as const
	},
	{
		text: '1 login needed',
		count: '1',
		phoneName: '1 login needed',
		tone: 'info' as const,
		icon: 'login' as const
	}
];

test('the reminders strip shows its title and every status chip with its phone count', () => {
	const { body } = render(PageHeader, {
		props: { variant: 'status-strip', title: 'Reminders', items: reminderItems }
	});
	expect(visibleText(body)).toBe(
		'Reminders Laptop overloaded 3 need you 2 reminders due 1 login needed 1 3 2 1'
	);
	expect(body).toMatch(/<(?:hx-)?h1[^>]*>Reminders<\/(?:hx-)?h1>/);
	expect(body).toContain('aria-label="1 laptop overloaded"');
	expect(body).toContain('aria-label="1 login needed"');
});

test('the reminders strip draws whatever title and chips its caller passes', () => {
	const { body } = render(PageHeader, {
		props: {
			variant: 'status-strip',
			title: 'Tasks',
			items: [
				{
					text: 'Build queue stalled',
					count: '4',
					phoneName: '4 build queue stalled',
					tone: 'need' as const,
					icon: 'dot' as const
				}
			]
		}
	});
	expect(visibleText(body)).toBe('Tasks Build queue stalled 4');
	expect(body).toContain('aria-label="4 build queue stalled"');
	expect(body).not.toContain('Reminders');
});
