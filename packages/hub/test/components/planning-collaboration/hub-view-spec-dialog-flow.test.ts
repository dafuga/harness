import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubViewSpecDialogFlow from '../../../src/components/planning-collaboration/HubViewSpecDialogFlow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubViewSpecDialogFlow shows its heading and each step', () => {
	const design = render(HubViewSpecDialogFlow, {
		props: { title: 'Flow', steps: ['Session', 'Queue', 'Sender', 'Phone'] }
	});
	expect(visibleText(design.body)).toBe('Flow Session Queue Sender Phone');

	const other = render(HubViewSpecDialogFlow, {
		props: { title: 'Review', steps: ['Agent', 'Inbox', 'Mailer', 'Mobile'] }
	});
	expect(visibleText(other.body)).toBe('Review Agent Inbox Mailer Mobile');
});
