import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LabelAndValuePair, {
	example
} from '../../../src/components/shared-primitives/LabelAndValuePair.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('LabelAndValuePair shows the design row', () => {
	const { body } = render(LabelAndValuePair, { props: example });
	expect(visibleText(body)).toBe('RAM {free} GB free of {total} GB');
});

test('LabelAndValuePair shows every repeated row it is given', () => {
	const { body } = render(LabelAndValuePair, {
		props: {
			rows: [
				{
					label: 'CPU · 1 minute',
					value: '{load} load / {cores} · {free} estimated free cores',
					labelWidth: 96,
					valueWidth: 312
				},
				{ label: 'Startup disk', value: '{free} GB free', labelWidth: 80, valueWidth: 88 }
			]
		}
	});
	expect(visibleText(body)).toBe(
		'CPU · 1 minute {load} load / {cores} · {free} estimated free cores Startup disk {free} GB free'
	);
});
