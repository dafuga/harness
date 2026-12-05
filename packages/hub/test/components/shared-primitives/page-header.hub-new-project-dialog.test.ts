import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader from '../../../src/components/shared-primitives/PageHeader.svelte';
import { examples } from '../../../src/components/shared-primitives/PageHeader.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const closeAction = (label: string) =>
	createRawSnippet(() => ({
		render: () =>
			`<button type="button" class="new-project-close" aria-label="${label}"><svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 3l8 8M11 3l-8 8"/></svg></button>`
	}));

test('the new project header shows its title with Close', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'New project',
			variant: 'new-project-dialog',
			closeLabel: 'Close',
			actions: closeAction('Close')
		}
	});
	expect(visibleText(body)).toBe('New project');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>New project<\/(?:hx-)?h2>/);
	expect(body).toMatch(/<button[^>]*class="new-project-close[ "][^>]*aria-label="Close"/);
});

test('the new project header shows different caller-supplied text', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'New repository',
			variant: 'new-project-dialog',
			closeLabel: 'Dismiss',
			actions: closeAction('Dismiss')
		}
	});
	expect(visibleText(body)).toBe('New repository');
	expect(body).toContain('aria-label="Dismiss"');
	expect(body).not.toContain('New project');
});

test('the HubNewProjectDialog example renders its title and Close', () => {
	const { body } = render(PageHeader, { props: examples.HubNewProjectDialog });
	expect(visibleText(body)).toBe('New project');
	expect(body).toContain('aria-label="Close"');
	expect(body).toContain('data-variant="new-project-dialog"');
});
