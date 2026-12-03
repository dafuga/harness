import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersPageTitle, {
	example
} from '../../../src/components/planning-collaboration/HubRemindersPageTitle.svelte';

const visibleText = (html: string) =>
	html
		.replace(/<[^>]*>/g, '')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.trim();

test('the design example shows the Reminders page title', () => {
	const body = render(HubRemindersPageTitle, { props: example }).body;
	expect(visibleText(body)).toBe('Reminders');
});

test('a different title replaces the example text', () => {
	const props = { title: 'Team follow-ups', groups: [] };
	const body = render(HubRemindersPageTitle, { props }).body;
	expect(visibleText(body)).toBe('Team follow-ups');
	expect(visibleText(body)).not.toContain('Reminders');
});
