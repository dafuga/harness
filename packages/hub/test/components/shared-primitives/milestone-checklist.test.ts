import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import MilestoneChecklist from '../../../src/components/shared-primitives/MilestoneChecklist.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('MilestoneChecklist shows its design', () => {
	const { body } = render(MilestoneChecklist, {
		props: {
			items: [
				{ text: 'Agree the five sections — Done', done: true },
				{ text: 'Mockups at four widths — Not done', done: false },
				{ text: 'Design review — Not done', done: false }
			]
		}
	});
	expect(visibleText(body)).toBe(
		'Agree the five sections — Done Mockups at four widths — Not done Design review — Not done'
	);
});

test('MilestoneChecklist renders another set of entries from its props', () => {
	const { body } = render(MilestoneChecklist, {
		props: {
			items: [
				{ text: 'Spec signed off — Done', done: true },
				{ text: 'Build started — Not done', done: false }
			]
		}
	});
	expect(visibleText(body)).toBe('Spec signed off — Done Build started — Not done');
});
