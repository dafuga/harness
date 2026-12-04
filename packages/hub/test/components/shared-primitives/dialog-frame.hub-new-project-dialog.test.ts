import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame, {
	examples
} from '../../../src/components/shared-primitives/DialogFrame.svelte';

test('New project frame preserves its title and Close action', () => {
	const { body } = render(DialogFrame, { props: examples.HubNewProjectDialog });
	expect(body).toContain('New project');
	expect(body).toContain('aria-label="Close"');
});
