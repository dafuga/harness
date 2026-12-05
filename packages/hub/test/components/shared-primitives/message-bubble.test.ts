import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import MessageBubble from '../../../src/components/shared-primitives/MessageBubble.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('MessageBubble shows the message text and its time', () => {
	const { body } = render(MessageBubble, {
		props: {
			text: 'Grok Bot finished the staging call tests: 6 of 6 passed. Approve the Nudge production window for Sat 09:00? Rollback is the previous deploy.',
			time: '22:26'
		}
	});
	expect(visibleText(body)).toBe(
		'Grok Bot finished the staging call tests: 6 of 6 passed. Approve the Nudge production window for Sat 09:00? Rollback is the previous deploy. 22:26'
	);
});

test('MessageBubble shows a different message and time', () => {
	const { body } = render(MessageBubble, {
		props: { text: 'Deploy to production finished: 3 of 3 checks passed.', time: '09:15' }
	});
	expect(visibleText(body)).toBe('Deploy to production finished: 3 of 3 checks passed. 09:15');
});
