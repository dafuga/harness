import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import FlowStepChip from '../../../src/components/shared-primitives/FlowStepChip.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('FlowStepChip shows each step name it is given', () => {
	const session = render(FlowStepChip, { props: { label: 'Session' } });
	expect(visibleText(session.body)).toBe('Session');

	const phone = render(FlowStepChip, { props: { label: 'Phone' } });
	expect(visibleText(phone.body)).toBe('Phone');
});
