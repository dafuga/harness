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

test('the takeover variant shows the title it is given, as a heading', () => {
	const { body } = render(PageHeader, {
		props: { title: 'The agent needs you to enter a password', variant: 'takeover' }
	});
	expect(visibleText(body)).toBe('The agent needs you to enter a password');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>The agent needs you to enter a password<\/(?:hx-)?h2>/);
	expect(body).toContain('data-variant="takeover"');
});

test('the takeover variant renders a second, different title from its own props', () => {
	const { body } = render(PageHeader, {
		props: { title: 'The agent needs you to enter a passcode', variant: 'takeover' }
	});
	expect(visibleText(body)).toBe('The agent needs you to enter a passcode');
});

test('the PrivateTakeoverDialog example reproduces the design title', () => {
	const { body } = render(PageHeader, { props: examples.PrivateTakeoverDialog });
	expect(visibleText(body)).toBe('The agent needs you to enter a password');
});
