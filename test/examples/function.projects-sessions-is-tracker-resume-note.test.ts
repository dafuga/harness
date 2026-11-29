import { test } from 'vitest';
import { isTrackerResumeNote } from '../../src/utils/projects-sessions/isTrackerResumeNote';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

test('Recognizes a standard stopped checkpoint', () => {
	const input = 'stopped: worker paused. resume from: clean branch';
	const output = isTrackerResumeNote(input);

	expect(output).toBe(true);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-is-tracker-resume-note',
			symbol: 'isTrackerResumeNote',
			state: 'recognizes-a-standard-stopped-checkpoint',
			evidence: 'examples-cases',
			file: 'recognizes-a-standard-stopped-checkpoint.json'
		},
		[{ name: 'stopped note with a resume clause', input: { text: input }, output }]
	);
});

test('Allows case and line breaks inside a checkpoint', () => {
	const input = 'STOPPED: worker paused.\nResume from : clean branch';
	const output = isTrackerResumeNote(input);

	expect(output).toBe(true);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-is-tracker-resume-note',
			symbol: 'isTrackerResumeNote',
			state: 'allows-case-and-line-breaks-inside-a-checkpoint',
			evidence: 'examples-cases',
			file: 'allows-case-and-line-breaks-inside-a-checkpoint.json'
		},
		[{ name: 'uppercase marker and clause separated by a newline', input: { text: input }, output }]
	);
});

test('Leaves ordinary progress notes alone', () => {
	const inputs = [
		{ text: 'worker completed the first step' },
		{ text: 'worker paused without a resume clause' },
		{ text: ' stopped: worker paused. resume from: clean branch' }
	];
	const outputs = inputs.map(({ text }) => isTrackerResumeNote(text));

	expect(outputs).toEqual([false, false, false]);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-is-tracker-resume-note',
			symbol: 'isTrackerResumeNote',
			state: 'leaves-ordinary-progress-notes-alone',
			evidence: 'examples-cases',
			file: 'leaves-ordinary-progress-notes-alone.json'
		},
		inputs.map((input, index) => ({
			name: ['ordinary progress', 'stopped without resume', 'leading space before stopped'][index],
			input,
			output: outputs[index]
		}))
	);
});
