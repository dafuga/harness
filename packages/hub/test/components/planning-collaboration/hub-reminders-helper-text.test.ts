import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersHelperText, {
	example
} from '../../../src/components/planning-collaboration/HubRemindersHelperText.svelte';

const visibleText = (html: string) =>
	html
		.replace(/<[^>]*>/g, '')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.trim();

test('the design example shows the full guidance paragraph', () => {
	const body = render(HubRemindersHelperText, { props: example }).body;
	expect(visibleText(body)).toBe(example.guidance);
	expect(visibleText(body)).toContain('Due first, then by time. A title opens the detail dialog');
	expect(visibleText(body)).toContain('New reminder opens the Chief of Staff chat with "R"');
});

test('a different guidance text replaces the example text', () => {
	const props = {
		guidance: 'Overdue first, then by time. A title opens the reminder. Snooze moves it to later.'
	};
	const body = render(HubRemindersHelperText, { props }).body;
	expect(visibleText(body)).toBe(props.guidance);
	expect(visibleText(body)).not.toContain('Due first');
});
