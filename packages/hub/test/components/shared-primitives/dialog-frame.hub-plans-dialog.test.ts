import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame from '../../../src/components/shared-primitives/DialogFrame.svelte';
import { examples } from '../../../src/components/shared-primitives/DialogFrame.examples';

test('Plans dialog renders the approved title, supporting text and close action', () => {
	const { body } = render(DialogFrame, { props: examples.HubPlansDialog });
	const text = body
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

	expect(text).toBe('Plans 4 open · 1 done New plan');
	expect(body).toContain('aria-label="Close"');
});
