import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ApprovalCodeInput, {
	example
} from '../../../src/components/shared-primitives/ApprovalCodeInput.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ApprovalCodeInput shows its placeholder and names its control from its props', () => {
	const first = render(ApprovalCodeInput, { props: example });
	const second = render(ApprovalCodeInput, {
		props: {
			placeholder: 'Enter the approval code',
			ariaLabel: 'Approval code',
			value: '000123',
			numeric: true,
			describedBy: 'code-help',
			disabled: true
		}
	});
	expect(visibleText(first.body)).toBe('');
	expect(first.body).toContain(`placeholder="${example.placeholder}"`);
	expect(first.body).toContain(`aria-label="${example.ariaLabel}"`);
	expect(visibleText(second.body)).toBe('');
	expect(second.body).toContain('placeholder="Enter the approval code"');
	expect(second.body).toContain('aria-label="Approval code"');
	expect(second.body).toContain('value="000123"');
	expect(second.body).toContain('inputmode="numeric"');
	expect(second.body).toContain('maxlength="6"');
	expect(second.body).toContain('aria-describedby="code-help"');
	expect(second.body).toContain('disabled');
});
