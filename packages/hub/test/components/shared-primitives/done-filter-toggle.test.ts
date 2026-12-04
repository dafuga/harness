import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DoneFilterToggle from '../../../src/components/shared-primitives/DoneFilterToggle.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DoneFilterToggle shows its design', () => {
	const unchecked = render(DoneFilterToggle, { props: { label: 'Show done', checked: false } });
	expect(visibleText(unchecked.body)).toBe('Show done');
	expect(unchecked.body).toContain('aria-checked="false"');

	const checked = render(DoneFilterToggle, { props: { label: 'Show done', checked: true } });
	expect(visibleText(checked.body)).toBe('Show done');
	expect(checked.body).toContain('aria-checked="true"');
});
