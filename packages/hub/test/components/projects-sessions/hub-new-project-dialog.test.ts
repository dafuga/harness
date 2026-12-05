import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubNewProjectDialog from '../../../src/components/projects-sessions/HubNewProjectDialog.svelte';

const children = createRawSnippet(() => ({ render: () => '<hx-p>Dialog body</hx-p>' }));

test('HubNewProjectDialog frames its body under the New project header with Close', () => {
	const { body } = render(HubNewProjectDialog, { props: { open: true, children } });
	expect(body).toContain('New project');
	expect(body).toContain('aria-label="Close"');
	expect(body).toContain('Dialog body');
	expect(body).not.toContain('Schedule');
});

test('HubNewProjectDialog draws nothing while closed', () => {
	const { body } = render(HubNewProjectDialog, { props: { open: false, children } });
	expect(body).not.toContain('New project');
	expect(body).not.toContain('Dialog body');
});
