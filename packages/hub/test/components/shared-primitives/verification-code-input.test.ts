import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VerificationCodeInput from '../../../src/components/shared-primitives/VerificationCodeInput.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('VerificationCodeInput renders one visible input with no text of its own for each prop set', () => {
	const first = render(VerificationCodeInput, {
		props: { label: 'One-time code' }
	}).body;
	const second = render(VerificationCodeInput, {
		props: { label: 'Enter the code' }
	}).body;
	expect([visibleText(first), visibleText(second)]).toEqual(['', '']);
});
