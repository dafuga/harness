import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubTaskDetailTaskHeader, {
	example
} from '../../../src/components/planning-collaboration/HubTaskDetailTaskHeader.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubTaskDetailTaskHeader shows its design', () => {
	const design = render(HubTaskDetailTaskHeader, { props: example });
	expect(visibleText(design.body)).toBe('Needs you Delta · started 14:05 Ship the Delta importer');

	const other = render(HubTaskDetailTaskHeader, {
		props: {
			statusLine: 'Atlas · started 09:12',
			badge: 'Blocked',
			title: 'Move Atlas to the new server'
		}
	});
	expect(visibleText(other.body)).toBe(
		'Blocked Atlas · started 09:12 Move Atlas to the new server'
	);
});
