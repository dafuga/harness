import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ResourceMetricsList from '../../../src/components/shared-primitives/ResourceMetricsList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ResourceMetricsList shows the design rows', () => {
	const { body } = render(ResourceMetricsList, {
		props: {
			rows: [
				{ label: 'RAM', value: '{free} GB free of {total} GB', labelWidth: 32, valueWidth: 176 },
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
		'RAM {free} GB free of {total} GB CPU · 1 minute {load} load / {cores} · {free} estimated free cores Startup disk {free} GB free'
	);
});

test('ResourceMetricsList shows other rows it is given', () => {
	const { body } = render(ResourceMetricsList, {
		props: {
			rows: [{ label: 'RAM', value: '12 GB free of 32 GB', labelWidth: 32, valueWidth: 176 }]
		}
	});
	expect(visibleText(body)).toBe('RAM 12 GB free of 32 GB');
});
