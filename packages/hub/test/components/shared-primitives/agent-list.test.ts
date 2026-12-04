import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AgentList, { example } from '../../../src/components/shared-primitives/AgentList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('AgentList shows its design', () => {
	const { body } = render(AgentList, { props: example });
	expect(visibleText(body)).toBe(
		'CS Chief of Staff Working Watching 9 sessions · Studio Mac Open chat ' +
			'AT Atlas Needs you Asked: approve the release candidate? Open chat ' +
			'BI Birch Working Writing the onboarding · Laptop Open chat ' +
			'CE Cedar Working Fixing the sync error · Server Open chat ' +
			'DE Delta Idle Last active 2 h ago Open chat ' +
			'RE Research Offline Laptop is asleep Open chat'
	);
});

test('AgentList renders the rows it is given', () => {
	const { body } = render(AgentList, {
		props: {
			agents: [
				{
					initials: 'QZ',
					avatarTone: 'warning',
					name: 'Quill',
					status: 'Needs you',
					detail: 'Waiting on a review',
					openLabel: 'Open chat'
				}
			]
		}
	});
	expect(visibleText(body)).toBe('QZ Quill Needs you Waiting on a review Open chat');
});
