import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersHelperText, {
	example
} from '../../../../src/built/components/planning-collaboration/HubRemindersHelperText.svelte';

test('the helper text shows the list order, the title action and the New reminder action', () => {
	const body = render(HubRemindersHelperText, { props: example }).body;
	expect(body).toContain(
		'Due first, then by time. A title opens the detail dialog (full text, Done, Snooze until). New reminder opens the Chief of Staff chat with "R"'
	);
});

test('the helper text renders whatever guidance the composing part passes', () => {
	const body = render(HubRemindersHelperText, {
		props: { text: 'Overdue first, then by day. Open a title to edit it.' }
	}).body;
	expect(body).toContain('Overdue first, then by day. Open a title to edit it.');
	expect(body).not.toContain('Due first, then by time.');
});
