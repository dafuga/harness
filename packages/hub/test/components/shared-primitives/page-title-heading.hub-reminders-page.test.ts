import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageTitleHeading, {
	examples
} from '../../../src/components/shared-primitives/PageTitleHeading.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const source = readFileSync(
	fileURLToPath(
		new URL('../../../src/components/shared-primitives/PageTitleHeading.svelte', import.meta.url)
	),
	'utf8'
);

test('PageTitleHeading top-bar variant shows the approved Reminders title as its h1', () => {
	const { body } = render(PageTitleHeading, { props: examples.HubRemindersPage });
	expect(visibleText(body)).toBe('Reminders');
	expect(body).toMatch(/<(?:hx-)?h1\b[^>]*data-variant="top-bar"[^>]*>Reminders<\/(?:hx-)?h1>/);
});

test('PageTitleHeading top-bar variant shows a different title from different props', () => {
	const { body } = render(PageTitleHeading, {
		props: { label: 'Tracker · Inbox', variant: 'top-bar' }
	});
	expect(visibleText(body)).toBe('Tracker · Inbox');
	expect(body).toContain('data-variant="top-bar"');
	expect(body).not.toContain('Reminders');
});

test('PageTitleHeading without a variant draws no top-bar marker', () => {
	const { body } = render(PageTitleHeading, { props: { label: 'Tracker · Inbox' } });
	expect(visibleText(body)).toBe('Tracker · Inbox');
	expect(body).not.toContain('data-variant');
});

test('PageTitleHeading top-bar rule paints the design size, weight, line height and token colour', () => {
	const start = source.indexOf(".page-title-heading[data-variant='top-bar']");
	expect(start).toBeGreaterThan(-1);
	const rule = source.slice(start, source.indexOf('}', start));
	expect(rule).toContain('width: max-content;');
	expect(rule).toContain('height: 27px;');
	expect(rule).toContain('font-weight: 600;');
	expect(rule).toContain('line-height: 25.2px;');
	expect(rule).toContain('letter-spacing: normal;');
	expect(source).toContain('color: var(--hx-color-text);');
	expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
});
