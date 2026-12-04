import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ProgressBar from '../../../src/components/shared-primitives/ProgressBar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ProgressBar renders a track and fill with no visible text for each prop set', () => {
	const partial = render(ProgressBar, { props: { label: 'Plan progress', value: 2, max: 5 } });
	const complete = render(ProgressBar, { props: { label: 'Release progress', value: 3, max: 3 } });
	expect(visibleText(partial.body)).toBe('');
	expect(visibleText(complete.body)).toBe('');
});
