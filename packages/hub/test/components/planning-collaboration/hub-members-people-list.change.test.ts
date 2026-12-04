import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubMembersPeopleList from '../../../src/components/planning-collaboration/HubMembersPeopleList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const invitedProps = {
	heading: 'People',
	scopeHref: '#all-projects',
	scopeLabel: 'All projects',
	members: [
		{ name: 'Daniel Fugere', detail: 'Signed in with Google', role: 'Owner' },
		{
			name: 'Luis Ortega',
			detail: 'Invited 2 days ago',
			role: 'Viewer',
			invite: { status: 'pending' as const, invitedAt: '2026-12-02T09:00:00Z' }
		}
	]
};

const plainProps = {
	heading: 'Team',
	scopeHref: '/projects/every',
	scopeLabel: 'Every project',
	members: [
		{ name: 'Priya Shah', detail: 'Joined 3 Dec', role: 'Admin' },
		{ name: 'Sam Reyes', detail: 'Invited 1 Dec', role: 'Viewer', status: 'Paused' }
	]
};

test('HubMembersPeopleList maps a pending invitation to Pending and keeps its detail and role', () => {
	const { body } = render(HubMembersPeopleList, { props: invitedProps });
	expect(visibleText(body)).toBe(
		'People All projects Daniel Fugere Signed in with Google Owner Luis Ortega Pending Invited 2 days ago Viewer'
	);
	expect(body).toContain('member-status-chip');
});

test('HubMembersPeopleList passes an existing status through and shows no badge without one', () => {
	const { body } = render(HubMembersPeopleList, { props: plainProps });
	expect(visibleText(body)).toBe(
		'Team Every project Priya Shah Joined 3 Dec Admin Sam Reyes Paused Invited 1 Dec Viewer'
	);
	expect(visibleText(body)).not.toContain('Pending');
	expect(body.match(/member-status-chip/g)?.length).toBe(1);
});
