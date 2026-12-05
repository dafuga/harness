import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerAskOptionsRule,
	trackerQuestionRoutingRule
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerAskOptionsRule';

const unitId = 'service.projects-sessions-tracker-native-runtime-service-tracker-ask-options-rule';
const symbol = 'trackerAskOptionsRule';

test('the ask rule starts with its heading and the routing rule', () => {
	const prefix = '## Asking Daniel\n\n' + trackerQuestionRoutingRule + '\n\n';
	const hasRoutingPhrase = trackerQuestionRoutingRule.includes(
		'Send tool or process questions to Chief of Staff first with `tracker alert <id> "<question>"`.'
	);
	const hasHoldWindow = trackerQuestionRoutingRule.includes('(held 22:00-08:00 Lisbon)');
	expect(trackerAskOptionsRule.startsWith(prefix)).toBe(true);
	expect(hasRoutingPhrase).toBe(true);
	expect(hasHoldWindow).toBe(true);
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
				name: 'rule starts with heading and routing rule',
				input: { heading: '## Asking Daniel' },
				output: trackerAskOptionsRule.startsWith(prefix)
			},
			{
				name: 'routing rule names the alert command',
				input: { phrase: 'tracker alert <id> "<question>"' },
				output: hasRoutingPhrase
			},
			{
				name: 'routing rule states the 22:00-08:00 Lisbon hold',
				input: { phrase: '(held 22:00-08:00 Lisbon)' },
				output: hasHoldWindow
			}
		]
	);
});

test('the rule states how to draft choices and what is not a flag', () => {
	const phrases = [
		'Draft 2 to 4 choices and one recommendation (labels <80 chars, no "other", no secrets):',
		'--recommend <1-based number>',
		'Add `--confirm deploy|money|secret` when choosing would deploy, spend money, or touch a secret.',
		'is `tracker block <id> "waiting on <item>"`, not a flag. Scripts/monitors use `tracker alert`.'
	];
	const found = phrases.map((phrase) => trackerAskOptionsRule.includes(phrase));
	for (const present of found) expect(present).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'flag-guidance',
			evidence: 'examples-cases',
			file: 'flag-guidance.json'
		},
		[
			{
				name: 'draft choices and recommendation line',
				input: { phrase: phrases[0] },
				output: found[0]
			},
			{
				name: 'recommend flag placeholder',
				input: { phrase: phrases[1] },
				output: found[1]
			},
			{
				name: 'confirm flag guidance',
				input: { phrase: phrases[2] },
				output: found[2]
			},
			{
				name: 'block is not a flag guidance',
				input: { phrase: phrases[3] },
				output: found[3]
			}
		]
	);
});
