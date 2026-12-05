import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubOtherAnswerDialogAnswerInput from '../../../src/components/planning-collaboration/HubOtherAnswerDialogAnswerInput.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubOtherAnswerDialogAnswerInput shows its design', () => {
	const design = render(HubOtherAnswerDialogAnswerInput, {
		props: { label: 'Your answer', placeholder: 'Write your answer…' }
	});
	expect(visibleText(design.body)).toBe('Your answer');

	const reply = render(HubOtherAnswerDialogAnswerInput, {
		props: { label: 'Reply', placeholder: 'Type a reply' }
	});
	expect(visibleText(reply.body)).toBe('Reply');
});
