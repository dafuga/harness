import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import MemberListRow from '../../../src/components/shared-primitives/MemberListRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('MemberListRow shows the design member, detail and role', () => {
	const { body } = render(MemberListRow, {
		props: { name: 'Daniel Fugere', detail: 'Signed in with Google', role: 'Owner' }
	});
	expect(visibleText(body)).toBe('Daniel Fugere Signed in with Google Owner');
	expect(body).toContain('<svg');
	expect(body).toContain('<circle');
	expect(body).toContain('<path');
});

test('MemberListRow shows whichever member it is given', () => {
	const { body } = render(MemberListRow, {
		props: { name: 'Ana Lima', detail: 'Invited by email', role: 'Member' }
	});
	expect(visibleText(body)).toBe('Ana Lima Invited by email Member');
});
