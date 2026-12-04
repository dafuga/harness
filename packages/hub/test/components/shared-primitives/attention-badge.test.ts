import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AttentionBadge from '../../../src/components/shared-primitives/AttentionBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('AttentionBadge shows the text it is given', () => {
	const { body } = render(AttentionBadge, { props: { text: '1 needs you' } });
	expect(visibleText(body)).toBe('1 needs you');

	const plural = render(AttentionBadge, { props: { text: '3 need you' } });
	expect(visibleText(plural.body)).toBe('3 need you');
});

test('AttentionBadge marks its visible label for catalog attribution', () => {
	const { body } = render(AttentionBadge, { props: { text: '1 needs you' } });
	expect(body).toMatch(
		/<span[^>]*data-harness-component="attention-badge"[^>]*>1 needs you<\/span>/
	);
});
