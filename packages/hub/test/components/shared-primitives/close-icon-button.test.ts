import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CloseIconButton, {
	example
} from '../../../src/components/shared-primitives/CloseIconButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('CloseIconButton draws no visible text and names its control from props', () => {
	const exampleRender = render(CloseIconButton, { props: example });
	const otherRender = render(CloseIconButton, { props: { label: 'Dismiss' } });

	expect(visibleText(exampleRender.body)).toBe('');
	expect(visibleText(otherRender.body)).toBe('');
	expect(exampleRender.body).toContain('aria-label="Close"');
	expect(otherRender.body).toContain('aria-label="Dismiss"');
});
