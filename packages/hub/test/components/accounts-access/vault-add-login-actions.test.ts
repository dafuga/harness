import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultAddLoginActions from '../../../src/components/accounts-access/VaultAddLoginActions.svelte';

test('the Add login choices are three plain buttons, usable until busy', () => {
	const { body } = render(VaultAddLoginActions, { props: {} });
	expect(body.match(/<button type="button"/g)).toHaveLength(3);
	expect(body).not.toContain(' disabled');
});
