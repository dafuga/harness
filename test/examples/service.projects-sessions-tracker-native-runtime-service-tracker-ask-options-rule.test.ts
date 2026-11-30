import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerAskOptionsRule,
	trackerQuestionRoutingRule
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerAskOptionsRule';

const unitId = 'service.projects-sessions-tracker-native-runtime-service-tracker-ask-options-rule';
const symbol = 'trackerAskOptionsRule';
const heading = '## Asking Daniel\n\n';

const routingPhrases = [
	'Send tool or process questions to Chief of Staff first with `tracker alert <id> "<question>"`.',
	'(held 22:00-08:00 Lisbon)'
];

const flagPhrases = [
	'Draft 2 to 4 choices and one recommendation (labels <80 chars, no "other", no secrets):',
	'--recommend <1-based number>',
	'Add `--confirm deploy|money|secret` when choosing would deploy, spend money, or touch a secret.',
	'is `tracker block <id> "waiting on <item>"`, not a flag. Scripts/monitors use `tracker alert`.'
];

test('embeds-routing: the ask rule starts with its heading and the routing rule', () => {
	const prefix = heading + trackerQuestionRoutingRule + '\n\n';
	expect(trackerAskOptionsRule.startsWith(prefix)).toBe(true);
	for (const phrase of routingPhrases) {
		expect(trackerQuestionRoutingRule).toContain(phrase);
	}
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'embeds-routing',
			evidence: 'examples-cases',
			file: 'embeds-routing.json'
		},
		[
			{
				name: 'ask rule starts with heading and routing rule',
				input: { heading, routingRule: trackerQuestionRoutingRule },
				output: true
			},
			{
				name: 'routing rule names the Chief of Staff alert command',
				input: { phrase: routingPhrases[0] },
				output: true
			},
			{
				name: 'routing rule states the held quiet-hours window',
				input: { phrase: routingPhrases[1] },
				output: true
			}
		]
	);
});

test('flag-guidance: the rule states how to draft choices and what is not a flag', () => {
	for (const phrase of flagPhrases) {
		expect(trackerAskOptionsRule).toContain(phrase);
	}
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'flag-guidance',
			evidence: 'examples-cases',
			file: 'flag-guidance.json'
		},
		flagPhrases.map((phrase, index) => ({
			name: `flag guidance phrase ${index + 1} is stated`,
			input: { phrase },
			output: true
		}))
	);
});
