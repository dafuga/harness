import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	chiefOfStaffPrompts,
	testSessionPrompts
} from '../../src/services/projects-sessions/tracker-cos-supervisor/cosPrompts';

const unitId = 'service.projects-sessions-tracker-cos-supervisor-cos-prompts';

const chiefResume =
	"Tracker restarted automatically after the session ended unexpectedly. Re-read HANDOFF.md, starting with In flight for Daniel, check what already ran before repeating it, and recreate your session-only jobs. Don't message Daniel between 22:00 and 08:00 Lisbon.";
const chiefFresh =
	"Fresh Chief of Staff after a crash: follow the chief-of-staff skill start steps (read HANDOFF.md), recreate your session-only jobs, then give Daniel a full status update. Don't message Daniel between 22:00 and 08:00 Lisbon. At night, hold that update until after 08:00.";
const testResume =
	'This is a test session of the Tracker session supervisor, not the Chief of Staff. Do not load skills, run tools or message anyone. It was restarted after ending. Reply with the one word resumed.';
const testFresh =
	'This is a test session of the Tracker session supervisor, not the Chief of Staff. Do not load skills, run tools or message anyone. Reply with the one word ready.';

test('chief of staff prompts cover resume and fresh restarts', () => {
	expect(chiefOfStaffPrompts.resume).toBe(chiefResume);
	expect(chiefOfStaffPrompts.fresh).toBe(chiefFresh);
	recordExampleCases(
		{
			unitId,
			symbol: 'chiefOfStaffPrompts',
			state: 'chief',
			evidence: 'examples-cases',
			file: 'chief.json'
		},
		[
			{ name: 'resume restart prompt', input: { mode: 'resume' }, output: chiefResume },
			{ name: 'fresh crash prompt', input: { mode: 'fresh' }, output: chiefFresh }
		]
	);
});

test('test session prompts forbid acting as Chief of Staff', () => {
	expect(testSessionPrompts.resume).toBe(testResume);
	expect(testSessionPrompts.fresh).toBe(testFresh);
	recordExampleCases(
		{
			unitId,
			symbol: 'testSessionPrompts',
			state: 'test-session',
			evidence: 'examples-cases',
			file: 'test-session.json'
		},
		[
			{ name: 'resume test session prompt', input: { mode: 'resume' }, output: testResume },
			{ name: 'fresh test session prompt', input: { mode: 'fresh' }, output: testFresh }
		]
	);
});
