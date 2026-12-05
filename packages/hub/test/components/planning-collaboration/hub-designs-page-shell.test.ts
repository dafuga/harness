import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubDesignsPageShell from '../../../src/components/planning-collaboration/HubDesignsPageShell.svelte';

test('the Designs shell renders shared navigation, heading, creation control and list content', () => {
	const { body } = render(HubDesignsPageShell, {
		props: {
			items: [{ label: 'Projects', href: '/projects' }],
			settings: { label: 'Settings', href: '/settings' },
			onNewDesign: () => {},
			children: createRawSnippet(() => ({ render: () => '<p>Design canvases</p>' }))
		}
	});

	expect(body).toContain('Harness · Designs');
	expect(body).toContain('data-harness-component="sidebar"');
	expect(body).toContain('href="/projects"');
	expect(body).toContain('data-harness-component="add-design-button"');
	expect(body).toContain('Design canvases');
});
