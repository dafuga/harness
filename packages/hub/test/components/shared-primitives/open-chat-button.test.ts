import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import OpenChatButton from '../../../src/components/shared-primitives/OpenChatButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('OpenChatButton shows its label from props', () => {
	const first = render(OpenChatButton, { props: { label: 'Open chat' } });
	expect(visibleText(first.body)).toBe('Open chat');

	const second = render(OpenChatButton, { props: { label: 'Open thread' } });
	expect(visibleText(second.body)).toBe('Open thread');
});
