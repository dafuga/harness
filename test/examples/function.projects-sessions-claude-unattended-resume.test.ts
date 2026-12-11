import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { claudeUnattendedResume } from '../../src/utils/projects-sessions/claudeUnattendedResume';

const FAR_OUT_OF_REACH = '1000000000';

test('settings returns both resume thresholds set out of reach', () => {
	const settings = claudeUnattendedResume();
	expect(settings).toStrictEqual({
		CLAUDE_CODE_RESUME_TOKEN_THRESHOLD: FAR_OUT_OF_REACH,
		CLAUDE_CODE_RESUME_THRESHOLD_MINUTES: FAR_OUT_OF_REACH
	});
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-claude-unattended-resume',
			symbol: 'claudeUnattendedResume',
			state: 'settings',
			evidence: 'examples-cases',
			file: 'settings.json'
		},
		[
			{
				name: 'both thresholds are set to 1000000000',
				input: {},
				output: settings
			}
		]
	);
});

test('fresh-object each call returns a new object', () => {
	const first = claudeUnattendedResume();
	first.CLAUDE_CODE_RESUME_THRESHOLD_MINUTES = '0';
	const second = claudeUnattendedResume();
	expect(second.CLAUDE_CODE_RESUME_THRESHOLD_MINUTES).toBe(FAR_OUT_OF_REACH);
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
				name: 'mutating a returned object does not change later calls',
				input: { mutated: 'CLAUDE_CODE_RESUME_THRESHOLD_MINUTES=0' },
				output: second
			}
		]
	);
});
