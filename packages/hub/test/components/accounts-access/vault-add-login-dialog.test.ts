import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultAddLoginDialog, {
	example
} from '../../../src/components/accounts-access/VaultAddLoginDialog.svelte';

test('the open Add login dialog shows the approved request and its three choices', () => {
	const { body } = render(VaultAddLoginDialog, { props: { ...example, open: true } });
	for (const text of ['Add login', 'Add a login for npm', 'npmjs.com', 'Studio Mac', '45s']) {
		expect(body).toContain(text);
	}
	for (const choice of ['Review with Face ID', 'Add with Face ID', 'Deny']) {
		expect(body).toContain(choice);
	}
	expect(body.match(/aria-label="Close"/g)).toHaveLength(1);
});

test('a closed Add login dialog draws nothing and a busy one disables every choice', () => {
	expect(render(VaultAddLoginDialog, { props: example }).body).not.toContain('Add login');
	const { body } = render(VaultAddLoginDialog, { props: { ...example, open: true, busy: true } });
	expect(body.match(/<button[^>]*class="action [^>]*disabled/g)).toHaveLength(3);
});
