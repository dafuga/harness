import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersPersonalRemindersSection from '../../../src/components/planning-collaboration/HubRemindersPersonalRemindersSection.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubRemindersPersonalRemindersSection shows its design', () => {
	const { body } = render(HubRemindersPersonalRemindersSection, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
