import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AnswerTextarea from '../../../src/components/shared-primitives/AnswerTextarea.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The placeholder a person sees inside the empty field. */
const placeholderOf = (body: string) => body.match(/placeholder="([^"]*)"/)?.[1] ?? '';

test('AnswerTextarea shows its placeholder and label from props', () => {
	const first = render(AnswerTextarea, {
		props: { placeholder: 'Write your answer…', label: 'Your answer' }
	});
	expect(placeholderOf(first.body)).toBe('Write your answer…');
	expect(first.body).toContain('aria-label="Your answer"');
	expect(visibleText(first.body)).toBe('');

	const second = render(AnswerTextarea, {
		props: { placeholder: 'Type a reply…', label: 'Reply' }
	});
	expect(placeholderOf(second.body)).toBe('Type a reply…');
	expect(second.body).toContain('aria-label="Reply"');
	expect(visibleText(second.body)).toBe('');
});
