import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultRequestReviewDialogRequiredVerificationCode from '../../../src/components/planning-collaboration/VaultRequestReviewDialogRequiredVerificationCode.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('VaultRequestReviewDialogRequiredVerificationCode shows its design', () => {
	const first = render(VaultRequestReviewDialogRequiredVerificationCode, {
		props: { heading: 'Required verification code', inputLabel: 'One-time code' }
	});
	expect(visibleText(first.body)).toBe('Required verification code One-time code');
	expect(first.body).toContain('aria-label="One-time code"');

	const second = render(VaultRequestReviewDialogRequiredVerificationCode, {
		props: { heading: 'Approval code', inputLabel: 'Verification code' }
	});
	expect(visibleText(second.body)).toBe('Approval code Verification code');
	expect(second.body).toContain('aria-label="Verification code"');
});
