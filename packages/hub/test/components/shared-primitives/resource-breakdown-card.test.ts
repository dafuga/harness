import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ResourceBreakdownCard, {
	example
} from '../../../src/components/shared-primitives/ResourceBreakdownCard.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ResourceBreakdownCard shows its metric rows for two sets of props', () => {
	const first = render(ResourceBreakdownCard, { props: example });
	expect(visibleText(first.body)).toBe(
		'RAM {free} GB free of {total} GB CPU · 1 minute {load} load / {cores} · {free} estimated free cores Startup disk {free} GB free'
	);

	const second = render(ResourceBreakdownCard, {
		props: {
			rows: [
				{ label: 'RAM', value: '12 GB free of 16 GB' },
				{ label: 'CPU · 1 minute', value: '0.4 load / 8 · 6 estimated free cores' },
				{ label: 'Startup disk', value: '120 GB free' }
			]
		}
	});
	expect(visibleText(second.body)).toBe(
		'RAM 12 GB free of 16 GB CPU · 1 minute 0.4 load / 8 · 6 estimated free cores Startup disk 120 GB free'
	);
});
