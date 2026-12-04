import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import RoleAndStatusBadge from '../../../src/components/shared-primitives/RoleAndStatusBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('RoleAndStatusBadge shows the role it is given', () => {
	const owner = render(RoleAndStatusBadge, { props: { text: 'Owner' } });
	expect(visibleText(owner.body)).toBe('Owner');

	const pending = render(RoleAndStatusBadge, { props: { text: 'Pending' } });
	expect(visibleText(pending.body)).toBe('Pending');
});
