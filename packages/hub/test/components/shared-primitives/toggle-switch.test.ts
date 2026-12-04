import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ToggleSwitch from '../../../src/components/shared-primitives/ToggleSwitch.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ToggleSwitch draws no visible text for either state', () => {
	const off = render(ToggleSwitch, { props: { checked: false } }).body;
	const on = render(ToggleSwitch, { props: { checked: true } }).body;
	expect([visibleText(off), visibleText(on)]).toEqual(['', '']);
});
