import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubNewReminderDialog from '../../src/routes/(assembly-preview)/bgpgkd-reminder/+page.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubNewReminderDialog shows its design', () => {
	const { body } = render(HubNewReminderDialog, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
