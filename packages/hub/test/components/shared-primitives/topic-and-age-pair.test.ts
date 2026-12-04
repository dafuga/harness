import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TopicAndAgePair from '../../../src/components/shared-primitives/TopicAndAgePair.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TopicAndAgePair shows its topic and age', () => {
	const first = render(TopicAndAgePair, {
		props: { topic: 'Atlas · release', age: '12 min ago' }
	});
	expect(visibleText(first.body)).toBe('Atlas · release 12 min ago');

	const second = render(TopicAndAgePair, {
		props: { topic: 'Beacon · review', age: '3 h ago' }
	});
	expect(visibleText(second.body)).toBe('Beacon · review 3 h ago');
});
