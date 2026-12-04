import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AnswerAction from '../../../src/components/shared-primitives/AnswerAction.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('AnswerAction shows its design', () => {
	const first = render(AnswerAction, { props: { label: 'Answer' } });
	expect(visibleText(first.body)).toBe('Answer');

	const second = render(AnswerAction, { props: { label: 'Reply' } });
	expect(visibleText(second.body)).toBe('Reply');
});
