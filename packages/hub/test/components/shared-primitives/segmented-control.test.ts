import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SegmentedControl, {
	example
} from '../../../src/components/shared-primitives/SegmentedControl.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SegmentedControl shows the Soonest first and By project options of the design', () => {
	const { body } = render(SegmentedControl, { props: example });
	expect(visibleText(body)).toBe('Soonest first By project');
});

test('SegmentedControl shows whichever two options it is given', () => {
	const { body } = render(SegmentedControl, {
		props: {
			options: [
				{ label: 'Newest first', selected: false },
				{ label: 'By component', selected: true }
			]
		}
	});
	expect(visibleText(body)).toBe('Newest first By component');
});
