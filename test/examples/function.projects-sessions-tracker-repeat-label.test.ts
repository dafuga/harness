/** Each state calls the unit with schedule text and records its returned label. */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { trackerRepeatLabel } from '../../src/utils/projects-sessions/trackerRepeatLabel';

const recorded = {
	unitId: 'function.projects-sessions-tracker-repeat-label',
	symbol: 'trackerRepeatLabel',
	evidence: 'examples-cases'
};

test('Names the schedule macros', () => {
	const cases = [
		'@hourly',
		'@daily',
		'@midnight',
		'@weekly',
		'@monthly',
		'@yearly',
		'@annually',
		' @DAILY '
	].map((every) => ({
		name: every.trim() || 'empty macro',
		input: { every },
		output: trackerRepeatLabel(every)
	}));
	cases.forEach(({ output }) => expect(output).toBeTruthy());
	expect(cases.map(({ output }) => output)).toEqual([
		'Hourly',
		'Daily',
		'Daily',
		'Weekly',
		'Monthly',
		'Yearly',
		'Yearly',
		'Daily'
	]);
	recordExampleCases(
		{ ...recorded, state: 'names-the-schedule-macros', file: 'names-the-schedule-macros.json' },
		cases
	);
});

test('Names a fixed time each day, week or month', () => {
	const cases = [
		{ name: 'daily', every: '0 9 * * *' },
		{ name: 'numeric weekday', every: '30 18 * * 1' },
		{ name: 'lowercase weekday', every: '0 9 * * mon' },
		{ name: 'uppercase weekday', every: '0 9 * * MON' },
		{ name: 'monthly', every: '0 9 15 * *' },
		{ name: 'extra spaces', every: '  0   9  *  *  * ' },
		{ name: 'tab separated', every: '0\t9\t*\t*\t*' }
	].map(({ name, every }) => ({ name, input: { every }, output: trackerRepeatLabel(every) }));
	expect(cases.map(({ output }) => output)).toEqual([
		'Daily',
		'Weekly',
		'Weekly',
		'Weekly',
		'Monthly',
		'Daily',
		'Daily'
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'names-a-fixed-time-each-day-week-or-month',
			file: 'names-a-fixed-time-each-day-week-or-month.json'
		},
		cases
	);
});

test('Says Repeats for every other schedule', () => {
	const cases = [
		'0 9 * * 1-5',
		'0 9 * * 1,3',
		'0 9 1,15 * *',
		'0 9 1 1 *',
		'*/15 * * * *',
		'0 * * * *',
		'@reboot',
		'0 9 * *'
	].map((every) => ({ name: every, input: { every }, output: trackerRepeatLabel(every) }));
	expect(cases.map(({ output }) => output)).toEqual(Array(8).fill('Repeats'));
	recordExampleCases(
		{
			...recorded,
			state: 'says-repeats-for-every-other-schedule',
			file: 'says-repeats-for-every-other-schedule.json'
		},
		cases
	);
});

test('Returns null for an empty schedule', () => {
	const cases = ['', '   ', null, undefined].map((every, index) => ({
		name: ['empty string', 'spaces', 'null', 'undefined'][index],
		input: { every },
		output: trackerRepeatLabel(every)
	}));
	cases.forEach(({ output }) => expect(output).toBeNull());
	recordExampleCases(
		{
			...recorded,
			state: 'returns-null-for-an-empty-schedule',
			file: 'returns-null-for-an-empty-schedule.json'
		},
		cases
	);
});

test('Current behaviour: does not check field ranges or day names', () => {
	const cases = [
		{ name: 'day 99', every: '0 9 99 * *' },
		{ name: 'three letter name', every: '0 9 * * xyz' },
		{ name: 'weekday 9', every: '0 9 * * 9' },
		{ name: 'time 99', every: '99 99 * * *' },
		{ name: 'two digit weekday', every: '0 9 * * 10' },
		{ name: 'full weekday name', every: '0 9 * * monday' }
	].map(({ name, every }) => ({ name, input: { every }, output: trackerRepeatLabel(every) }));
	expect(cases.map(({ output }) => output)).toEqual([
		'Monthly',
		'Weekly',
		'Weekly',
		'Daily',
		'Repeats',
		'Repeats'
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'current-behaviour-does-not-check-field-ranges-or-day-names',
			file: 'current-behaviour-does-not-check-field-ranges-or-day-names.json'
		},
		cases
	);
});
