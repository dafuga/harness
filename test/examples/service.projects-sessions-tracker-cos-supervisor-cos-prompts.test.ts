import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	chiefOfStaffPrompts,
	testSessionPrompts
} from '../../src/services/projects-sessions/tracker-cos-supervisor/cosPrompts';

const unitId = 'service.projects-sessions-tracker-cos-supervisor-cos-prompts';

test('Chief of Staff prompts for resume and fresh', () => {
	const resume =
		"Tracker restarted automatically after the session ended unexpectedly. Re-read HANDOFF.md, starting with In flight for Daniel, check what already ran before repeating it, and recreate your session-only jobs. Don't message Daniel between 22:00 and 08:00 Lisbon.";
	const fresh =
		"Fresh Chief of Staff after a crash: follow the chief-of-staff skill start steps (read HANDOFF.md), recreate your session-only jobs, then give Daniel a full status update. Don't message Daniel between 22:00 and 08:00 Lisbon. At night, hold that update until after 08:00.";
	expect(chiefOfStaffPrompts.resume).toBe(resume);
	expect(chiefOfStaffPrompts.fresh).toBe(fresh);
	recordExampleCases(
		{
			unitId,
			symbol: 'chiefOfStaffPrompts',
			state: 'chief',
			evidence: 'examples-cases',
			file: 'chief.json'
		},
		[
			{ name: 'resume prompt', input: 'resume', output: resume },
			{ name: 'fresh prompt', input: 'fresh', output: fresh }
		]
	);
});

test('Test session prompts forbid acting as Chief of Staff', () => {
	const resume =
		'This is a test session of the Tracker session supervisor, not the Chief of Staff. Do not load skills, run tools or message anyone. It was restarted after ending. Reply with the one word resumed.';
	const fresh =
		'This is a test session of the Tracker session supervisor, not the Chief of Staff. Do not load skills, run tools or message anyone. Reply with the one word ready.';
	expect(testSessionPrompts.resume).toBe(resume);
	expect(testSessionPrompts.fresh).toBe(fresh);
	recordExampleCases(
		{
			unitId,
			symbol: 'testSessionPrompts',
			state: 'test-session',
			evidence: 'examples-cases',
			file: 'test-session.json'
		},
		[
			{ name: 'resume prompt', input: 'resume', output: resume },
			{ name: 'fresh prompt', input: 'fresh', output: fresh }
		]
	);
});
