import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultAddLoginRequest, {
	example
} from '../../../src/components/accounts-access/VaultAddLoginRequest.svelte';

test('the Add login request names the site, computer and time left it is given', () => {
	const { body } = render(VaultAddLoginRequest, {
		props: { ...example, computer: 'Travel laptop', timeLeft: '9s' }
	});
	for (const text of ['Add a login for npm', 'npmjs.com', 'Travel laptop', '9s']) {
		expect(body).toContain(text);
	}
	expect(body).not.toContain('Studio Mac');
});
