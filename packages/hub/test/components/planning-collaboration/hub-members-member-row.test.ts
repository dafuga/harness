import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubMembersMemberRow, {
	example
} from '../../../src/components/planning-collaboration/HubMembersMemberRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const second = {
	members: [
		{ name: 'Ada Lovelace', detail: 'Joined 3 Jan', role: 'Viewer' },
		{ name: 'Alan Turing', detail: 'Invited 5 days ago', role: 'Owner', status: 'Pending' }
	]
};

test('HubMembersMemberRow shows each member in order from the example props', () => {
	const { body } = render(HubMembersMemberRow, { props: example });
	expect(visibleText(body)).toContain(
		'Daniel Fugere Signed in with Google Owner Maya Chen Joined 12 Nov Maintainer Luis Ortega Pending Invited 2 days ago Viewer'
	);
});

test('HubMembersMemberRow shows different members from a second prop set', () => {
	const { body } = render(HubMembersMemberRow, { props: second });
	expect(visibleText(body)).toContain(
		'Ada Lovelace Joined 3 Jan Viewer Alan Turing Pending Invited 5 days ago Owner'
	);
});
