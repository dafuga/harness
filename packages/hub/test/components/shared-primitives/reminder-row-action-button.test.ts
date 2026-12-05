import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ReminderRowActionButton from '../../../src/components/shared-primitives/ReminderRowActionButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ReminderRowActionButton draws an icon with no visible text for either label', () => {
	const texts = [{ label: 'Mark done' }, { label: 'Snooze' }].map((props) =>
		visibleText(render(ReminderRowActionButton, { props }).body)
	);
	expect(texts).toEqual(['', '']);
});
