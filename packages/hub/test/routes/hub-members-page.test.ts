import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubMembersPage, {
	example
} from '../../src/components/planning-collaboration/HubMembersPage.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const approved = [
	'Harness Hub Home Tasks Reminders Lists Agents Projects Scheduled Plans Settings',
	'Members of Harness Invite someone',
	'People All projects',
	'Daniel Fugere Signed in with Google Owner',
	'Maya Chen Joined 12 Nov Maintainer',
	'Luis Ortega Pending Invited 2 days ago Viewer'
].join(' ');

test('HubMembersPage shows its approved design in reading order', () => {
	const { body } = render(HubMembersPage, { props: {} });
	expect(visibleText(body)).toBe(approved);
	expect(body.match(/aria-current="page"/g)).toHaveLength(1);
});

test('HubMembersPage shows the title and people its caller supplies', () => {
	const people = {
		...example.people,
		members: [
			{
				name: 'Ada Park',
				detail: 'Invited today',
				role: 'Viewer',
				invite: { status: 'pending' as const, invitedAt: '2026-12-05' }
			}
		]
	};
	const { body } = render(HubMembersPage, { props: { title: 'Members of Nudge', people } });
	expect(visibleText(body)).toContain('Members of Nudge Invite someone');
	expect(visibleText(body)).toContain('Ada Park Pending Invited today Viewer');
	expect(visibleText(body)).not.toContain('Maya Chen');
});

test('HubMembersPage announces the invite dialog only when a caller opens one', () => {
	expect(render(HubMembersPage, { props: {} }).body).not.toContain('aria-haspopup');
	const { body } = render(HubMembersPage, { props: { onInvite: () => {} } });
	expect(body).toContain('aria-haspopup="dialog"');
});
