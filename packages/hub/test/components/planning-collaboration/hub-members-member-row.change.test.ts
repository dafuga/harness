import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubMembersMemberRow from '../../../src/components/planning-collaboration/HubMembersMemberRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const invitedRow = {
	members: [
		{ name: 'Ada Lovelace', detail: 'Joined 3 Jan', role: 'Viewer' },
		{ name: 'Alan Turing', detail: 'Invited 5 days ago', role: 'Owner', status: 'Pending' }
	]
};

test('HubMembersMemberRow puts Pending beside the invited name, before the detail and role', () => {
	const { body } = render(HubMembersMemberRow, { props: invitedRow });
	expect(visibleText(body)).toBe(
		'Ada Lovelace Joined 3 Jan Viewer Alan Turing Pending Invited 5 days ago Owner'
	);
	const nameLines = [...body.matchAll(/<div class="person-name-line[\s\S]*?<\/div>/g)].map((m) =>
		visibleText(m[0])
	);
	expect(nameLines).toEqual(['Ada Lovelace', 'Alan Turing Pending']);
});

test('HubMembersMemberRow shows no Pending pill for active members', () => {
	const { body } = render(HubMembersMemberRow, {
		props: {
			members: [{ name: 'Maya Chen', detail: 'Joined 12 Nov', role: 'Maintainer' }]
		}
	});
	expect(visibleText(body)).toBe('Maya Chen Joined 12 Nov Maintainer');
	expect(body).not.toContain('member-status-chip');
});
