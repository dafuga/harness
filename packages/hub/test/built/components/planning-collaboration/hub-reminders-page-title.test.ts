import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersPageTitle, {
	example
} from '../../../../src/built/components/planning-collaboration/HubRemindersPageTitle.svelte';

test('the page title shows the Reminders heading from the design example', () => {
	const body = render(HubRemindersPageTitle, { props: example }).body;
	expect(body).toContain('Reminders');
});

test('the page title renders whatever heading the composing part passes', () => {
	const body = render(HubRemindersPageTitle, {
		props: { title: 'Tasks due this week' }
	}).body;
	expect(body).toContain('Tasks due this week');
	expect(body).not.toContain('Reminders');
});
