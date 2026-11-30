import { test } from 'vitest';
import { claudeUnattendedResume } from '../../src/utils/projects-sessions/claudeUnattendedResume';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const outOfReach = {
	CLAUDE_CODE_RESUME_TOKEN_THRESHOLD: '1000000000',
	CLAUDE_CODE_RESUME_THRESHOLD_MINUTES: '1000000000'
};

test('Returns both resume thresholds set out of reach', () => {
	const output = claudeUnattendedResume();
	expect(output).toStrictEqual(outOfReach);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-claude-unattended-resume',
			symbol: 'claudeUnattendedResume',
			state: 'settings',
			evidence: 'examples-cases',
			file: 'settings.json'
		},
		[{ name: 'no arguments return both thresholds out of reach', input: {}, output }]
	);
});

test('Each call returns a new object', () => {
	const first = claudeUnattendedResume();
	first.CLAUDE_CODE_RESUME_THRESHOLD_MINUTES = '0';
	const second = claudeUnattendedResume();
	expect(second.CLAUDE_CODE_RESUME_THRESHOLD_MINUTES).toBe('1000000000');
	expect(second).not.toBe(first);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-claude-unattended-resume',
			symbol: 'claudeUnattendedResume',
			state: 'fresh-object',
			evidence: 'examples-cases',
			file: 'fresh-object.json'
		},
		[
			{
				name: 'mutating a returned object leaves the next call unchanged',
				input: { mutated: 'CLAUDE_CODE_RESUME_THRESHOLD_MINUTES', value: '0' },
				output: second
			}
		]
	);
});
