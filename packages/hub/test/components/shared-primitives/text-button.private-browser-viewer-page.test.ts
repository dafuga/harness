import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TextButton, {
	example,
	examples
} from '../../../src/components/shared-primitives/TextButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The text inside the rendered button: its accessible name, since it has no aria-label. */
const buttonText = (body: string) =>
	visibleText(body.match(/<button[\s\S]*?<\/button>/)?.[0] ?? '');

const source = readFileSync(
	new URL('../../../src/components/shared-primitives/TextButton.svelte', import.meta.url),
	'utf8'
);
const ruleBody = (selector: RegExp) => source.match(selector)?.[1] ?? '';

test('TextButton solid-primary shows the label each of two different prop sets gives it', () => {
	const page = render(TextButton, { props: examples.PrivateBrowserViewerPage });
	expect(visibleText(page.body)).toBe('Take over');
	const other = render(TextButton, {
		props: { label: 'End session', appearance: 'solid-primary' }
	});
	expect(visibleText(other.body)).toBe('End session');
});

test('TextButton solid-primary is a button named by its label and carries the variant class', () => {
	const { body } = render(TextButton, { props: examples.PrivateBrowserViewerPage });
	const tag = body.match(/<button[^>]*>/)?.[0] ?? '';
	expect(tag).toMatch(/\stype="button"/);
	expect(tag).toContain('text-button text-button-solid-primary');
	expect(buttonText(body)).toBe('Take over');
});

test('TextButton solid-primary paints the approved gold box from theme tokens, with no literal colour', () => {
	const rule = ruleBody(/\.text-button\.text-button-solid-primary\s*\{([^}]*)\}/);
	expect(rule).toContain('width: 96px;');
	expect(rule).toContain('height: 34px;');
	expect(rule).toContain('min-width: 0;');
	expect(rule).toContain('padding: 0 var(--hx-space-16);');
	expect(rule).toContain('border: 0;');
	expect(rule).toContain('border-radius: var(--hx-radius-small);');
	expect(rule).toContain('background: var(--hx-color-primary);');
	expect(rule).toContain('color: var(--hx-color-primary-contrast);');
	expect(rule).toContain('line-height: normal;');
	expect(rule).toContain('letter-spacing: normal;');
	expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
});

test('TextButton solid-primary dims and blocks a disabled control like the other filled variants', () => {
	const disabled = ruleBody(/\.text-button\.text-button-solid-primary:disabled\s*\{([^}]*)\}/);
	expect(disabled).toContain('cursor: not-allowed;');
	expect(disabled).toContain('opacity: 0.4;');
	const { body } = render(TextButton, {
		props: { ...examples.PrivateBrowserViewerPage, busy: true }
	});
	expect(body).toMatch(/<button[^>]*\sdisabled[\s>=]/);
});

test('TextButton without solid-primary keeps the class and sizes other pages draw', () => {
	const plain = render(TextButton, { props: example }).body;
	expect(buttonText(plain)).toBe('Get a new code');
	const classes = (plain.match(/class="([^"]*)"/)?.[1] ?? '').split(' ');
	expect(classes).toContain('text-button');
	expect(classes.filter((name) => name.startsWith('text-button-'))).toEqual([]);
	const base = ruleBody(/\n\t\.text-button \{([^}]*)\}/);
	expect(base).toContain('min-width: 146px;');
	expect(base).toContain('height: var(--hx-text-button-height, 40px);');
});

test('TextButton examples.PrivateBrowserViewerPage passes the Take over label as data, with its variant', () => {
	expect(Object.keys(examples)).toEqual(['PrivateBrowserViewerPage']);
	expect(examples.PrivateBrowserViewerPage.label).toBe('Take over');
	expect(examples.PrivateBrowserViewerPage.appearance).toBe('solid-primary');
});
