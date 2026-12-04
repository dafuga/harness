import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TextButton, { example } from '../../../src/components/shared-primitives/TextButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TextButton shows the label it is given', () => {
	const design = render(TextButton, { props: example });
	expect(visibleText(design.body)).toBe('Get a new code');
	expect(design.body).toMatch(/<button[^>]*\stype="button"/);
	const other = render(TextButton, { props: { label: 'Request another code' } });
	expect(visibleText(other.body)).toBe('Request another code');
	const submit = render(TextButton, {
		props: { label: 'Send', type: 'submit', busy: true, appearance: 'primary' }
	});
	const tag = submit.body.match(/<button[^>]*>/)?.[0] ?? '';
	expect(tag).toMatch(/\stype="submit"/);
	expect(tag).toMatch(/\sdisabled[\s>=]/);
	expect(tag).toContain('aria-busy="true"');
	expect(tag).toContain('text-button-primary');
});
