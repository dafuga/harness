import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame from '../../../src/components/shared-primitives/DialogFrame.svelte';
import { examples } from '../../../src/components/shared-primitives/DialogFrame.examples';

test('Scheduled page leaves its title inside the dialog body', () => {
	const children = createRawSnippet(() => ({ render: () => '<h1>Scheduled page</h1>' }));
	const { body } = render(DialogFrame, {
		props: { ...examples.HubScheduledPage, children }
	});
	expect(body).toContain('<h1>Scheduled page</h1>');
	expect(body).not.toContain('data-harness-component="page-header"');
});
