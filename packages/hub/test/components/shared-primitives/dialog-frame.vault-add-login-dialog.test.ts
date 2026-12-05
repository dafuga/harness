import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame from '../../../src/components/shared-primitives/DialogFrame.svelte';
import { examples } from '../../../src/components/shared-primitives/DialogFrame.examples';

test('Add login frame uses the approved heading and one Close control', () => {
	const { body } = render(DialogFrame, { props: examples.VaultAddLoginDialog });
	expect(body).toContain('Add login');
	expect(body).toContain('data-variant="vault-add-login"');
	expect(body.match(/aria-label="Close"/g)).toHaveLength(1);
});
