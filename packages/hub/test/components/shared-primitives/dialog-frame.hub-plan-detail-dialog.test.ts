import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame from '../../../src/components/shared-primitives/DialogFrame.svelte';
import { examples } from '../../../src/components/shared-primitives/DialogFrame.examples';

test('Plan Detail renders the approved title, supporting text and close action', () => {
	const { body } = render(DialogFrame, { props: examples.HubPlanDetailDialog });
	const text = body
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

	expect(text).toBe('[plan title] [project name] · [state label]');
	expect(body).toContain('aria-label="Close"');
});
