import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ExclusionList, {
	example
} from '../../../src/components/shared-primitives/ExclusionList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ExclusionList lists each row text from its props', () => {
	const exampleRender = render(ExclusionList, { props: example });
	const otherRender = render(ExclusionList, {
		props: { rows: [{ text: 'Calls' }, { text: 'Weekends' }] }
	});

	expect(visibleText(exampleRender.body)).toBe('Email and SMS Quiet hours');
	expect(visibleText(otherRender.body)).toBe('Calls Weekends');
});
