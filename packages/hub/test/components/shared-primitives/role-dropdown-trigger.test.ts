import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import RoleDropdownTrigger from '../../../src/components/shared-primitives/RoleDropdownTrigger.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('RoleDropdownTrigger shows the role text it is given', () => {
	const comment = render(RoleDropdownTrigger, {
		props: {
			roleText: 'Comment · read and leave comments',
			expanded: false,
			listboxId: 'hub-invite-role-listbox'
		}
	});
	expect(visibleText(comment.body)).toBe('Comment · read and leave comments');

	const read = render(RoleDropdownTrigger, {
		props: { roleText: 'Read · view only', expanded: true, listboxId: 'hub-invite-role-other' }
	});
	expect(visibleText(read.body)).toBe('Read · view only');
});
