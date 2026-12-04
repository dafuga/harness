import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubInviteDialogRoleSelector from '../../../src/components/planning-collaboration/HubInviteDialogRoleSelector.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const designProps = {
	label: 'Role',
	roleText: 'Comment · read and leave comments',
	expanded: true,
	listboxId: 'hub-invite-role-listbox',
	rows: [
		{ text: 'Write · read, comment and ask AI', selected: false },
		{ text: 'Comment · read and leave comments', selected: true },
		{ text: 'Read · browse only', selected: false }
	]
};

const otherProps = {
	label: 'Access level',
	roleText: 'Read · browse only',
	expanded: false,
	listboxId: 'other-role-listbox',
	rows: [
		{ text: 'Admin · manage members', selected: true },
		{ text: 'Viewer · view only', selected: false }
	]
};

test('HubInviteDialogRoleSelector shows the design role selector text', () => {
	const { body } = render(HubInviteDialogRoleSelector, { props: designProps as never });
	expect(visibleText(body)).toBe(
		'Role Comment · read and leave comments Write · read, comment and ask AI Comment · read and leave comments Read · browse only'
	);
});

test('HubInviteDialogRoleSelector shows the text of other props', () => {
	const { body } = render(HubInviteDialogRoleSelector, { props: otherProps as never });
	expect(visibleText(body)).toBe(
		'Access level Read · browse only Admin · manage members Viewer · view only'
	);
});
