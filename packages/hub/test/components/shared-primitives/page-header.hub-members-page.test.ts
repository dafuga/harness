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

test('the Members heading renders its title as a level-one heading only', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Members of Harness', variant: 'heading' }
	});
	expect(visibleText(body)).toBe('Members of Harness');
	expect(body).toMatch(/<(?:hx-)?h1[^>]*>Members of Harness<\/(?:hx-)?h1>/);
	expect(body).not.toContain('<button');
});

test('the Members heading shows a different caller-supplied title', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Guests of Harness', variant: 'heading' }
	});
	expect(visibleText(body)).toBe('Guests of Harness');
	expect(body).not.toContain('Members of Harness');
});

test('the HubMembersPage example renders the Members of Harness title', () => {
	const { body } = render(PageHeader, { props: examples.HubMembersPage });
	expect(visibleText(body)).toBe('Members of Harness');
});
