import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersHelperText from '../../../src/components/planning-collaboration/HubRemindersHelperText.svelte';

const first =
	'Due first, then by time. A title opens the detail dialog (full text, Done, Snooze until). New reminder opens the Chief of Staff chat with "R"';
const second =
	'Due first, then by time. A title opens the detail dialog. New reminder opens the Chief of Staff chat with "Call the dentist" ready.';

test('the helper text shows the guidance paragraph it is given', () => {
	const { body } = render(HubRemindersHelperText, { props: { text: first } });
	expect(body).toContain('hub-reminders-helper-text');
	expect(body).toContain(first);
	expect(body).toContain('opens the Chief of Staff chat with "R"');
});

test('the helper text renders different props rather than a fixed paragraph', () => {
	const { body } = render(HubRemindersHelperText, { props: { text: second } });
	expect(body).toContain('Call the dentist');
	expect(body).not.toContain('Snooze until). New reminder');
});
