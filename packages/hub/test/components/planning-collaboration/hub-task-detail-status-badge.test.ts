import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubTaskDetailStatusBadge, {
	example
} from '../../../src/components/planning-collaboration/HubTaskDetailStatusBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubTaskDetailStatusBadge shows the status it is given', () => {
	const needsYou = render(HubTaskDetailStatusBadge, { props: example });
	const done = render(HubTaskDetailStatusBadge, { props: { label: 'Done' } });
	expect([visibleText(needsYou.body), visibleText(done.body)]).toEqual(['Needs you', 'Done']);
});
