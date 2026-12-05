import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersReminderRow from '../../../src/components/planning-collaboration/HubRemindersReminderRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubRemindersReminderRow shows the title, due label and owner it is given', () => {
	const first = render(HubRemindersReminderRow, {
		props: { title: 'Run the weekly approvals', due: 'Due now', owner: 'Atlas · Weekly' }
	});
	const second = render(HubRemindersReminderRow, {
		props: { title: 'Pay the Birch invoice', due: 'Tomorrow', owner: 'Birch · Daily' }
	});
	expect([visibleText(first.body), visibleText(second.body)]).toEqual([
		'Run the weekly approvals Due now Atlas · Weekly',
		'Pay the Birch invoice Tomorrow Birch · Daily'
	]);
});
