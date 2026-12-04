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

const designProps = {
	heading: 'People',
	scopeHref: '#all-projects',
	scopeLabel: 'All projects',
	members: [
		{ name: 'Daniel Fugere', detail: 'Signed in with Google', role: 'Owner' },
		{ name: 'Maya Chen', detail: 'Joined 12 Nov', role: 'Maintainer' },
		{
			name: 'Luis Ortega',
			detail: 'Invited 2 days ago',
			role: 'Viewer',
			invite: { status: 'pending' as const, invitedAt: '2026-12-02T09:00:00Z' }
		}
	]
};

const otherProps = {
	heading: 'Team',
	scopeHref: '/projects/every',
	scopeLabel: 'Every project',
	members: [{ name: 'Priya Shah', detail: 'Joined 3 Dec', role: 'Admin' }]
};

test('HubMembersPeopleList shows the design rows', () => {
	const { body } = render(HubMembersPeopleList, { props: designProps });
	expect(visibleText(body)).toBe(
		'People All projects Daniel Fugere Signed in with Google Owner Maya Chen Joined 12 Nov Maintainer Luis Ortega Pending Invited 2 days ago Viewer'
	);
});

test('HubMembersPeopleList shows other props without the design rows', () => {
	const { body } = render(HubMembersPeopleList, { props: otherProps });
	expect(visibleText(body)).toBe('Team Every project Priya Shah Joined 3 Dec Admin');
});
