import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import RoleOptionRow from '../../../src/components/shared-primitives/RoleOptionRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('RoleOptionRow shows the role name and its description', () => {
	const comment = render(RoleOptionRow, {
		props: { text: 'Comment · read and leave comments', showIcon: true }
	});
	expect(visibleText(comment.body)).toBe('Comment · read and leave comments');

	const read = render(RoleOptionRow, {
		props: { text: 'Read · browse only', showIcon: false }
	});
	expect(visibleText(read.body)).toBe('Read · browse only');
});
