import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame from '../../../src/components/shared-primitives/DialogFrame.svelte';
import { examples } from '../../../src/components/shared-primitives/DialogFrame.examples';

test('Password import frame uses the approved heading and one Close control', () => {
	const { body } = render(DialogFrame, { props: examples.VaultImportDialog });
	expect(body).toContain('Password import request');
	expect(body).toContain('data-variant="vault-import"');
	expect(body.match(/aria-label="Close"/g)).toHaveLength(1);
});
