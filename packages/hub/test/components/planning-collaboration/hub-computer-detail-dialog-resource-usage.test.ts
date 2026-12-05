import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubComputerDetailDialogResourceUsage from '../../../src/components/planning-collaboration/HubComputerDetailDialogResourceUsage.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubComputerDetailDialogResourceUsage shows its design', () => {
	const { body } = render(HubComputerDetailDialogResourceUsage, {
		props: {
			rows: [
				{ label: 'RAM', value: '{free} GB free of {total} GB' },
				{ label: 'CPU · 1 minute', value: '{load} load / {cores} · {free} estimated free cores' },
				{ label: 'Startup disk', value: '{free} GB free' }
			]
		}
	});
	expect(visibleText(body)).toContain('RAM {free} GB free of {total} GB');
	expect(visibleText(body)).toContain(
		'CPU · 1 minute {load} load / {cores} · {free} estimated free cores'
	);
	expect(visibleText(body)).toContain('Startup disk {free} GB free');
});

test('HubComputerDetailDialogResourceUsage renders different props', () => {
	const { body } = render(HubComputerDetailDialogResourceUsage, {
		props: {
			rows: [
				{ label: 'RAM', value: '8 GB free of 16 GB' },
				{ label: 'CPU · 1 minute', value: '0.4 load / 8 · 6 estimated free cores' },
				{ label: 'Startup disk', value: '120 GB free' }
			]
		}
	});
	expect(visibleText(body)).toContain('RAM 8 GB free of 16 GB');
	expect(visibleText(body)).toContain('CPU · 1 minute 0.4 load / 8 · 6 estimated free cores');
	expect(visibleText(body)).toContain('Startup disk 120 GB free');
});
