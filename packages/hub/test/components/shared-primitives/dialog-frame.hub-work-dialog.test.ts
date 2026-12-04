import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame, {
	examples
} from '../../../src/components/shared-primitives/DialogFrame.svelte';

test('Work frame renders the approved heading and action', () => {
	const { body } = render(DialogFrame, { props: examples.HubWorkDialog });
	expect(body).toContain('Work in progress');
	expect(body).toContain('12 tasks across 6 projects');
	expect(body).toContain('aria-label="×"');
});
