import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DesignCanvasList, {
	example
} from '../../../src/components/planning-collaboration/HubDesignsDesignCanvasList.svelte';

test('the approved Designs fixture includes six rows and all three statuses', () => {
	const { body } = render(DesignCanvasList, { props: example });

	expect(body.match(/<(?:hx-)?li\b/g)).toHaveLength(6);
	expect(body).toMatch(
		/Tracker inbox page[\s\S]+waiting for review[\s\S]+Vault requests page[\s\S]+approved 3 Dec/
	);
	expect(body).toMatch(/Model picker dialog[\s\S]+redraw requested[\s\S]+Hub settings home/);
});
