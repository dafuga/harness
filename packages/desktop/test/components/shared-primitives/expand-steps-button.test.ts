import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ExpandStepsButton from '../../../src/components/shared-primitives/ExpandStepsButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ExpandStepsButton shows its design', () => {
	const collapsed = render(ExpandStepsButton, {
		props: { action: 'Show', count: 6, noun: 'steps', expanded: false }
	});
	expect(visibleText(collapsed.body)).toBe('Show 6 steps');

	const expanded = render(ExpandStepsButton, {
		props: { action: 'Hide', count: 3, noun: 'steps', expanded: true }
	});
	expect(visibleText(expanded.body)).toBe('Hide 3 steps');
});
