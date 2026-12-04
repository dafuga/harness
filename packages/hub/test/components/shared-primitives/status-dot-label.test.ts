import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusDotLabel from '../../../src/components/shared-primitives/StatusDotLabel.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatusDotLabel shows the status word it is given', () => {
	const blocked = render(StatusDotLabel, { props: { text: 'Blocked' } });
	expect(visibleText(blocked.body)).toBe('Blocked');

	const inProgress = render(StatusDotLabel, { props: { text: 'In progress' } });
	expect(visibleText(inProgress.body)).toBe('In progress');
});
