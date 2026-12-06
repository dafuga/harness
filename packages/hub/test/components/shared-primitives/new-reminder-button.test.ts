import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewReminderButton from '../../../src/components/shared-primitives/NewReminderButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewReminderButton shows the label it is given', () => {
	const first = render(NewReminderButton, { props: { label: 'New reminder' } });
	const second = render(NewReminderButton, { props: { label: 'Create reminder' } });
	expect([visibleText(first.body), visibleText(second.body)]).toEqual([
		'New reminder',
		'Create reminder'
	]);
});
