import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import FaceIDReviewButton from '../../../src/components/shared-primitives/FaceIDReviewButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('FaceIDReviewButton shows the label it is given', () => {
	const first = render(FaceIDReviewButton, { props: { label: 'Review with Face ID' } });
	expect(visibleText(first.body)).toBe('Review with Face ID');
	const second = render(FaceIDReviewButton, { props: { label: 'Confirm with Face ID' } });
	expect(visibleText(second.body)).toBe('Confirm with Face ID');
});
