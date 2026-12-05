import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import RoleOptionList from '../../../src/components/shared-primitives/RoleOptionList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('RoleOptionList shows the three role options of the design', () => {
	const { body } = render(RoleOptionList, {
		props: {
			rows: [
				{ text: 'Write · read, comment and ask AI', selected: false },
				{ text: 'Comment · read and leave comments', selected: true },
				{ text: 'Read · browse only', selected: false }
			]
		}
	});
	expect(visibleText(body)).toBe(
		'Write · read, comment and ask AI Comment · read and leave comments Read · browse only'
	);
});

test('RoleOptionList shows whichever options it is given', () => {
	const { body } = render(RoleOptionList, {
		props: {
			rows: [
				{ text: 'Admin · manage members', selected: true },
				{ text: 'Viewer · look only', selected: false }
			]
		}
	});
	expect(visibleText(body)).toBe('Admin · manage members Viewer · look only');
});
