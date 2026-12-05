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

/** The opening tag of the close button, found by its accessible name. */
const closeButtonTag = (body: string, name: string) =>
	body.match(/<button[^>]*>/g)?.find((tag) => tag.includes(`aria-label="${name}"`));

test('the Work dialog header shows its title, count line and close control', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Work in progress',
			subtitle: '12 tasks across 6 projects',
			variant: 'work-dialog',
			closeLabel: '×'
		}
	});
	expect(visibleText(body)).toBe('Work in progress 12 tasks across 6 projects');
	expect(body).toMatch(/<(?:hx-)?h1[^>]*>Work in progress<\/(?:hx-)?h1>/);
	expect(closeButtonTag(body, '×')).toMatch(/class="work-dialog-close[ "]/);
});

test('the Work dialog header shows different caller-supplied text and close label', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Pending review',
			subtitle: '3 items across 2 projects',
			variant: 'work-dialog',
			closeLabel: 'Dismiss'
		}
	});
	expect(visibleText(body)).toBe('Pending review 3 items across 2 projects');
	expect(closeButtonTag(body, 'Dismiss')).toBeDefined();
	expect(body).not.toContain('Work in progress');
	expect(body).not.toContain('aria-label="×"');
});
