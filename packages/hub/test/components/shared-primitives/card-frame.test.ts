import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CardFrame, { example } from '../../../src/components/shared-primitives/CardFrame.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('CardFrame shows its design', () => {
	const { body } = render(CardFrame, { props: example });
	expect(visibleText(body)).toBe(
		'openai.com - Sign in daniel-primary-mbp Task Rotate OpenAI key live Started 23:41 Open viewer'
	);
});

test('CardFrame shows another session with its own values', () => {
	const { body } = render(CardFrame, {
		props: {
			site: 'github.com - Sign in',
			device: 'mb2-laptop',
			taskLabel: 'Task',
			task: 'Review pull request',
			status: 'idle',
			startedLabel: 'Started',
			started: '08:15',
			viewerLabel: 'Open viewer'
		}
	});
	expect(visibleText(body)).toBe(
		'github.com - Sign in mb2-laptop Task Review pull request idle Started 08:15 Open viewer'
	);
});
