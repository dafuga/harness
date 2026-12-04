import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import RequestCard from '../../../src/components/shared-primitives/RequestCard.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('RequestCard shows its title and detail row', () => {
	const { body } = render(RequestCard, {
		props: { title: 'Rotate OpenAI key', detail: 'Password for Personal account' }
	});
	expect(visibleText(body)).toBe('Rotate OpenAI key Password for Personal account');
});

test('RequestCard shows other props in the same two rows', () => {
	const { body } = render(RequestCard, {
		props: { title: 'Rotate Anthropic key', detail: 'Password for Work account' }
	});
	expect(visibleText(body)).toBe('Rotate Anthropic key Password for Work account');
});
