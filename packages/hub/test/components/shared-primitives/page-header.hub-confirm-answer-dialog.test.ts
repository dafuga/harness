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

test('the confirm answer header shows its example title beside the answer icon', () => {
	const { body } = render(PageHeader, { props: examples.HubConfirmAnswerDialog });
	expect(visibleText(body)).toBe('Confirm answer');
	expect(body).toContain('data-variant="confirm-answer-dialog"');
	expect(body).toContain('page-header-mark');
});

test('the confirm answer header renders caller-supplied title text', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Approve the deploy', variant: 'confirm-answer-dialog' }
	});
	expect(visibleText(body)).toBe('Approve the deploy');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Approve the deploy<\/(?:hx-)?h2>/);
});
