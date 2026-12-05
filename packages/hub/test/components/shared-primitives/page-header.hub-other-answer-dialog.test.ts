import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader from '../../../src/components/shared-primitives/PageHeader.svelte';
import { examples } from '../../../src/components/shared-primitives/PageHeader.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the other answer header shows its example title', () => {
	const { body } = render(PageHeader, { props: examples.HubOtherAnswerDialog });
	expect(visibleText(body)).toBe('Other answer');
	expect(body).toContain('data-variant="other-answer-dialog"');
});

test('the other answer header renders caller-supplied title text', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Pick a reply for the agent', variant: 'other-answer-dialog' }
	});
	expect(visibleText(body)).toBe('Pick a reply for the agent');
	expect(body).toMatch(/<(?:hx-)?h1[^>]*>Pick a reply for the agent<\/(?:hx-)?h1>/);
});
