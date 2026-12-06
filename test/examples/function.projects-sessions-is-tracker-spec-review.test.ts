/** These states pass sample asks and offered labels to the spec-review decision unit. */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { isTrackerSpecReview } from '../../src/utils/projects-sessions/isTrackerSpecReview';

const recorded = {
	unitId: 'function.projects-sessions-is-tracker-spec-review',
	symbol: 'isTrackerSpecReview',
	evidence: 'examples-cases'
};

test('Recognizes review or approval in the question', () => {
	const first = isTrackerSpecReview('Review the specification?', []);
	const second = isTrackerSpecReview('SPEC APPROVAL', ['Read later']);
	const third = isTrackerSpecReview('Are these specs ready for SIGN-OFF?', []);

	expect(first).toBe(true);
	expect(second).toBe(true);
	expect(third).toBe(true);
	recordExampleCases(
		{
			...recorded,
			state: 'recognizes-review-or-approval-in-the-question',
			file: 'recognizes-review-or-approval-in-the-question.json'
		},
		[
			{
				name: 'Specification review',
				input: { question: 'Review the specification?', labels: [] },
				output: first
			},
			{
				name: 'Spec approval',
				input: { question: 'SPEC APPROVAL', labels: ['Read later'] },
				output: second
			},
			{
				name: 'Specs sign-off',
				input: { question: 'Are these specs ready for SIGN-OFF?', labels: [] },
				output: third
			}
		]
	);
});

test('Recognizes a review decision in the offered labels', () => {
	const first = isTrackerSpecReview('Where should the spec go?', ['Read', 'Merge']);
	const second = isTrackerSpecReview('The specifications are ready.', ['Accept']);
	const third = isTrackerSpecReview('The spec is attached.', ['Sign off']);

	expect(first).toBe(true);
	expect(second).toBe(true);
	expect(third).toBe(true);
	recordExampleCases(
		{
			...recorded,
			state: 'recognizes-a-review-decision-in-the-offered-labels',
			file: 'recognizes-a-review-decision-in-the-offered-labels.json'
		},
		[
			{
				name: 'Merge label',
				input: { question: 'Where should the spec go?', labels: ['Read', 'Merge'] },
				output: first
			},
			{
				name: 'Accept label',
				input: { question: 'The specifications are ready.', labels: ['Accept'] },
				output: second
			},
			{
				name: 'Sign-off label',
				input: { question: 'The spec is attached.', labels: ['Sign off'] },
				output: third
			}
		]
	);
});

test('Requires both a spec and a decision word', () => {
	const first = isTrackerSpecReview('Please review the plan.', ['Approve spec']);
	const second = isTrackerSpecReview('Specific findings are ready for review.', []);
	const third = isTrackerSpecReview('The spec is attached.', ['Preview']);
	const fourth = isTrackerSpecReview('The spec is attached.', []);
	const fifth = isTrackerSpecReview('', ['Review spec']);

	expect(first).toBe(false);
	expect(second).toBe(false);
	expect(third).toBe(false);
	expect(fourth).toBe(false);
	expect(fifth).toBe(false);
	recordExampleCases(
		{
			...recorded,
			state: 'requires-both-a-spec-and-a-decision-word',
			file: 'requires-both-a-spec-and-a-decision-word.json'
		},
		[
			{
				name: 'Plan review lacks spec',
				input: { question: 'Please review the plan.', labels: ['Approve spec'] },
				output: first
			},
			{
				name: 'Specific is not spec',
				input: { question: 'Specific findings are ready for review.', labels: [] },
				output: second
			},
			{
				name: 'Preview is not decision',
				input: { question: 'The spec is attached.', labels: ['Preview'] },
				output: third
			},
			{
				name: 'Spec without decision',
				input: { question: 'The spec is attached.', labels: [] },
				output: fourth
			},
			{
				name: 'Empty question lacks spec',
				input: { question: '', labels: ['Review spec'] },
				output: fifth
			}
		]
	);
});
