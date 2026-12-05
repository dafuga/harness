import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader from '../../../src/components/shared-primitives/PageHeader.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the Plans dialog header shows its title, count line, New plan and Close', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Plans',
			subtitle: '4 open · 1 done',
			variant: 'plans-dialog',
			primaryLabel: 'New plan',
			closeLabel: 'Close'
		}
	});
	expect(visibleText(body)).toBe('Plans 4 open · 1 done New plan');
	expect(body).toMatch(/<button[^>]*class="plans-dialog-new[ "]/);
	expect(body).toContain('aria-label="Close"');
});

test('the Plans dialog header shows different caller-supplied text and labels', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Tasks',
			subtitle: '2 open · 0 done',
			variant: 'plans-dialog',
			primaryLabel: 'New task',
			closeLabel: 'Dismiss'
		}
	});
	expect(visibleText(body)).toBe('Tasks 2 open · 0 done New task');
	expect(body).toContain('aria-label="Dismiss"');
	expect(body).not.toContain('New plan');
});
