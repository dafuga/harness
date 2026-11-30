import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerDoneProofRule } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerDoneProofRule';

const unitId = 'service.projects-sessions-tracker-native-runtime-service-tracker-done-proof-rule';
const symbol = 'trackerDoneProofRule';

test('the rule is a markdown section titled Done proof', () => {
	const startsWithHeading = trackerDoneProofRule.startsWith(
		'## Done proof\n\nBefore `tracker done`, reread every note, one bounded page at a time:'
	);
	expect(startsWithHeading).toBe(true);
	expect(typeof trackerDoneProofRule).toBe('string');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'starts-with-the-done-proof-heading',
			evidence: 'examples-cases',
			file: 'starts-with-the-done-proof-heading.json'
		},
		[
			{
				name: 'heading and opening sentence match',
				input: 'trackerDoneProofRule',
				output: startsWithHeading
			}
		]
	);
});

test('it names the notes paging command', () => {
	expect(trackerDoneProofRule).toContain('tracker show <id> --notes-page 1');
	expect(trackerDoneProofRule).toContain('requirements can be appended after launch');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'requires-reading-note-pages-before-done',
			evidence: 'examples-cases',
			file: 'requires-reading-note-pages-before-done.json'
		},
		[
			{ name: 'paging command present', input: 'tracker show <id> --notes-page 1', output: true },
			{
				name: 'appended requirements noted',
				input: 'requirements can be appended after launch',
				output: true
			}
		]
	);
});

test('it fixes the done-note evidence format', () => {
	expect(trackerDoneProofRule).toContain('<requirement> | <computer> | <evidence>');
	expect(trackerDoneProofRule).toContain('maps EVERY requirement');
	expect(trackerDoneProofRule).toContain(
		'bun scripts/deliver-feature.ts <item> <dev|staging|live>'
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'requires-evidence-mapping-per-computer',
			evidence: 'examples-cases',
			file: 'requires-evidence-mapping-per-computer.json'
		},
		[
			{
				name: 'evidence row format present',
				input: '<requirement> | <computer> | <evidence>',
				output: true
			},
			{
				name: 'deliver-feature command present',
				input: 'bun scripts/deliver-feature.ts',
				output: true
			}
		]
	);
});

test('it tells the agent to leave unproven items open', () => {
	expect(trackerDoneProofRule).toContain(
		'If anything is unproven, unseen or not rolled out, do not run `tracker done`'
	);
	expect(trackerDoneProofRule).toContain(
		'the done note shows the `siblings` and `verify` steps as complete'
	);
	expect(trackerDoneProofRule.endsWith('\n')).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'forbids-done-when-unproven',
			evidence: 'examples-cases',
			file: 'forbids-done-when-unproven.json'
		},
		[
			{
				name: 'unproven items stay open',
				input: 'unproven, unseen or not rolled out',
				output: true
			},
			{ name: 'no trailing newline', input: 'rule text', output: false }
		]
	);
});
