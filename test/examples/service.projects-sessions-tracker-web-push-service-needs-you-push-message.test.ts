import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { needsYouPushMessage } from '../../src/services/projects-sessions/tracker-web-push-service/needsYouPushMessage';

const unitId = 'service.projects-sessions-tracker-web-push-service-needs-you-push-message';

test('Names the project and question of a single ask', () => {
	const asks = [{ itemId: 'a1', project: 'cos', question: '  Ship\n now? ' }];
	const output = needsYouPushMessage(asks);
	expect(output).toEqual({
		title: 'Chief of Staff needs you',
		body: 'Ship now?',
		needs: 'a1'
	});
	recordExampleCases(
		{
			unitId,
			symbol: 'needsYouPushMessage',
			state: 'single-ask-names-project',
			evidence: 'examples-cases',
			file: 'single-ask-names-project.json'
		},
		[
			{
				name: 'single ask from the cos project with padded multi-line question',
				input: asks,
				output
			}
		]
	);
});

test('Clips a single long question to 240 characters', () => {
	const asks = [{ itemId: 'a2', project: 'harness', question: 'a'.repeat(300) }];
	const output = needsYouPushMessage(asks);
	expect(output.title).toBe('harness needs you');
	expect(output.body).toBe('a'.repeat(239) + '…');
	expect(output.body).toHaveLength(240);
	expect(output.needs).toBe('a2');
	recordExampleCases(
		{
			unitId,
			symbol: 'needsYouPushMessage',
			state: 'single-long-question-clipped-to-240',
			evidence: 'examples-cases',
			file: 'single-long-question-clipped-to-240.json'
		},
		[
			{
				name: 'single 300-character question is clipped to 240 with an ellipsis',
				input: asks,
				output
			}
		]
	);
});

test('Lists three asks and counts the rest', () => {
	const asks = [1, 2, 3, 4, 5].map((n) => ({
		itemId: `i${n}`,
		project: 'harness',
		question: `Q${n}`
	}));
	const output = needsYouPushMessage(asks);
	expect(output).toEqual({
		title: '5 decisions need you',
		body: 'harness: Q1\nharness: Q2\nharness: Q3\n+2 more',
		needs: 'all'
	});
	recordExampleCases(
		{
			unitId,
			symbol: 'needsYouPushMessage',
			state: 'many-asks-list-three-and-count-rest',
			evidence: 'examples-cases',
			file: 'many-asks-list-three-and-count-rest.json'
		},
		[{ name: 'five asks list the first three and count two more', input: asks, output }]
	);
});
