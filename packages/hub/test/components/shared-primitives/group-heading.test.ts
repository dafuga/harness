import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import GroupHeading from '../../../src/components/shared-primitives/GroupHeading.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('GroupHeading shows its group name, count and text action', () => {
	const { body } = render(GroupHeading, {
		props: { label: 'Needs you', count: '3', actionLabel: 'Open Tasks' }
	});
	expect(visibleText(body)).toBe('Needs you 3 Open Tasks');
});

test('GroupHeading shows a different group, count and action from its props', () => {
	const { body } = render(GroupHeading, {
		props: { label: 'Blocked', count: '4', actionLabel: 'Open Reminders' }
	});
	expect(visibleText(body)).toBe('Blocked 4 Open Reminders');
});
