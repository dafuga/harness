import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame from '../../../src/components/shared-primitives/DialogFrame.svelte';
import { examples } from '../../../src/components/shared-primitives/DialogFrame.examples';

test('Spec review frame renders the approved heading and Close action', () => {
	const { body } = render(DialogFrame, { props: examples.HubViewSpecDialog });
	expect(body).toContain('Spec review');
	expect(body).toContain('Notes app · notification-service.md · PR 12');
	expect(body).toContain('aria-label="Close"');
});
