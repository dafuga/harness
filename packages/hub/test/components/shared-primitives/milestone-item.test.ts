import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import MilestoneItem from '../../../src/components/shared-primitives/MilestoneItem.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('MilestoneItem shows its design', () => {
	const done = render(MilestoneItem, { props: { text: 'Agree the five sections — Done' } });
	expect(visibleText(done.body)).toBe('Agree the five sections — Done');
	expect(done.body).toMatch(/<circle\b/);
	expect(done.body).toMatch(/<path\b/);

	const incomplete = { text: 'Mockups at four widths — Not done', done: false };
	const notDone = render(MilestoneItem, { props: incomplete });
	expect(visibleText(notDone.body)).toBe('Mockups at four widths — Not done');
	expect(notDone.body).toMatch(/<circle\b/);
	expect(notDone.body).not.toMatch(/<path\b/);
});
