import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SessionCard, { example } from '../../../src/components/shared-primitives/SessionCard.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SessionCard shows the openai.com sign-in session from its example props', () => {
	const { body } = render(SessionCard, { props: example });
	expect(visibleText(body)).toBe(
		'openai.com - Sign in daniel-primary-mbp Task Rotate OpenAI key live Started 23:41 Open viewer'
	);
	expect(body).toMatch(/\bclass="[^"]*\bstatus-badge\s+success\b[^"]*"/);
});

test('SessionCard shows a different session from a second set of props', () => {
	const { body } = render(SessionCard, {
		props: {
			sourceLabel: 'github.com/settings/tokens',
			sourceHref: 'https://github.com/settings/tokens',
			host: 'ci-runner-2',
			taskLabel: 'Task',
			task: 'Create read-only token',
			status: 'idle 6 min',
			startedLabel: 'Started',
			started: '09:12',
			viewerLabel: 'Open viewer'
		}
	});
	expect(visibleText(body)).toBe(
		'github.com/settings/tokens ci-runner-2 Task Create read-only token idle 6 min Started 09:12 Open viewer'
	);
	expect(body).toMatch(/\bclass="[^"]*\bstatus-badge\s+warning\b[^"]*"/);
});
