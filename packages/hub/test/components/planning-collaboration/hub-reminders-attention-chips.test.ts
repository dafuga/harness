import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersAttentionChips, {
	example
} from '../../../src/components/planning-collaboration/HubRemindersAttentionChips.svelte';

const visibleText = (html: string) =>
	html
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<svg[\s\S]*?<\/svg>/g, '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/\s+/g, ' ')
		.trim();

test('the design example shows the alert and the three counts', () => {
	const body = render(HubRemindersAttentionChips, { props: example }).body;
	const text = visibleText(body);
	expect(text).toContain('Laptop overloaded');
	expect(text).toContain('3 need you');
	expect(text).toContain('2 reminders due');
	expect(text).toContain('1 login needed');
	expect(text).toBe(
		'Laptop overloaded need 3 need you reminder 2 reminders due login 1 login needed'
	);
});

test('different alert and count text replaces the example text', () => {
	const props = {
		alertLabel: 'Desk offline',
		counts: [
			{ label: '5 need you', kind: 'need' as const },
			{ label: '4 reminders due', kind: 'reminder' as const },
			{ label: '0 logins needed', kind: 'login' as const }
		]
	};
	const body = render(HubRemindersAttentionChips, { props }).body;
	expect(visibleText(body)).toBe(
		'Desk offline need 5 need you reminder 4 reminders due login 0 logins needed'
	);
	expect(visibleText(body)).not.toContain('Laptop overloaded');
	expect(visibleText(body)).not.toContain('3 need you');
});
