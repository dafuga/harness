import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubHomePage from '../../src/routes/home/+page.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubHomePage shows its design', () => {
	const { body } = render(HubHomePage, { props: {} as never });
	expect(visibleText(body)).toContain(
		'Home Laptop overloaded 3 need you 2 reminders due 1 login needed Needs you 3 Oldest waiting 40 min Blocked 4 2 waiting on you In progress 7 5 projects Running sessions 9 On 3 computers Computers 3 1 overloaded Quota 95% Resets 21:00'
	);
});
