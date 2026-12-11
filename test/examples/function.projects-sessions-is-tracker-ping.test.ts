/**
 * Examples for the predicates in src/utils/projects-sessions/isTrackerPing.ts. Each state calls
 * isTrackerPing or isTrackerCosMessage with made-up questions and messages (null and undefined
 * count as empty), asserts the returned booleans, and records every case with recordExampleCases.
 */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import {
	isTrackerCosMessage,
	isTrackerPing
} from '../../src/utils/projects-sessions/isTrackerPing';

const recorded = {
	unitId: 'function.projects-sessions-is-tracker-ping',
	symbol: 'isTrackerPing',
	evidence: 'examples-cases'
};

function labelOf(value: string | null | undefined): string {
	if (value === null) {
		return 'null text';
	}
	if (value === undefined) {
		return 'undefined text';
	}
	return value === '' ? 'empty text' : value;
}

function pingCases(
	samples: Array<string | null | undefined>
): Array<{ name: string; input: object; output: boolean }> {
	return samples.map((question) => ({
		name: labelOf(question),
		input: { question },
		output: isTrackerPing(question)
	}));
}

function cosCases(
	samples: Array<string | null | undefined>
): Array<{ name: string; input: object; output: boolean }> {
	return samples.map((message) => ({
		name: labelOf(message),
		input: { message },
		output: isTrackerCosMessage(message)
	}));
}

function expectEach(cases: Array<{ output: boolean }>, expected: boolean): void {
	for (const item of cases) {
		expect(item.output).toBe(expected);
	}
}

test('Is a ping for watchdog and stuck-launch words', () => {
	const cases = pingCases([
		'watchdog: session sample-a stalled',
		'WATCHDOG check',
		'launch-without-run for item ab12cd',
		'launch-queue-stuck on mac-a',
		'urgent-launch-queue-stuck on mac-a',
		'launch-queue-stuck-ish'
	]);
	expectEach(cases, true);
	recordExampleCases(
		{
			...recorded,
			state: 'is-a-ping-for-watchdog-and-stuck-launch-words',
			file: 'is-a-ping-for-watchdog-and-stuck-launch-words.json'
		},
		cases
	);
});

test('Is a ping for idle sessions and inspect requests', () => {
	const cases = pingCases([
		'Session sample-a is idle again',
		'Chief of Staff, please inspect mac-a',
		'chief of staff, please resolve the queue'
	]);
	expectEach(cases, true);
	recordExampleCases(
		{
			...recorded,
			state: 'is-a-ping-for-idle-sessions-and-inspect-requests',
			file: 'is-a-ping-for-idle-sessions-and-inspect-requests.json'
		},
		cases
	);
});

test('Is not a ping for a question or a near miss', () => {
	const cases = pingCases([
		'Should I deploy the sample app?',
		'watchdogs report',
		'the watch dog barked',
		'session is  idle again',
		'Chief of Staff please inspect',
		'',
		null,
		undefined
	]);
	expectEach(cases, false);
	recordExampleCases(
		{
			...recorded,
			state: 'is-not-a-ping-for-a-question-or-a-near-miss',
			file: 'is-not-a-ping-for-a-question-or-a-near-miss.json'
		},
		cases
	);
});

test('Is a Chief of Staff message for pings and messages addressed to them', () => {
	const cases = cosCases([
		'watchdog: session sample-a stalled',
		'CoS: restart the queue',
		'mac-a: CoS, check this',
		'Chief of Staff: review',
		'  chief of staff , look',
		'mac_a.b-c: Chief of Staff: x',
		'note FOR CoS please',
		'Daniel: CoS, x'
	]);
	expectEach(cases, true);
	recordExampleCases(
		{
			...recorded,
			symbol: 'isTrackerCosMessage',
			state: 'is-a-chief-of-staff-message-for-pings-and-messages-addressed-to-them',
			file: 'is-a-chief-of-staff-message-for-pings-and-messages-addressed-to-them.json'
		},
		cases
	);
});

test('Is not a Chief of Staff message otherwise', () => {
	const cases = cosCases([
		'Ask CoS: later',
		'mac-a CoS: x',
		'mac-a:CoS: x',
		'CoSmic: x',
		'Chief of Staffing: x',
		'for cost review',
		'',
		null
	]);
	expectEach(cases, false);
	recordExampleCases(
		{
			...recorded,
			symbol: 'isTrackerCosMessage',
			state: 'is-not-a-chief-of-staff-message-otherwise',
			file: 'is-not-a-chief-of-staff-message-otherwise.json'
		},
		cases
	);
});
