import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame, {
	examples
} from '../../../src/components/shared-primitives/DialogFrame.svelte';

test('Computer detail frame preserves the name and status', () => {
	const { body } = render(DialogFrame, { props: examples.HubComputerDetailDialog });
	expect(body).toContain('{computer name}');
	expect(body).toContain('{status}');
});
