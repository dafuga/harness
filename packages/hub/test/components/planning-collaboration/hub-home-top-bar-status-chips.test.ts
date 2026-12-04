import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubHomeTopBarStatusChips, {
	example
} from '../../../src/components/planning-collaboration/HubHomeTopBarStatusChips.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubHomeTopBarStatusChips shows its design', () => {
	const design = render(HubHomeTopBarStatusChips, { props: example });
	expect(visibleText(design.body)).toBe(
		'Home Laptop overloaded 3 need you 2 reminders due 1 login needed'
	);

	const other = render(HubHomeTopBarStatusChips, {
		props: {
			title: 'Inbox',
			chips: [
				{
					label: '5 waiting',
					icon: { laptop: false, dot: false, bell: false, login: true },
					tone: { error: false, info: true }
				}
			]
		}
	});
	expect(visibleText(other.body)).toBe('Inbox 5 waiting');
});
