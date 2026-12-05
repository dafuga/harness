import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TurnOffButton from '../../../src/components/shared-primitives/TurnOffButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TurnOffButton shows its design', () => {
	const first = render(TurnOffButton, { props: { label: 'Turn off on this device' } });
	expect(visibleText(first.body)).toBe('Turn off on this device');

	const second = render(TurnOffButton, { props: { label: 'Turn off on this laptop' } });
	expect(visibleText(second.body)).toBe('Turn off on this laptop');
});
