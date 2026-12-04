import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DoneButton from '../../../src/components/shared-primitives/DoneButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DoneButton shows its label as the button text', () => {
	const { body } = render(DoneButton, { props: { label: 'Done' } });
	expect(visibleText(body)).toBe('Done');
});

test('DoneButton shows a different label passed by its caller', () => {
	const { body } = render(DoneButton, { props: { label: 'Finish' } });
	expect(visibleText(body)).toBe('Finish');
});
