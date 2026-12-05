import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame from '../../../src/components/shared-primitives/DialogFrame.svelte';
import { examples } from '../../../src/components/shared-primitives/DialogFrame.examples';

test('Account Menu frame uses the Menu heading and one Close control', () => {
	const { body } = render(DialogFrame, { props: examples.HubAccountMenuDialog });
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Menu<\/(?:hx-)?h2>/);
	expect(body).toContain('data-variant="account-menu-dialog"');
	expect(body.match(/aria-label="Close"/g)).toHaveLength(1);
});
