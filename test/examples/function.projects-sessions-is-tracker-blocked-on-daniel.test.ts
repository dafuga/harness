/** Examples: calls each unit with made-up inputs and records the booleans it returns. */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import {
	isPrivateTrackerReviewNote,
	isTrackerBlockedOnDaniel
} from '../../src/utils/projects-sessions/isTrackerBlockedOnDaniel';
const recorded = {
	unitId: 'function.projects-sessions-is-tracker-blocked-on-daniel',
	symbol: 'isTrackerBlockedOnDaniel',
	evidence: 'examples-cases'
};
const recordedNote = { ...recorded, symbol: 'isPrivateTrackerReviewNote' };
function rowsFor(
	key: 'reason' | 'note',
	run: typeof isTrackerBlockedOnDaniel,
	values: (string | null | undefined)[]
) {
	return values.map((value, index) => ({
		name: `${index + 1}: ${String(value ?? 'missing').slice(0, 50)}`,
		input: { [key]: value },
		output: run(value)
	}));
}

test('Is true when the reason waits on Daniel', () => {
	const cases = rowsFor('reason', isTrackerBlockedOnDaniel, [
		'Waiting for Daniel to approve the deploy.',
		'needs Daniel to pick a host',
		'Blocked until Daniel signs the release',
		'pending a reply from Daniel',
		'WAITING FOR DANIEL'
	]);
	cases.forEach((item) => expect(item.output).toBe(true));
	recordExampleCases(
		{
			...recorded,
			state: 'is-true-when-the-reason-waits-on-daniel',
			file: 'is-true-when-the-reason-waits-on-daniel.json'
		},
		cases
	);
});

test('Is true when the reason names a step for Daniel', () => {
	const cases = rowsFor('reason', isTrackerBlockedOnDaniel, [
		'Daniel to choose between the two plans',
		'Daniel must rotate the sample key',
		'Daniel needs to sign in',
		'Daniel has to confirm',
		'Waiting for CI; Daniel to merge later'
	]);
	cases.forEach((item) => expect(item.output).toBe(true));
	recordExampleCases(
		{
			...recorded,
			state: 'is-true-when-the-reason-names-a-step-for-daniel',
			file: 'is-true-when-the-reason-names-a-step-for-daniel.json'
		},
		cases
	);
});

test('Is true for password, System Settings and dashboard steps', () => {
	const cases = rowsFor('reason', isTrackerBlockedOnDaniel, [
		'sudo requires a password on mac-a',
		'Open System Settings to allow screen recording',
		'needs dashboard setup for the sample account',
		'requires a dashboard sign-in',
		'needs dashboard signin'
	]);
	cases.forEach((item) => expect(item.output).toBe(true));
	recordExampleCases(
		{
			...recorded,
			state: 'is-true-for-password-system-settings-and-dashboard-steps',
			file: 'is-true-for-password-system-settings-and-dashboard-steps.json'
		},
		cases
	);
});

test('Is false for an empty reason or one not waiting on Daniel', () => {
	const cases = rowsFor('reason', isTrackerBlockedOnDaniel, [
		'',
		null,
		undefined,
		'Waiting for CI to finish',
		'Daniel needs a nap',
		'waiting for Daniels reply',
		'Daniel approved the plan yesterday',
		'blocked on CI. Daniel informed'
	]);
	cases.forEach((item) => expect(item.output).toBe(false));
	recordExampleCases(
		{
			...recorded,
			state: 'is-false-for-an-empty-reason-or-one-not-waiting-on-daniel',
			file: 'is-false-for-an-empty-reason-or-one-not-waiting-on-daniel.json'
		},
		cases
	);
});

test('Ignores past approvals and statements that nothing is needed', () => {
	const cases = rowsFor('reason', isTrackerBlockedOnDaniel, [
		'no Daniel action needed, waiting on CI',
		'No action needed from Daniel; waiting on CI',
		'waiting on CI per Daniel',
		'waiting on CI per Daniel/cos',
		'Blocked: Daniel-approved rollout is waiting on CI',
		"Daniel's earlier approval stands; waiting for the queue",
		'Daniel\u2019s approval stands, still waiting',
		'approved by Daniel, waiting for review'
	]);
	cases.forEach((item) => expect(item.output).toBe(false));
	recordExampleCases(
		{
			...recorded,
			state: 'ignores-past-approvals-and-statements-that-nothing-is-needed',
			file: 'ignores-past-approvals-and-statements-that-nothing-is-needed.json'
		},
		cases
	);
});

test('Ignores a later step that asks Daniel but not a separate wait', () => {
	const cases = rowsFor('reason', isTrackerBlockedOnDaniel, [
		'Waiting for the build, then ask Daniel to merge',
		'resume and ask for Daniel sign-off',
		'Waiting for the build, then ask Daniel to merge. Needs Daniel to pick a name.',
		'no Daniel needed. Waiting for Daniel to merge.'
	]);
	cases.forEach((item, index) => expect(item.output).toBe(index > 1));
	recordExampleCases(
		{
			...recorded,
			state: 'ignores-a-later-step-that-asks-daniel-but-not-a-separate-wait',
			file: 'ignores-a-later-step-that-asks-daniel-but-not-a-separate-wait.json'
		},
		cases
	);
});

test('Counts a wait only within 120 characters of Daniel', () => {
	const near = 'waiting ' + 'a'.repeat(114) + ' for Daniel';
	const far = 'waiting ' + 'a'.repeat(115) + ' for Daniel';
	const nearOutput = isTrackerBlockedOnDaniel(near);
	const farOutput = isTrackerBlockedOnDaniel(far);
	expect(nearOutput).toBe(true);
	expect(farOutput).toBe(false);
	recordExampleCases(
		{
			...recorded,
			state: 'counts-a-wait-only-within-120-characters-of-daniel',
			file: 'counts-a-wait-only-within-120-characters-of-daniel.json'
		},
		[
			{ name: '120 characters apart', input: { reason: near }, output: nearOutput },
			{ name: '121 characters apart', input: { reason: far }, output: farOutput }
		]
	);
});

test('Marks blocker notes on Daniel and Chief of Staff notes private', () => {
	const cases = rowsFor('note', isPrivateTrackerReviewNote, [
		'blocked: waiting for Daniel to approve',
		'BLOCKED: Daniel must sign',
		'for Chief of Staff: check mac-a',
		'For chief of staff: restart the sample queue'
	]);
	cases.forEach((item) => expect(item.output).toBe(true));
	recordExampleCases(
		{
			...recordedNote,
			state: 'marks-blocker-notes-on-daniel-and-chief-of-staff-notes-private',
			file: 'marks-blocker-notes-on-daniel-and-chief-of-staff-notes-private.json'
		},
		cases
	);
});

test('Keeps other notes public', () => {
	const cases = rowsFor('note', isPrivateTrackerReviewNote, [
		'Blocked: waiting for CI',
		'blocked:waiting for Daniel',
		'note: waiting for Daniel',
		'blocked: no Daniel action needed',
		'Chief of Staff: check mac-a',
		'',
		null,
		undefined
	]);
	cases.forEach((item) => expect(item.output).toBe(false));
	recordExampleCases(
		{ ...recordedNote, state: 'keeps-other-notes-public', file: 'keeps-other-notes-public.json' },
		cases
	);
});
