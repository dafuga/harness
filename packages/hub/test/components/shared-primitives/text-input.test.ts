import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TextInput from '../../../src/components/shared-primitives/TextInput.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The opening tag of the rendered native input (the compiler turns <hx-input-text> into <input>). */
const atomTag = (body: string) => body.match(/<input\b[^>]*>/)?.[0] ?? '';

/** The scoping class Svelte appends after `text-input`. */
const classPattern = /\sclass="text-input(\s[^"]*)?"/;

test('TextInput shows no visible text and forwards only the approved input attributes', () => {
	const empty = render(TextInput, { props: {} });
	const withValue = render(TextInput, { props: { value: 'Example draft' } });
	const withAttributes = render(TextInput, {
		props: {
			id: 'example-code',
			placeholder: 'Example code',
			inputmode: 'numeric',
			pattern: '[0-9]{6}',
			maxlength: 6,
			autocomplete: 'one-time-code',
			'aria-label': 'Example six-digit code',
			'aria-describedby': 'example-code-hint'
		}
	});
	expect(visibleText(empty.body)).toBe('');
	expect(visibleText(withValue.body)).toBe('');
	expect(visibleText(withAttributes.body)).toBe('');

	// Defaults add no optional attributes.
	expect(atomTag(empty.body)).not.toMatch(
		/\s(id|placeholder|inputmode|pattern|maxlength|autocomplete|aria-label|aria-describedby)=/
	);
	expect(atomTag(empty.body)).toContain('data-harness-component="text-input"');
	expect(atomTag(empty.body)).toMatch(classPattern);

	// The opt-in numeric presentation renders each forwarded attribute once.
	const tag = atomTag(withAttributes.body);
	expect(tag).toContain('data-harness-component="text-input"');
	expect(tag).toMatch(classPattern);
	expect(tag).toContain('id="example-code"');
	expect(tag).toContain('placeholder="Example code"');
	expect(tag).toContain('inputmode="numeric"');
	expect(tag).toContain('pattern="[0-9]{6}"');
	expect(tag).toContain('maxlength="6"');
	expect(tag).toContain('autocomplete="one-time-code"');
	expect(tag).toContain('aria-label="Example six-digit code"');
	expect(tag).toContain('aria-describedby="example-code-hint"');
});
